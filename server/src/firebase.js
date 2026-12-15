import fs from 'node:fs';
import path from 'node:path';
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';

// The service-account key lets this server (and only this server) read and write
// Firestore and Storage. Keep the key secret. Never put it in the website folder.
function loadServiceAccount() {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    return JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
  }
  const file = path.resolve(process.cwd(), process.env.FIREBASE_SERVICE_ACCOUNT_PATH || './firebase-service-account.json');
  if (!fs.existsSync(file)) {
    throw new Error(`Firebase key not found at ${file}. Download it as described in the guide (Firebase setup).`);
  }
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

if (!process.env.FIREBASE_STORAGE_BUCKET) {
  throw new Error('Set FIREBASE_STORAGE_BUCKET in server/.env (see .env.example).');
}

const app = initializeApp({
  credential: cert(loadServiceAccount()),
  storageBucket: process.env.FIREBASE_STORAGE_BUCKET,
});

export const db = getFirestore(app);
export const bucket = getStorage(app).bucket();
