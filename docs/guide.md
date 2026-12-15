# Private Chat App: Step-by-Step Guide

This guide walks you through running the app on your computer, testing every feature, and putting it online for free.

## What the app can do

- Register and log in with a username and password
- Send and receive text messages in real time
- See who is online and who is typing
- Send images and videos
- Make voice calls and video calls between two users

## Part 1: Set up your computer

### Step 1. Install Node.js 22 or newer

1. Go to https://nodejs.org and download the **LTS** version (22 or newer).
2. Run the installer and keep the default options.
3. Open a terminal (Command Prompt, PowerShell, or Terminal on Mac) and check:

```bash
node -v
npm -v
```

Both commands should print version numbers. Node 22.9 or newer is required because the server uses the built-in SQLite database.

### Step 2. Install VS Code (recommended)

Download Visual Studio Code from https://code.visualstudio.com. Open the `private-chat-app` folder with **File > Open Folder**.

### Step 3. Unzip the project

Unzip `private-chat-app.zip`. You should see:

| Folder or file | What it is |
|---|---|
| `server/` | The chat server (Node.js, Express, Socket.IO) |
| `web/` | The website (Next.js, React, TypeScript) |
| `docs/` | This guide |
| `README.md` | Quick reference |

## Part 1b: Set up the Firebase database (required)

The server stores users, messages, and photos or videos in Firebase. The browser never talks to Firebase directly. Only the server does, using a secret key.

### Step 3b-1. Create a Firestore database

1. Open https://console.firebase.google.com and select the project **private-database-cf567**.
2. In the left menu, go to **Build > Firestore Database** (not "Realtime Database"). Click **Create database**.
3. Choose **Start in production mode** and pick a location near you (for example, asia-south1 for India). Click **Enable**.

### Step 3b-2. Turn on Storage

1. In the left menu, go to **Build > Storage** and click **Get started**.
2. Follow the prompts and use the default location. Firebase may ask you to upgrade to the **Blaze (pay-as-you-go)** plan. Storage requires that plan for new projects. Light testing usually stays within the free usage limits, but check the pricing page before you proceed.
3. Copy the **bucket name** shown at the top of the Storage page. It looks like `private-database-cf567.firebasestorage.app`, or ends in `.appspot.com`.

### Step 3b-3. Download the service-account key

1. Click the gear icon, then **Project settings > Service accounts**.
2. Click **Generate new private key** and confirm. A JSON file downloads.
3. Rename it to `firebase-service-account.json` and move it into the `server` folder.

**Keep this file private.** Anyone with it can read and change your database. It is already listed in `.gitignore`, so it won't be uploaded to GitHub. Never paste its contents into a chat or a public place.

### Step 3b-4. Add the Firebase settings to `server/.env`

Open `server/.env` and make sure it contains these lines (use your bucket name from Step 3b-2):

```
PORT=4000
JWT_SECRET=your-long-random-text
CLIENT_ORIGIN=http://localhost:3000
FIREBASE_STORAGE_BUCKET=private-database-cf567.firebasestorage.app
FIREBASE_SERVICE_ACCOUNT_PATH=./firebase-service-account.json
```

### Step 3b-5. Lock the database to the server

The files `firebase/firestore.rules` and `firebase/storage.rules` deny all access from browsers. In the Firebase console, open **Firestore > Rules** and **Storage > Rules**, paste the contents of each file, and click **Publish**. The server still works because it uses the secret key, which bypasses these rules.

### What is stored where

| Data | Location |
|---|---|
| Usernames and password hashes | Firestore, collection `users` |
| Text and media messages | Firestore, collection `messages` |
| Photo and video files | Storage, folder `media/` |

### View once and unlimited

When you attach a photo or video, pick a mode next to the 📎 button:

- **View once:** the receiver can open it one time. After that the file is deleted from Storage, and the bubble says it was opened. The sender sees "Opened" as soon as it happens.
- **Unlimited:** the receiver (and the sender) can open it again and again.

Limitation: no app can stop someone from taking a screenshot or photographing the screen. The viewer blocks right-click and saving, but a screenshot can still be taken.

## Part 2: Run the chat server

### Step 4. Install the server packages

