import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import { Server } from 'socket.io';
import { db } from './db.js';

const PORT = process.env.PORT || 4000;
const JWT_SECRET = process.env.JWT_SECRET || 'dev-only-secret-change-me';
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || 'http://localhost:3000';

// Chat files are private: only reachable through /api/media with a short-lived token.
const UPLOAD_DIR = path.join(import.meta.dirname, '..', 'uploads');
// Profile photos are public (anyone chatting with you can see your photo).
const AVATAR_DIR = path.join(import.meta.dirname, '..', 'avatars');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
fs.mkdirSync(AVATAR_DIR, { recursive: true });
// Chat backgrounds uploaded by users (public, random file names)
const WALLPAPER_DIR = path.join(import.meta.dirname, '..', 'wallpapers');
fs.mkdirSync(WALLPAPER_DIR, { recursive: true });

// Media types that get a photo/video viewer. Other files are downloads.
const MEDIA_TYPES = {
  'image/jpeg': 'image',
  'image/png': 'image',
  'image/gif': 'image',
  'image/webp': 'image',
  'video/mp4': 'video',
  'video/webm': 'video',
};

// Files that could run code or render HTML in the browser are never accepted.
const BLOCKED_EXTENSIONS = new Set([
  '.exe', '.bat', '.cmd', '.com', '.scr', '.msi', '.js', '.vbs', '.ps1',
  '.sh', '.jar', '.html', '.htm', '.svg', '.php', '.dll',
]);

const AVATAR_TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' };

const app = express();
app.use(cors({ origin: CLIENT_ORIGIN }));
app.use(express.json());
app.use('/avatars', express.static(AVATAR_DIR));
app.use('/wallpapers', express.static(WALLPAPER_DIR));

// ---------- helpers ----------
function signToken(user) {
  return jwt.sign({ id: user.id, username: user.username }, JWT_SECRET, { expiresIn: '7d' });
}

function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Please log in' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Session expired, please log in again' });
  }
}

// Sends an update (for example "viewed") to both people in a chat
function emitToBoth(senderId, receiverId, event, payload) {
  sendToUser(senderId, event, payload);
  sendToUser(receiverId, event, payload);
}

// ---------- auth routes ----------
app.get('/', (req, res) => res.send('Chat API is running. Open the website at http://localhost:3000'));
app.get('/api/health', (req, res) => res.json({ ok: true }));

