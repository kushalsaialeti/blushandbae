'use client';

/**
 * The signed-in customer (cookies only, never tokens in JS: section 12). On sign-in, or when a
 * saved session is found, the device's guest wishlist is merged into the account's and the
 * wishlist then follows the account (section 13, Phase 6).
 */
import type { SessionUser } from '@bb/shared';
import { useEffect } from 'react';
import { create } from 'zustand';
import { api, ClientApiError, refreshSession } from './api';
import { useWishlistStore } from './wishlist';

type Status = 'unknown' | 'guest' | 'signedIn';

interface SessionState {
  status: Status;
  user: SessionUser | null;
  setUser: (user: SessionUser | null) => void;
}

export const useSessionStore = create<SessionState>((set) => ({
  status: 'unknown',
  user: null,
  setUser: (user) => {
    set({ user, status: user ? 'signedIn' : 'guest' });
  },
}));

/** While the wishlist is being replaced by the merged list, don't echo it back to the API. */
let syncing = false;

async function mergeWishlist(): Promise<void> {
  syncing = true;
  try {
    const local = useWishlistStore.getState().productIds;
    const { productIds } = await api.post<{ productIds: string[] }>('/me/wishlist/merge', {
      productIds: local,
    });
    useWishlistStore.setState({ productIds });
  } catch (err: unknown) {
    console.error('wishlist merge failed', err);
  } finally {
    syncing = false;
  }
}

async function signedIn(user: SessionUser): Promise<void> {
  useSessionStore.getState().setUser(user);
  await mergeWishlist();
}

/** Restores a saved session on page load (renewing the access cookie if it lapsed). */
export async function loadSession(): Promise<void> {
  const me = () => api.get<{ user: SessionUser }>('/auth/me');
  try {
    await signedIn((await me()).user);
  } catch (err: unknown) {
    if (err instanceof ClientApiError && err.status === 401 && (await refreshSession())) {
      try {
        await signedIn((await me()).user);
        return;
      } catch {
        // fall through to guest
      }
    }
    useSessionStore.getState().setUser(null);
  }
}

export async function signIn(email: string, password: string): Promise<void> {
  const { user } = await api.post<{ user: SessionUser }>('/auth/login', { email, password });
  await signedIn(user);
}

export async function register(input: {
  name: string;
  email: string;
  password: string;
  phone?: string;
}): Promise<void> {
  const { user } = await api.post<{ user: SessionUser }>('/auth/register', input);
  await signedIn(user);
}

/** Signs out on this device. The wishlist stays saved in the account (and on this device). */
export async function signOut(): Promise<void> {
  await api.post('/auth/logout').catch(() => undefined);
  useSessionStore.getState().setUser(null);
}

// Signed in: every heart toggled on this device is saved to the account too.
useWishlistStore.subscribe((state, prev) => {
  if (syncing || useSessionStore.getState().status !== 'signedIn') return;
  const before = new Set(prev.productIds);
  const after = new Set(state.productIds);
  for (const id of after) {
    if (!before.has(id)) {
      void api.post('/me/wishlist', { productId: id }).catch(() => undefined);
    }
  }
  for (const id of before) {
    if (!after.has(id)) void api.delete(`/me/wishlist/${id}`).catch(() => undefined);
  }
});

/** "/account" → "/account"; anything off-site or odd → the fallback (no open redirects). */
export function safeNext(next: string | null | undefined, fallback = '/account'): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.includes('\\')) {
    return fallback;
  }
  return next;
}

let started = false;

/** Call once the persisted stores have loaded: restores the session a single time. */
export function useSessionBootstrap(hydrated: boolean): void {
  useEffect(() => {
    if (!hydrated || started) return;
    started = true;
    void loadSession();
  }, [hydrated]);
}
