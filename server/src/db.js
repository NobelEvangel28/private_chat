import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

// The database is a single file inside server/data/ (no separate DB server needed).
const dataDir = path.join(import.meta.dirname, '..', 'data');
fs.mkdirSync(dataDir, { recursive: true });

export const db = new DatabaseSync(path.join(dataDir, 'chat.db'));

db.exec(`
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    avatar_url TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sender_id INTEGER NOT NULL REFERENCES users(id),
    receiver_id INTEGER NOT NULL REFERENCES users(id),
    type TEXT NOT NULL,
    body TEXT,
    media_url TEXT,
    file_name TEXT,
    view_mode TEXT NOT NULL DEFAULT 'unlimited',
    viewed_at TEXT,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_messages_pair
    ON messages (sender_id, receiver_id, id);

  -- one background per pair of users; shared by both people in the chat
  CREATE TABLE IF NOT EXISTS conversation_wallpapers (
    pair_key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_by INTEGER,
    updated_at TEXT NOT NULL
  );
`);

// Upgrade databases created by earlier versions of the app
function addColumnIfMissing(table, column, definition) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!columns.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}
addColumnIfMissing('users', 'avatar_url', 'TEXT');
addColumnIfMissing('messages', 'file_name', 'TEXT');
addColumnIfMissing('messages', 'view_mode', "TEXT NOT NULL DEFAULT 'unlimited'");
addColumnIfMissing('messages', 'viewed_at', 'TEXT');
