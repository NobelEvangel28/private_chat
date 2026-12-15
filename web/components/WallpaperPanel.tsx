'use client';

import { useState } from 'react';
import type { ChangeEvent } from 'react';
import { uploadWallpaper } from '@/lib/api';
import { PRESETS, THEMES, randomSeed, sameWallpaper, wallpaperCss } from '@/lib/wallpapers';
import type { ThemeName, WallpaperSpec } from '@/lib/wallpapers';

type Props = {
  current: WallpaperSpec | null;
  chatName: string;
  onApply: (spec: WallpaperSpec) => void;
  onClose: () => void;
};

const PREVIEW_SEED = 42;
const MAX_BYTES = 3 * 1024 * 1024;

export default function WallpaperPanel({ current, chatName, onApply, onClose }: Props) {
  const [busy, setBusy] = useState(false);
  const [theme, setTheme] = useState<ThemeName>(
    current?.type === 'generated' ? current.theme : 'sunset'
  );
  const themeLabel = THEMES.find((t) => t.name === theme)?.label ?? 'Sunset';

  async function handleUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_BYTES) {
      alert('Please choose an image under 3 MB');
      return;
    }
    setBusy(true);
    try {
      const { url } = await uploadWallpaper(file);
      onApply({ type: 'custom', url });
    } catch (err) {
      alert((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="overlay" onClick={onClose}>
      <div className="settings-card wide" onClick={(e) => e.stopPropagation()}>
        <div className="settings-head">
          <div>
            <h2>Background</h2>
            <p className="muted small">Everyone in this chat with {chatName} sees the background you choose.</p>
          </div>
          <button className="icon-close" onClick={onClose} aria-label="Close">✕</button>
        </div>

        <section className="settings-section">
          <h3>Generated pictures</h3>
          <div className="theme-grid">
            {THEMES.map((t) => {
              const spec: WallpaperSpec = { type: 'generated', theme: t.name, seed: PREVIEW_SEED };
              return (
                <button
                  key={t.name}
                  type="button"
                  className={`theme-tile ${sameWallpaper(current, spec) ? 'selected' : ''}`}
                  style={{ background: wallpaperCss(spec) }}
                  onClick={() => {
                    setTheme(t.name);
                    onApply(spec);
                  }}
                >
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            className="btn-like outline"
            onClick={() => onApply({ type: 'generated', theme, seed: randomSeed() })}
          >
            🎲 New {themeLabel.toLowerCase()} picture
          </button>
        </section>

        <section className="settings-section">
          <h3>Solid colors</h3>
          <div className="swatches">
            {PRESETS.map((p) => {
              const spec: WallpaperSpec = { type: 'preset', name: p.name };
              return (
                <button
                  key={p.name}
                  type="button"
                  className={`swatch ${sameWallpaper(current, spec) ? 'selected' : ''}`}
                  style={{ background: p.css }}
                  onClick={() => onApply(spec)}
                  aria-label={p.name}
                  title={p.name}
                />
              );
            })}
          </div>
        </section>

        <section className="settings-section">
          <h3>Your own picture</h3>
          <label className="btn-like outline">
            {busy ? 'Uploading…' : 'Upload an image'}
            <input type="file" accept="image/*" hidden disabled={busy} onChange={handleUpload} />
          </label>
          <p className="muted small">JPG, PNG, WEBP or GIF, under 3 MB.</p>
        </section>
      </div>
    </div>
  );
}