Open a terminal in the `server` folder:

```bash
cd server
npm install
```

### Step 5. Create the settings file

Copy the example settings file.

- Mac or Linux: `cp .env.example .env`
- Windows (PowerShell): `Copy-Item .env.example .env`

Open `.env` and replace `JWT_SECRET` with a long random text, for example `my-super-long-random-text-2026-xyz-123`. This key signs login tokens, so keep it private.

### Step 6. Start the server

```bash
npm run dev
```

You should see `Chat server running on http://localhost:4000`. Keep this terminal open.

To check it works, open http://localhost:4000/api/health in a browser. You should see `{"ok":true}`.

## Part 3: Run the website

### Step 7. Install the website packages

Open a **second** terminal in the `web` folder:

```bash
cd web
npm install
```

### Step 8. Create the website settings file

- Mac or Linux: `cp .env.local.example .env.local`
- Windows (PowerShell): `Copy-Item .env.local.example .env.local`

The default value, `NEXT_PUBLIC_API_URL=http://localhost:4000`, points the site at your server.

### Step 9. Start the website

```bash
npm run dev
```

Open http://localhost:3000 in your browser.

## Part 4: Test the features

### Step 10. Create two accounts

You need two users to test chat and calls.

1. In your normal browser window, click **Register**, choose a username such as `alice`, and a password with at least 6 characters.
2. Open a **private** (incognito) window and go to http://localhost:3000. Register a second user, such as `bob`.

Private windows keep the two logins separate. Each user should now see the other in the left sidebar.

### Step 11. Test text chat

1. In Alice's window, click `bob` in the sidebar.
2. Type a message and press **Send**. It should appear on both screens immediately.
3. Type in Alice's box without sending. Bob's header should show **typing…**.
4. The green dot next to a name means that user is online.

### Step 12. Test images and videos

1. Click the **📎** button and choose a JPG or PNG image. It appears in the chat for both users.
2. Send a short MP4 video. It appears with play controls.
3. Try to send a `.txt` file. The app should show an error, which is the intended behavior.

Files are saved in `server/uploads/`.

### Step 13. Test voice and video calls

1. Click a user, then click **📞 Voice** (or **🎥 Video**).
2. The browser asks for camera and microphone permission. Click **Allow**.
3. In Bob's window, an incoming call appears. Click **Accept**.
4. Speak or show your camera to confirm audio and video work. Click **End call** to finish.

Tip: Use two different browsers, such as Chrome and Edge, so you can see both sides at once. Calls work on `localhost` without extra setup.

## Part 5: How the app works

- **Login:** The server checks your password (hashed with bcrypt) and returns a token that stays valid for 7 days.
- **Chat:** Messages go over Socket.IO, a live connection between the browser and the server. The server saves each message in `server/data/chat.db` (SQLite).
- **Media:** The browser uploads the file to `/api/upload`. The server stores it and sends back a link. The chat message contains only that link.
- **Calls:** Voice and video travel directly between the two browsers (peer to peer, using WebRTC). The server only passes the setup messages (offer, answer, and connection details) between them.

Main files:

| File | Purpose |
|---|---|
| `server/src/index.js` | Login, users, history, uploads, and live events |
| `server/src/db.js` | Database tables |
| `web/lib/useCalls.ts` | All WebRTC call logic |
| `web/components/ChatApp.tsx` | Main chat screen |
| `web/components/CallOverlay.tsx` | Call screen |
| `web/components/AuthForm.tsx` | Login and register |

## Part 6: Put the app online (free)

Plan: the server goes on **Render** (free tier) and the website goes on **Vercel** (free tier). Firebase keeps the data, so it survives restarts.

### Step 14. Put the project on GitHub

1. Create a free account at https://github.com.
2. Create a new **private** repository named `private-chat-app`.
3. Upload the project folder. Do not upload `node_modules`, `.env`, or `.env.local` (the `.gitignore` file already excludes them).

### Step 15. Deploy the server on Render

1. Create a free account at https://render.com and click **New > Web Service**. Connect your GitHub repository.
2. Settings:
   - **Root Directory:** `server`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance type:** Free
