'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';

// STUN helps browsers find each other on most networks.
// Some networks need a TURN server too (see the guide, step 12).
const ICE_SERVERS: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
};

export type CallKind = 'audio' | 'video';

export type CallState =
  | { status: 'idle' }
  | { status: 'calling'; peerId: number; kind: CallKind }
  | { status: 'incoming'; peerId: number; kind: CallKind; offer: RTCSessionDescriptionInit }
  | { status: 'in-call'; peerId: number; kind: CallKind };

export function useCalls(socket: Socket | null) {
  const [state, setState] = useState<CallState>({ status: 'idle' });
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localRef = useRef<MediaStream | null>(null);
  const peerRef = useRef<number | null>(null);
  const pendingIce = useRef<RTCIceCandidateInit[]>([]);

  // Stop everything and return to idle
  const cleanup = useCallback(() => {
    pcRef.current?.close();
    pcRef.current = null;
    localRef.current?.getTracks().forEach((t) => t.stop());
    localRef.current = null;
    peerRef.current = null;
    pendingIce.current = [];
    setLocalStream(null);
    setRemoteStream(null);
    setState({ status: 'idle' });
  }, []);

  const getMedia = async (kind: CallKind) => {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: kind === 'video',
    });
    localRef.current = stream;
    setLocalStream(stream);
    return stream;
  };

  const createPeer = useCallback(
    (peerId: number, stream: MediaStream) => {
      const pc = new RTCPeerConnection(ICE_SERVERS);
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      pc.ontrack = (event) => {
        setRemoteStream(event.streams[0] ?? new MediaStream([event.track]));
      };
      pc.onicecandidate = (event) => {
        if (event.candidate && socket) {
          socket.emit('call:ice', { to: peerId, candidate: event.candidate.toJSON() });
        }
      };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed') cleanup();
      };

      pcRef.current = pc;
      return pc;
    },
    [socket, cleanup]
  );

  const flushIce = async (pc: RTCPeerConnection) => {
    for (const candidate of pendingIce.current) {
      await pc.addIceCandidate(candidate).catch(() => {});
    }
    pendingIce.current = [];
  };

  // Caller: start a call
  const startCall = useCallback(
    async (peerId: number, kind: CallKind) => {
      if (!socket || pcRef.current) return;
      try {
        const stream = await getMedia(kind);
        const pc = createPeer(peerId, stream);
        peerRef.current = peerId;
        setState({ status: 'calling', peerId, kind });

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        const d = pc.localDescription!;
        socket.emit('call:offer', { to: peerId, kind, sdp: { type: d.type, sdp: d.sdp } });
      } catch (err) {
        alert('Could not start the call: ' + (err as Error).message);
        cleanup();
      }
    },
    [socket, createPeer, cleanup]
  );

  // Callee: accept the incoming call
  const accept = useCallback(async () => {
    if (!socket || state.status !== 'incoming') return;
    const { peerId, kind, offer } = state;
    try {
      const stream = await getMedia(kind);
      const pc = createPeer(peerId, stream);
      peerRef.current = peerId;
      await pc.setRemoteDescription(offer);
      await flushIce(pc);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      const d = pc.localDescription!;
      socket.emit('call:answer', { to: peerId, sdp: { type: d.type, sdp: d.sdp } });
      setState({ status: 'in-call', peerId, kind });
    } catch (err) {
      alert('Could not accept the call: ' + (err as Error).message);
      cleanup();
    }
  }, [socket, state, createPeer, cleanup]);

  const reject = useCallback(() => {
    if (state.status === 'incoming') socket?.emit('call:reject', { to: state.peerId });
    cleanup();
  }, [socket, state, cleanup]);

  const hangup = useCallback(() => {
    if (socket && peerRef.current) socket.emit('call:end', { to: peerRef.current });
    cleanup();
  }, [socket, cleanup]);

  // Listen for signaling messages from the server
  useEffect(() => {
    if (!socket) return;

    const onOffer = (data: { from: number; kind: CallKind; sdp: RTCSessionDescriptionInit }) => {
      if (pcRef.current) {
        socket.emit('call:reject', { to: data.from }); // already in a call
        return;
      }
      setState({ status: 'incoming', peerId: data.from, kind: data.kind, offer: data.sdp });
    };

    const onAnswer = async (data: { sdp: RTCSessionDescriptionInit }) => {
      const pc = pcRef.current;
      if (!pc) return;
      await pc.setRemoteDescription(data.sdp);
      await flushIce(pc);
      setState((s) => (s.status === 'calling' ? { status: 'in-call', peerId: s.peerId, kind: s.kind } : s));
    };

    const onIce = async (data: { candidate: RTCIceCandidateInit }) => {
      const pc = pcRef.current;
      if (pc && pc.remoteDescription) {
        await pc.addIceCandidate(data.candidate).catch(() => {});
      } else {
        pendingIce.current.push(data.candidate);
      }
    };

    const onEnd = () => cleanup();

    socket.on('call:offer', onOffer);
    socket.on('call:answer', onAnswer);
    socket.on('call:ice', onIce);
    socket.on('call:reject', onEnd);
    socket.on('call:end', onEnd);

    return () => {
      socket.off('call:offer', onOffer);
      socket.off('call:answer', onAnswer);
      socket.off('call:ice', onIce);
      socket.off('call:reject', onEnd);
      socket.off('call:end', onEnd);
    };
  }, [socket, cleanup]);

  return { state, localStream, remoteStream, startCall, accept, reject, hangup };
}
