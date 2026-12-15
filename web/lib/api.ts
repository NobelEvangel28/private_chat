import { API_URL } from './config';
import type { MessageType } from './types';

export function getToken(): string | null {
  return typeof window === 'undefined' ? null : localStorage.getItem('token');
}

// Normal JSON request
export async function api<T>(path: string, method: 'GET' | 'POST' | 'PUT' = 'GET', body?: unknown): Promise<T> {
  const token = getToken();
  const res = await fetch(API_URL + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data as T;
}

// File upload (multipart). Don't set Content-Type here; the browser sets it.
async function postFile<T>(path: string, field: string, file: File): Promise<T> {
  const form = new FormData();
  form.append(field, file);
  const token = getToken();
  const res = await fetch(API_URL + path, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: form,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Upload failed');
  return data as T;
}

export function uploadFile(file: File) {
  return postFile<{ type: MessageType; url: string; fileName: string }>('/api/upload', 'file', file);
}

export function uploadPhoto(file: File) {
  return postFile<{ avatarUrl: string }>('/api/profile/photo', 'photo', file);
}

export function uploadWallpaper(file: File) {
  return postFile<{ url: string }>('/api/wallpaper/upload', 'wallpaper', file);
}
