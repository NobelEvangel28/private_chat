'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import type { Socket } from 'socket.io-client';
import { api, uploadFile } from '@/lib/api';
import { fileUrl } from '@/lib/config';
import { connectSocket, disconnectSocket } from '@/lib/socket';
import { useCalls } from '@/lib/useCalls';
import { wallpaperCss } from '@/lib/wallpapers';
import type { WallpaperSpec } from '@/lib/wallpapers';
import type { Message, MessageType, User, ViewMode } from '@/lib/types';
import Avatar from './Avatar';
import CallOverlay from './CallOverlay';
import EmojiPicker from './EmojiPicker';
import MediaViewer from './MediaViewer';
import SettingsPanel from './SettingsPanel';
import WallpaperPanel from './WallpaperPanel';

type Props = { token: string; me: User; onLogout: () => void };
type Viewer = { url: string; type: 'image' | 'video' };

const pairOf = (a: number, b: number) => `${Math.min(a, b)}-${Math.max(a, b)}`;

export default function ChatApp({ token, me: initialMe, onLogout }: Props) {
  const [meInfo, setMeInfo] = useState<User>(initialMe);
  const [socket, setSocket] = useState<Socket | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [online, setOnline] = useState<number[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [typingFrom, setTypingFrom] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const [mediaMode, setMediaMode] = useState<ViewMode>('unlimited');
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [showEmoji, setShowEmoji] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showWallpaper, setShowWallpaper] = useState(false);
  const [chatWallpaper, setChatWallpaper] = useState<WallpaperSpec | null>(null);

  const activeRef = useRef<number | null>(null);
  const meIdRef = useRef<number>(initialMe.id);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const bottomRef = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const { state: call, localStream, remoteStream, startCall, accept, reject, hangup } = useCalls(socket);
  const activeUser = users.find((u) => u.id === activeId) ?? null;
  const backgroundCss = useMemo(() => wallpaperCss(chatWallpaper), [chatWallpaper]);

  // Load my profile
  useEffect(() => {
    api<User>('/api/me')
      .then((u) => {
        meIdRef.current = u.id;
        setMeInfo(u);
      })
      .catch((err: Error) => {
        // Old login from a previous database, or the session expired
        if (/not found|log in|expired/i.test(err.message)) onLogout();
      });
  }, []);

  // Connect to the server and listen for live events
  useEffect(() => {
    const s = connectSocket(token);
    setSocket(s);

    api<User[]>('/api/users').then(setUsers).catch(console.error);

    s.on('presence', (ids: number[]) => setOnline(ids));
    s.on('users:changed', () => {
      api<User[]>('/api/users').then(setUsers).catch(console.error);
      api<User>('/api/me').then(setMeInfo).catch(console.error);
    });
    s.on('message:new', (msg: Message) => {
      const active = activeRef.current;
      if (active !== null && (msg.senderId === active || msg.receiverId === active)) {
        setMessages((prev) => [...prev, msg]);
      }
    });
    s.on('message:updated', (u: { id: number; viewedAt: string }) => {
      setMessages((prev) => prev.map((m) => (m.id === u.id ? { ...m, viewedAt: u.viewedAt } : m)));
    });
    s.on('typing', (data: { from: number; isTyping: boolean }) => {
      if (data.from === activeRef.current) setTypingFrom(data.isTyping ? data.from : null);
    });
    // Someone changed the background of this chat: update it for me too
    s.on('wallpaper:changed', (data: { pairKey: string; value: WallpaperSpec }) => {
      const active = activeRef.current;
      if (active !== null && data.pairKey === pairOf(active, meIdRef.current)) {
        setChatWallpaper(data.value);
      }
    });

    return () => {
      s.off();
      disconnectSocket();
    };
  }, [token]);

  // Load history and this chat's background when the selected user changes
  useEffect(() => {
    activeRef.current = activeId;
    setTypingFrom(null);
    setShowEmoji(false);
    if (activeId === null) {
      setMessages([]);
      setChatWallpaper(null);
      return;
    }
    api<Message[]>(`/api/messages/${activeId}`).then(setMessages).catch(console.error);
    api<{ value: WallpaperSpec | null }>(`/api/wallpaper/${activeId}`)
      .then((r) => setChatWallpaper(r.value))
      .catch(console.error);
  }, [activeId]);

  // Scroll to the newest message
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, typingFrom]);

  async function applyWallpaper(spec: WallpaperSpec) {
    if (activeId === null) return;
    try {
      await api(`/api/wallpaper/${activeId}`, 'PUT', { value: spec });
      setChatWallpaper(spec); // the server also tells the other person
    } catch (err) {
      alert((err as Error).message);
    }
  }

  function sendPayload(payload: {
    type: MessageType;
    body?: string;
    mediaUrl?: string;
    fileName?: string;
    viewMode?: ViewMode;
  }) {
    if (!socket || activeId === null) return;
    socket.emit('message:send', { to: activeId, ...payload }, (res: { error?: string }) => {
      if (res?.error) alert(res.error);
    });
  }

  function handleTyping(value: string) {
    setText(value);
    if (!socket || activeId === null) return;
    socket.emit('typing', { to: activeId, isTyping: true });
    clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => {
      socket.emit('typing', { to: activeId, isTyping: false });
    }, 1500);
  }

  function handleSend(e: FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    sendPayload({ type: 'text', body: text.trim() });
    setText('');
    setShowEmoji(false);
    if (socket && activeId !== null) socket.emit('typing', { to: activeId, isTyping: false });
  }

  async function handleFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ''; // allows picking the same file again
    if (!file) return;
    setSending(true);
    try {
      const { type, url, fileName } = await uploadFile(file);
      sendPayload({ type, mediaUrl: url, fileName, viewMode: mediaMode });
    } catch (err) {
      alert((err as Error).message);
    } finally {
      setSending(false);
    }
  }

  async function openMessage(m: Message) {
    try {
      const data = await api<{ url: string; type: MessageType }>(`/api/messages/${m.id}/open`, 'POST');
      const url = fileUrl(data.url);
      if (data.type === 'file') {
        // Files are downloads, not viewers
        const a = document.createElement('a');
        a.href = url;
        a.download = m.fileName || 'file';
        a.click();
      } else {
        setViewer({ url, type: data.type === 'video' ? 'video' : 'image' });
      }
    } catch (err) {
      alert((err as Error).message);
    }
  }

  const peerName =
    call.status !== 'idle' ? users.find((u) => u.id === call.peerId)?.username ?? 'Contact' : '';

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">Private Chat</div>
        <div className="me">
          <div className="me-info">
            <Avatar name={meInfo.username} url={meInfo.avatarUrl} size={34} />
            <span>
              <b>{meInfo.username}</b>
              <button className="link small" onClick={onLogout}>Log out</button>
            </span>
          </div>
          <button className="icon" onClick={() => setShowSettings(true)} title="Settings" aria-label="Settings">
            ⚙
          </button>
        </div>
        {users.map((u) => (
          <button
            key={u.id}
            className={`user ${u.id === activeId ? 'active' : ''}`}
            onClick={() => setActiveId(u.id)}
          >
            <Avatar name={u.username} url={u.avatarUrl} size={30} />
            {u.username}
            <span className={`dot ${online.includes(u.id) ? 'on' : ''}`} />
          </button>
        ))}
        {users.length === 0 && (
          <p className="muted">No other users yet. Open a private window and register a second account.</p>
        )}
      </aside>

      <main className="main">
        {activeUser ? (
          <>
            <header className="chat-header">
              <div className="header-who">
                <Avatar name={activeUser.username} url={activeUser.avatarUrl} size={38} />
                <div>
                  <b>{activeUser.username}</b>
                  <div className="muted small">
                    {typingFrom === activeUser.id ? 'typing…' : online.includes(activeUser.id) ? 'online' : 'offline'}
                  </div>
                </div>
              </div>
              <div className="call-buttons">
                <button className="outline-btn" onClick={() => setShowWallpaper(true)} title="Change background">
                  🎨 Background
                </button>
                <button disabled={call.status !== 'idle'} onClick={() => startCall(activeUser.id, 'audio')}>
                  📞 Voice
                </button>
                <button disabled={call.status !== 'idle'} onClick={() => startCall(activeUser.id, 'video')}>
                  🎥 Video
                </button>
              </div>
            </header>

            <section className="messages" style={{ background: backgroundCss }}>
              {messages.map((m) => (
                <MessageBubble key={m.id} msg={m} mine={m.senderId === meInfo.id} onOpen={openMessage} />
              ))}
              <div ref={bottomRef} />
            </section>

            <div className="composer-wrap">
              {showEmoji && <EmojiPicker onPick={(e) => handleTyping(text + e)} />}
              <form className="composer" onSubmit={handleSend}>
                <button
                  type="button"
                  className="icon"
                  disabled={sending}
                  title="Send a file"
                  onClick={() => fileInput.current?.click()}
                >
                  {sending ? '…' : '📎'}
                </button>
                <button type="button" className="icon" title="Emoji" onClick={() => setShowEmoji((v) => !v)}>
                  😊
                </button>
                <select className="mode" value={mediaMode} onChange={(e) => setMediaMode(e.target.value as ViewMode)}>
                  <option value="unlimited">Photos/videos: unlimited</option>
                  <option value="once">Photos/videos: view once</option>
                </select>
                <input
                  type="text"
                  value={text}
                  placeholder="Type a message"
                  onChange={(e) => handleTyping(e.target.value)}
                />
                <button type="submit">Send</button>
                <input ref={fileInput} type="file" hidden onChange={handleFile} />
              </form>
            </div>
          </>
        ) : (
          <div className="empty">Select a user on the left to start chatting.</div>
        )}
      </main>

      <CallOverlay
        call={call}
        peerName={peerName}
        localStream={localStream}
        remoteStream={remoteStream}
        onAccept={accept}
        onReject={reject}
        onHangup={hangup}
      />

      {viewer && <MediaViewer url={viewer.url} type={viewer.type} onClose={() => setViewer(null)} />}

      {showSettings && (
        <SettingsPanel
          me={meInfo}
          onClose={() => setShowSettings(false)}
          onProfileChanged={(avatarUrl) => setMeInfo((m) => ({ ...m, avatarUrl }))}
        />
      )}

      {showWallpaper && activeUser && (
        <WallpaperPanel
          current={chatWallpaper}
          chatName={activeUser.username}
          onApply={applyWallpaper}
          onClose={() => setShowWallpaper(false)}
        />
      )}
    </div>
  );
}

