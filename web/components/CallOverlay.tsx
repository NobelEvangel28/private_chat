'use client';

import { useEffect, useRef } from 'react';
import type { CallState } from '@/lib/useCalls';

function VideoBox({ stream, muted = false }: { stream: MediaStream; muted?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream;
  }, [stream]);
  return <video ref={ref} autoPlay playsInline muted={muted} />;
}

type Props = {
  call: CallState;
  peerName: string;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  onAccept: () => void;
  onReject: () => void;
  onHangup: () => void;
};

export default function CallOverlay({ call, peerName, localStream, remoteStream, onAccept, onReject, onHangup }: Props) {
  if (call.status === 'idle') return null;
  const isVideo = call.kind === 'video';

  return (
    <div className="overlay">
      <div className="call-card">
        <h2>{peerName}</h2>
        {call.status === 'incoming' && <p>Incoming {call.kind} call…</p>}
        {call.status === 'calling' && <p>Calling…</p>}
        {call.status === 'in-call' && <p>In {call.kind} call</p>}

        <div className="videos">
          {remoteStream && <VideoBox stream={remoteStream} />}
          {localStream && isVideo && <VideoBox stream={localStream} muted />}
        </div>

        <div className="call-actions">
          {call.status === 'incoming' ? (
            <>
              <button onClick={onAccept}>Accept</button>
              <button className="danger" onClick={onReject}>Decline</button>
            </>
          ) : (
            <button className="danger" onClick={onHangup}>End call</button>
          )}
        </div>
      </div>
    </div>
  );
}
