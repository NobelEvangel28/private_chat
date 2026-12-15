'use client';

import { useEffect, useState } from 'react';
import AuthForm from '@/components/AuthForm';
import ChatApp from '@/components/ChatApp';
import type { User } from '@/lib/types';

export default function Home() {
  const [token, setToken] = useState<string | null>(null);
  const [me, setMe] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  // Restore the login from the previous visit
  useEffect(() => {
    const savedToken = localStorage.getItem('token');
    const savedUser = localStorage.getItem('user');
    if (savedToken && savedUser) {
      setToken(savedToken);
      setMe(JSON.parse(savedUser));
    }
    setReady(true);
  }, []);

  const handleAuth = (newToken: string, user: User) => {
    localStorage.setItem('token', newToken);
    localStorage.setItem('user', JSON.stringify(user));
    setToken(newToken);
    setMe(user);
  };

  const logout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setToken(null);
    setMe(null);
  };

  if (!ready) return null;
  if (!token || !me) return <AuthForm onAuth={handleAuth} />;
  return <ChatApp token={token} me={me} onLogout={logout} />;
}