function MessageBubble({ msg, mine, onOpen }: { msg: Message; mine: boolean; onOpen: (m: Message) => void }) {
  const time = new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const isMedia = msg.type === 'image' || msg.type === 'video';
  // Recipient of a view-once photo/video who has already opened it
  const used = isMedia && !mine && msg.viewMode === 'once' && msg.viewedAt !== null;

  return (
    <div className={`row ${mine ? 'mine' : ''}`}>
      <div className="bubble">
        {msg.type === 'text' && <p>{msg.body}</p>}

        {used && <p className="muted">🔒 View-once item, already viewed</p>}

        {isMedia && !used && (
          <button className="view-btn" onClick={() => onOpen(msg)}>
            {msg.type === 'image' ? '🖼 Photo' : '🎬 Video'} ·{' '}
            {msg.viewMode === 'once' ? 'View once' : 'Tap to view'}
          </button>
        )}

        {msg.type === 'file' && (
          <button className="view-btn" onClick={() => onOpen(msg)}>
            📄 {msg.fileName || 'File'} · Download
          </button>
        )}

        {isMedia && mine && msg.viewMode === 'once' && (
          <small className="status">{msg.viewedAt ? 'Opened by recipient' : 'Sent · view once'}</small>
        )}

        <small>{time}</small>
      </div>
    </div>
  );
}