app.post('/api/register', async (req, res) => {
  const username = String(req.body.username || '').trim().toLowerCase();
  const password = String(req.body.password || '');

  if (!/^[a-z0-9_]{3,20}$/.test(username)) {
    return res.status(400).json({ error: 'Username must be 3-20 letters, numbers or _' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  }
  if (db.prepare('SELECT id FROM users WHERE username = ?').get(username)) {
    return res.status(409).json({ error: 'Username already taken' });
  }

  const hash = await bcrypt.hash(password, 10);
  const info = db
    .prepare('INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)')
    .run(username, hash, new Date().toISOString());
  const user = { id: Number(info.lastInsertRowid), username };
  res.json({ token: signToken(user), user });
});

app.post('/api/login', async (req, res) => {
  const username = String(req.body.username || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const row = db.prepare('SELECT * FROM users WHERE username = ?').get(username);

  if (!row || !(await bcrypt.compare(password, row.password_hash))) {
    return res.status(401).json({ error: 'Wrong username or password' });
  }
  const user = { id: row.id, username: row.username };
  res.json({ token: signToken(user), user });
});

// ---------- profile ----------
app.get('/api/me', requireAuth, (req, res) => {
  const user = db
    .prepare('SELECT id, username, avatar_url AS avatarUrl FROM users WHERE id = ?')
    .get(req.user.id);
  if (!user) return res.status(404).json({ error: 'Account not found, please log in again' });
  res.json(user);
});

const avatarUpload = multer({
  storage: multer.diskStorage({
    destination: AVATAR_DIR,
    filename: (req, file, cb) => cb(null, crypto.randomUUID() + (AVATAR_TYPES[file.mimetype] || '')),
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, Boolean(AVATAR_TYPES[file.mimetype])),
});

app.post('/api/profile/photo', requireAuth, avatarUpload.single('photo'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'Please choose a JPG, PNG, WEBP or GIF image up to 5 MB' });
  }
  const avatarUrl = `/avatars/${req.file.filename}`;
  db.prepare('UPDATE users SET avatar_url = ? WHERE id = ?').run(avatarUrl, req.user.id);
  io.emit('users:changed'); // everyone refreshes their contact list
  res.json({ avatarUrl });
});

// ---------- data routes ----------
app.get('/api/users', requireAuth, (req, res) => {
  const users = db
    .prepare('SELECT id, username, avatar_url AS avatarUrl FROM users WHERE id != ? ORDER BY username')
    .all(req.user.id);
  res.json(users);
});

app.get('/api/messages/:otherId', requireAuth, (req, res) => {
  const me = req.user.id;
  const other = Number(req.params.otherId);
  const rows = db
    .prepare(`
      SELECT id, sender_id AS senderId, receiver_id AS receiverId, type, body,
             NULL AS mediaUrl, file_name AS fileName, view_mode AS viewMode,
             viewed_at AS viewedAt, created_at AS createdAt
      FROM messages
      WHERE (sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?)
      ORDER BY id DESC
      LIMIT 200
    `)
    .all(me, other, other, me);
  res.json(rows.reverse());
});

// Called when someone taps a photo, video or file to open it.
// Returns a short-lived link, and records the view for "view once" media.
app.post('/api/messages/:id/open', requireAuth, (req, res) => {
  const msg = db.prepare('SELECT * FROM messages WHERE id = ?').get(Number(req.params.id));
  const me = req.user.id;

  if (!msg || msg.type === 'text') return res.status(404).json({ error: 'Not found' });
  if (me !== msg.sender_id && me !== msg.receiver_id) {
    return res.status(403).json({ error: 'Not allowed' });
  }

  const isReceiver = me === msg.receiver_id;
  if (isReceiver && msg.view_mode === 'once') {
    if (msg.viewed_at) {
      return res.status(410).json({ error: 'This was a view-once item and has already been viewed' });
    }
    const viewedAt = new Date().toISOString();
    db.prepare('UPDATE messages SET viewed_at = ? WHERE id = ?').run(viewedAt, msg.id);
    emitToBoth(msg.sender_id, msg.receiver_id, 'message:updated', { id: msg.id, viewedAt });
  }

  const token = jwt.sign({ mid: msg.id }, JWT_SECRET, { expiresIn: '2m' });
  res.json({ url: `/api/media/${msg.id}?t=${token}`, type: msg.type });
});

// Serves the file itself. Needs the short-lived token from /open.
app.get('/api/media/:id', (req, res) => {
  const id = Number(req.params.id);
  try {
    const payload = jwt.verify(String(req.query.t || ''), JWT_SECRET);
    if (payload.mid !== id) throw new Error('wrong item');
  } catch {
    return res.status(401).json({ error: 'Link expired, please tap to open again' });
  }

  const msg = db.prepare('SELECT type, media_url, file_name FROM messages WHERE id = ?').get(id);
  if (!msg?.media_url) return res.status(404).json({ error: 'File not found' });

  const filePath = path.join(UPLOAD_DIR, path.basename(msg.media_url));
  res.set('X-Content-Type-Options', 'nosniff');
  if (msg.type === 'file') {
    return res.download(filePath, msg.file_name || 'file'); // always downloads, never displays
  }
  res.sendFile(filePath);
});

// ---------- chat backgrounds (shared by both people in a chat) ----------
const PRESET_NAMES = ['Default', 'Lavender', 'Soft mist', 'Violet dusk', 'Deep night', 'Plain white'];
const GENERATED_THEMES = ['sunset', 'night', 'ocean', 'forest'];

function pairKey(a, b) {
  return `${Math.min(a, b)}-${Math.max(a, b)}`;
}

// Accepts only the known shapes, so nothing else can be stored
function cleanWallpaper(v) {
  if (v?.type === 'preset' && PRESET_NAMES.includes(v.name)) return { type: 'preset', name: v.name };
  if (v?.type === 'generated' && GENERATED_THEMES.includes(v.theme) && Number.isInteger(v.seed)) {
    return { type: 'generated', theme: v.theme, seed: v.seed };
  }
  if (v?.type === 'custom' && typeof v.url === 'string' && /^\/wallpapers\/[\w-]+\.(jpg|png|webp|gif)$/.test(v.url)) {
    return { type: 'custom', url: v.url };
  }
  return null;
}

app.get('/api/wallpaper/:otherId', requireAuth, (req, res) => {
  const key = pairKey(req.user.id, Number(req.params.otherId));
  const row = db.prepare('SELECT value FROM conversation_wallpapers WHERE pair_key = ?').get(key);
  res.json({ value: row ? JSON.parse(row.value) : null });
});

app.put('/api/wallpaper/:otherId', requireAuth, (req, res) => {
  const me = req.user.id;
  const other = Number(req.params.otherId);
  const spec = cleanWallpaper(req.body?.value);
  if (!spec) return res.status(400).json({ error: 'Invalid wallpaper' });
  if (!db.prepare('SELECT id FROM users WHERE id = ?').get(other)) {
    return res.status(404).json({ error: 'User not found' });
  }

  const key = pairKey(me, other);
  db.prepare(`
    INSERT INTO conversation_wallpapers (pair_key, value, updated_by, updated_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(pair_key) DO UPDATE SET
      value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at
  `).run(key, JSON.stringify(spec), me, new Date().toISOString());

  // Both people see the new background straight away
  emitToBoth(me, other, 'wallpaper:changed', { pairKey: key, value: spec });
  res.json({ value: spec });
});

const wallpaperUpload = multer({
  storage: multer.diskStorage({
    destination: WALLPAPER_DIR,
    filename: (req, file, cb) => cb(null, crypto.randomUUID() + (AVATAR_TYPES[file.mimetype] || '')),
  }),
  limits: { fileSize: 3 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, Boolean(AVATAR_TYPES[file.mimetype])),
});

app.post('/api/wallpaper/upload', requireAuth, wallpaperUpload.single('wallpaper'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'Please choose a JPG, PNG, WEBP or GIF image up to 3 MB' });
  }
  res.json({ url: `/wallpapers/${req.file.filename}` });
});

