import { fileUrl } from './config';

export type ThemeName = 'sunset' | 'night' | 'ocean' | 'forest';

// A background is one of three kinds. Only this small description is stored and shared;
// generated pictures are drawn from it on each screen, so everyone sees the same picture.
export type WallpaperSpec =
  | { type: 'preset'; name: string }
  | { type: 'generated'; theme: ThemeName; seed: number }
  | { type: 'custom'; url: string };

export const PRESETS: { name: string; css: string }[] = [
  { name: 'Default', css: '#faf8ff' },
  { name: 'Lavender', css: 'linear-gradient(135deg, #ede9fe, #ddd6fe)' },
  { name: 'Soft mist', css: 'linear-gradient(180deg, #ffffff, #f3e8ff)' },
  { name: 'Violet dusk', css: 'linear-gradient(160deg, #7c3aed, #c4b5fd)' },
  { name: 'Deep night', css: 'linear-gradient(160deg, #1e1b4b, #4c1d95)' },
  { name: 'Plain white', css: '#ffffff' },
];

export const THEMES: { name: ThemeName; label: string; sky: string[]; sun: string; hills: string[]; stars: boolean }[] = [
  { name: 'sunset', label: 'Sunset', sky: ['#fbcfe8', '#c4b5fd', '#7c3aed'], sun: '#fde68a', hills: ['#a78bfa', '#7c3aed', '#4c1d95'], stars: false },
  { name: 'night', label: 'Night sky', sky: ['#1e1b4b', '#312e81', '#4c1d95'], sun: '#e0e7ff', hills: ['#4338ca', '#312e81', '#1e1b4b'], stars: true },
  { name: 'ocean', label: 'Ocean', sky: ['#dbeafe', '#c4b5fd', '#8b5cf6'], sun: '#ffffff', hills: ['#818cf8', '#6d28d9', '#4c1d95'], stars: false },
  { name: 'forest', label: 'Misty hills', sky: ['#ede9fe', '#f5f3ff', '#e9d5ff'], sun: '#fef3c7', hills: ['#c4b5fd', '#8b5cf6', '#5b21b6'], stars: false },
];

export const DEFAULT_WALLPAPER: WallpaperSpec = { type: 'preset', name: 'Default' };

// Small seeded random generator: the same seed always gives the same numbers
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

// Draws a simple scene: sky, sun or moon, stars (night only), and layered hills
export function generateSvg(theme: ThemeName, seed: number): string {
  const t = THEMES.find((x) => x.name === theme) ?? THEMES[0];
  const r = rng(seed);
  const W = 1200;
  const H = 800;

  const stops = t.sky
    .map((c, i) => `<stop offset="${(i / (t.sky.length - 1)).toFixed(2)}" stop-color="${c}"/>`)
    .join('');
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">`;
  svg += `<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">${stops}</linearGradient></defs>`;
  svg += `<rect width="${W}" height="${H}" fill="url(#sky)"/>`;

  if (t.stars) {
    for (let i = 0; i < 140; i++) {
      const x = (r() * W).toFixed(0);
      const y = (r() * H * 0.6).toFixed(0);
      const radius = (r() * 2 + 0.5).toFixed(1);
      const opacity = (0.4 + r() * 0.6).toFixed(2);
      svg += `<circle cx="${x}" cy="${y}" r="${radius}" fill="#ffffff" opacity="${opacity}"/>`;
    }
  }

  const sunX = (W * (0.2 + r() * 0.6)).toFixed(0);
  const sunY = (H * (0.18 + r() * 0.22)).toFixed(0);
  const sunR = (60 + r() * 90).toFixed(0);
  svg += `<circle cx="${sunX}" cy="${sunY}" r="${sunR}" fill="${t.sun}" opacity="0.9"/>`;

  for (let layer = 0; layer < 3; layer++) {
    const base = H * (0.55 + layer * 0.13);
    const steps = 8;
    let d = `M0 ${H} L0 ${base.toFixed(0)}`;
    for (let i = 1; i <= steps; i++) {
      const x = (W / steps) * i;
      const cx = x - W / steps / 2;
      const cy = base - (r() * 160 + 20);
      const y = base - (r() * 120 + 20);
      d += ` Q ${cx.toFixed(0)} ${cy.toFixed(0)} ${x.toFixed(0)} ${y.toFixed(0)}`;
    }
    d += ` L${W} ${H} Z`;
    svg += `<path d="${d}" fill="${t.hills[layer]}" opacity="0.92"/>`;
  }

  return svg + '</svg>';
}

// The CSS "background" value for a spec (used for the chat area and previews)
export function wallpaperCss(spec: WallpaperSpec | null): string {
  if (!spec) return PRESETS[0].css;
  if (spec.type === 'preset') return PRESETS.find((p) => p.name === spec.name)?.css ?? PRESETS[0].css;
  if (spec.type === 'generated') {
    const svg = generateSvg(spec.theme, spec.seed);
    return `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}") center / cover no-repeat`;
  }
  return `url("${fileUrl(spec.url)}") center / cover no-repeat`;
}

export function randomSeed(): number {
  return Math.floor(Math.random() * 1_000_000_000);
}

export function sameWallpaper(a: WallpaperSpec | null, b: WallpaperSpec): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
