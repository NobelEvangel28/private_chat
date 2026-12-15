'use client';

import { fileUrl } from '@/lib/config';

const COLORS = ['#7c3aed', '#6d28d9', '#8b5cf6', '#a21caf', '#7e22ce', '#9333ea'];

// Shows the profile photo, or the first letter of the name when there is no photo
export default function Avatar({ name: rawName, url, size = 36 }: { name?: string | null; url?: string | null; size?: number }) {
  const name = rawName || '?';
  const box = { width: size, height: size, minWidth: size };
  if (url) {
    return <img className="avatar" src={fileUrl(url)} alt={name} style={box} />;
  }
  const color = COLORS[(name.charCodeAt(0) || 0) % COLORS.length];
  return (
    <span className="avatar letter" style={{ ...box, background: color, fontSize: size * 0.42 }}>
      {name.charAt(0).toUpperCase()}
    </span>
  );
}