// ---------- file upload (photos, videos and any other file) ----------
const chatUpload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (req, file, cb) => {
      cb(null, crypto.randomUUID() + path.extname(file.originalname).toLowerCase());
    },
  }),
  limits: { fileSize: 50 * 1024 * 1024 }, // 50 MB
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, !BLOCKED_EXTENSIONS.has(ext));
  },
});

app.post('/api/upload', requireAuth, chatUpload.single('file'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'That file type is not allowed, or the file is over 50 MB' });
  }
  res.json({
    type: MEDIA_TYPES[req.file.mimetype] || 'file',
    url: `/uploads/${req.file.filename}`,
    fileName: path.basename(req.file.originalname).slice(0, 200),
  });
});

app.use((err, req, res, next) => {
  res.status(400).json({ error: err.message });
});

// ---------- realtime (Socket.IO) ----------
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: CLIENT_ORIGIN } });

// userId -> Set of socket ids (one user can have several tabs open)
const online = new Map();

io.use((socket, next) => {
  try {
    socket.user = jwt.verify(socket.handshake.auth?.token, JWT_SECRET);
    next();
  } catch {
    next(new Error('unauthorized'));
  }
});

function sendToUser(userId, event, payload) {
  for (const socketId of online.get(userId) || []) {
    io.to(socketId).emit(event, payload);
  }
}

function broadcastPresence() {
  io.emit('presence', [...online.keys()]);
}

io.on('connection', (socket) => {
  const me = socket.user.id;

  if (!online.has(me)) online.set(me, new Set());
  online.get(me).add(socket.id);
  broadcastPresence();

  // Send a text, image, video or file message
  socket.on('message:send', (data, ack) => {
    const to = Number(data?.to);
    const type = data?.type;
    const body = typeof data?.body === 'string' ? data.body.slice(0, 2000) : null;
    const mediaUrl =
      typeof data?.mediaUrl === 'string' && data.mediaUrl.startsWith('/uploads/')
        ? data.mediaUrl
        : null;
    const fileName = typeof data?.fileName === 'string' ? data.fileName.slice(0, 200) : null;
    // View-once applies only to photos and videos
    const viewMode = ['image', 'video'].includes(type) && data?.viewMode === 'once' ? 'once' : 'unlimited';

    if (!to || !['text', 'image', 'video', 'file'].includes(type)) {
      return ack?.({ error: 'Invalid message' });
    }
    if (type === 'text' && !body?.trim()) return ack?.({ error: 'Message is empty' });
    if (type !== 'text' && !mediaUrl) return ack?.({ error: 'Missing file' });

    const createdAt = new Date().toISOString();
    const info = db
      .prepare(`
        INSERT INTO messages (sender_id, receiver_id, type, body, media_url, file_name, view_mode, viewed_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?)
      `)
      .run(me, to, type, body, mediaUrl, type === 'file' ? fileName : null, viewMode, createdAt);

    // The file link is never sent in chat. Viewers get it only through /open.
    const msg = {
      id: Number(info.lastInsertRowid),
      senderId: me,
      receiverId: to,
      type,
      body,
      mediaUrl: null,
      fileName: type === 'file' ? fileName : null,
      viewMode,
      viewedAt: null,
      createdAt,
    };
    sendToUser(to, 'message:new', msg);
    sendToUser(me, 'message:new', msg); // so the sender's other tabs update too
    ack?.({ ok: true });
  });

  // "is typing..." indicator
  socket.on('typing', (data) => {
    if (!data) return;
    sendToUser(Number(data.to), 'typing', { from: me, isTyping: Boolean(data.isTyping) });
  });

  // Call signaling: the server only relays WebRTC messages between two users.
  // Audio and video travel directly between browsers (peer to peer).
  for (const event of ['call:offer', 'call:answer', 'call:ice', 'call:reject', 'call:end']) {
    socket.on(event, (data) => {
      if (!data) return;
      const { to, ...rest } = data;
      sendToUser(Number(to), event, { from: me, ...rest });
    });
  }

  socket.on('disconnect', () => {
    const sockets = online.get(me);
    sockets?.delete(socket.id);
    if (sockets && sockets.size === 0) online.delete(me);
    broadcastPresence();
  });
});

server.listen(PORT, () => {
  console.log(`Chat server running on http://localhost:${PORT}`);
});
