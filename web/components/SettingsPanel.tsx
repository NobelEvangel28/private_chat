'use client';

import { useState } from 'react';
import type { ChangeEvent } from 'react';
import { uploadPhoto } from '@/lib/api';
import type { User } from '@/lib/types';
import Avatar from './Avatar';

type Props = {
  me: User;
  onClose: () => void;
  onProfileChanged: (avatarUrl: string) => void;
};

export default function SettingsPanel({ me, onClose, onProfileChanged }: Props) {
  const [busy, setBusy] = useState(false);

  async function handlePhoto(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const { avatarUrl } = await uploadPhoto(file);
      onProfileChanged(avatarUrl);
    } catch (err) {
      alert((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="overlay" onClick={onClose}>
      <div className="settings-card" onClick={(e) => e.stopPropagation()}>
        <div className="settings-head">
          <h2>Settings</h2>
          <button className="icon-close" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <section className="settings-section">
          <h3>Profile photo</h3>
          <div className="profile-row">
            <Avatar name={me.username} url={me.avatarUrl} size={64} />
            <div>
              <label className="btn-like">
                {busy ? 'Uploading…' : 'Choose photo'}
                <input type="file" accept="image/*" hidden disabled={busy} onChange={handlePhoto} />
              </label>
              <p className="muted small">JPG, PNG, WEBP or GIF, up to 5 MB</p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
