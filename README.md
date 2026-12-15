# Private Chat App (starter)

A private one-to-one chat app with:
- Register / login (passwords hashed with bcrypt, JWT sessions)
- Realtime text messages (Socket.IO), online status, typing indicator
- Sending images and videos
- Voice and video calls (WebRTC, signaling through the server)

## Folders
- `server/` — Node.js + Express + Socket.IO + SQLite (built into Node 22)
- `web/` — Next.js (React + TypeScript) frontend
- `docs/` — step-by-step guide (PDF)

## Quick start
See `docs/Private-Chat-App-Guide.pdf` for full steps.

```bash
# terminal 1
cd server && npm install && cp .env.example .env && npm run dev

# terminal 2
cd web && npm install && cp .env.local.example .env.local && npm run dev
```
Open http://localhost:3000 in two browser windows (use a private window for the second user).
