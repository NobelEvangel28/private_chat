export type User = { id: number; username: string; avatarUrl: string | null };

export type ViewMode = 'unlimited' | 'once';
export type MessageType = 'text' | 'image' | 'video' | 'file';

export type Message = {
  id: number;
  senderId: number;
  receiverId: number;
  type: MessageType;
  body: string | null;
  mediaUrl: null; // never sent to the browser; use /open instead
  fileName: string | null;
  viewMode: ViewMode;
  viewedAt: string | null;
  createdAt: string;
};
