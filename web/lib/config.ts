export const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

// Turns a path like "/api/media/..." into a full URL on the chat server.
export function fileUrl(path: string): string {
  return path.startsWith('http') ? path : API_URL + path;
}