3. Under **Environment**, add:
   - `JWT_SECRET` = your long random text
   - `CLIENT_ORIGIN` = your website address (you will get it in Step 16; for now enter `http://localhost:3000` and update it later)
4. Click **Create Web Service**. When it finishes, copy the address, such as `https://private-chat-server.onrender.com`.

Important limits of the free tier:

- The server sleeps after about 15 minutes without visitors, so the first visit may take 30 to 60 seconds to wake up.
- On Render, add the Firebase key as an environment variable named `FIREBASE_SERVICE_ACCOUNT_JSON` (paste the whole JSON file as one line). Do not upload the file itself.

### Step 16. Deploy the website on Vercel

1. Create a free account at https://vercel.com and click **Add New > Project**. Import your GitHub repository.
2. Settings:
   - **Root Directory:** `web`
   - **Framework Preset:** Next.js (detected automatically)
3. Under **Environment Variables**, add `NEXT_PUBLIC_API_URL` = your Render address from Step 15, for example `https://private-chat-server.onrender.com`.
4. Click **Deploy**. Vercel gives you an address such as `https://private-chat.vercel.app`.
5. Go back to Render, set `CLIENT_ORIGIN` to your Vercel address, and let it redeploy.

### Step 17. Test the online version

Open the Vercel address in two browsers and repeat Steps 10 to 13. Calls need HTTPS, which Vercel and Render provide.

### Step 18. Make calls work across different networks (TURN)

The starter uses only a free STUN server. STUN works on most home networks, but some mobile data networks and office firewalls block direct connections. For those cases you need a TURN relay.

1. Sign up for a free TURN service, such as Metered (https://www.metered.ca) or Open Relay, and copy the server address, username, and password it gives you.
2. Open `web/lib/useCalls.ts` and add the TURN entry to `ICE_SERVERS`:

```ts
const ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'turn:YOUR_TURN_HOST:443', username: 'YOUR_USERNAME', credential: 'YOUR_PASSWORD' },
  ],
};
```

3. Commit the change so Vercel redeploys.

## Part 7: Next steps

Once the basics work, these are the most useful upgrades, in order:

1. **Upload limits:** Add a daily upload limit per user.
2. **Clean up:** Delete media that was never attached to a message.
3. **Group chats:** Add a `rooms` table and send messages to a room instead of one user.
4. **Notifications:** Add the Web Push API so users are notified when the app is closed.
5. **Security:** Add rate limiting on login, email verification, and a password reset flow.
6. **End-to-end encryption:** This is complex. Study the Signal protocol before building it.
7. **Scale calls:** For group video calls, switch to LiveKit (free open source or cloud tier).

## Troubleshooting

| Problem | Fix |
|---|---|
| `Cannot find module` or install errors | Run `npm install` again in the folder you are in |
| The site says "Failed to fetch" | Check the server is running and `NEXT_PUBLIC_API_URL` is correct |
| Browser blocks the connection (CORS) | Set `CLIENT_ORIGIN` on the server to the exact website address (no trailing slash) |
| Camera or microphone not working | Allow permission in the browser's address bar. Calls need HTTPS or `localhost` |
| Call connects but there is no sound or video on one side | Add a TURN server (Step 18) |
| `node: --env-file-if-exists` error | Your Node.js is older than 22.9. Install Node 22 LTS |
| Changes to the server don't apply | Use `npm run dev`, which restarts automatically when files change |
| `Firebase key not found` | Put `firebase-service-account.json` in the `server` folder, or fix `FIREBASE_SERVICE_ACCOUNT_PATH` |
| `Set FIREBASE_STORAGE_BUCKET` | Add the bucket name to `server/.env` (Step 3b-4) |
| Photo upload fails with a storage or billing error | Confirm Storage is turned on and the project is on the Blaze plan if the console asks |
| Firestore asks for an index | Not needed for this app. If it happens, check that the Firestore database (not Realtime Database) was created |

## Security checklist before real use

- Use a long, random `JWT_SECRET` and never commit `.env`
- Serve everything over HTTPS (Vercel and Render do this by default)
- Keep the Firebase key secret and the rules set to deny all
- Keep the users' data private: the server only sends a user's messages to that user and their chat partner
- Add rate limiting before opening registration to the public
