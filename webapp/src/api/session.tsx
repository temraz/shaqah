// The signed-in user, loaded from the saved token.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { get, getToken, setToken, setUnauthorizedHandler } from './client';
import type { User } from './types';

interface SessionCtx {
  me: User | null;
  ready: boolean;
  signIn: (token: string, user: User) => void;
  signOut: () => void;
}

const Ctx = createContext<SessionCtx>({ me: null, ready: false, signIn: () => {}, signOut: () => {} });

export function SessionProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [me, setMe] = useState<User | null>(null);
  const [ready, setReady] = useState(!getToken());
  const signOut = () => {
    setToken(null);
    setMe(null);
    qc.clear();
  };
  useEffect(() => {
    setUnauthorizedHandler(signOut);
    if (!getToken()) return;
    get<User>('/me')
      .then(setMe)
      .catch(() => setToken(null))
      .finally(() => setReady(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const signIn = (token: string, user: User) => {
    setToken(token);
    qc.clear();
    setMe(user);
  };
  return <Ctx.Provider value={{ me, ready, signIn, signOut }}>{children}</Ctx.Provider>;
}

export const useSession = () => useContext(Ctx);
/** The signed-in user (null when signed out). */
export const useMe = () => useContext(Ctx).me;
