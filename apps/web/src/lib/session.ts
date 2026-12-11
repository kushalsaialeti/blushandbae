'use client';

/**
 * The signed-in customer (cookies only, never tokens in JS: section 12). Checkout and the
 * wishlist need an account (owner request 2026-12-10): a heart tapped while signed out sends the
 * shopper to sign in, and the piece is saved once they're back. Sign-in is by email + password,
 * Google or a phone code, whichever the owner has switched on (GET /api/auth/methods).
 */
import type { OtpRequestResponse, OtpVerifyResponse, SessionUser } from '@bb/shared';
import { useEffect } from 'react';
import { create } from 'zustand';
import { api, ClientApiError, refreshSession } from './api';
import {
  rememberPendingWish,
  takeLegacyWishlist,
  takePendingWish,
  useWishlistStore,
} from './wishlist';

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

/** Loads the account's wishlist (plus a pending heart and any old device list) into the page. */
async function loadWishlist(): Promise<void> {
  const extra = [...takeLegacyWishlist()];
  const pending = takePendingWish();
  if (pending) extra.unshift(pending);
  try {
    const { productIds } = extra.length
      ? await api.post<{ productIds: string[] }>('/me/wishlist/merge', { productIds: extra })
      : await api.get<{ productIds: string[] }>('/me/wishlist');
    useWishlistStore.getState().setIds(productIds);
  } catch (err: unknown) {
    console.error('wishlist load failed', err);
  }
}

async function signedIn(user: SessionUser): Promise<void> {
  useSessionStore.getState().setUser(user);
  await loadWishlist();
}

let loading: Promise<void> | null = null;

/** Restores a saved session on page load (renewing the access cookie if it lapsed). */
export function loadSession(): Promise<void> {
  loading ??= (async () => {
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
      useWishlistStore.getState().setIds([]);
    }
  })();
  return loading;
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

/** Where "continue with Google" goes: the API redirects to Google and back to `next`. */
export function googleSignInHref(next: string | null | undefined): string {
  return `/api/auth/google/start?next=${encodeURIComponent(safeNext(next))}`;
}

/** Sends a sign-in code to the number (WhatsApp). */
export function requestSignInCode(phone: string): Promise<OtpRequestResponse> {
  return api.post<OtpRequestResponse>('/auth/otp/request', { phone });
}

/** Checks the code: signed in, or (a new number) name and email are needed next. */
export async function verifySignInCode(
  phone: string,
  code: string,
): Promise<OtpVerifyResponse['status']> {
  const res = await api.post<OtpVerifyResponse>('/auth/otp/verify', { phone, code });
  if (res.status === 'signed_in') await signedIn(res.user);
  return res.status;
}

/** A verified new number: makes the account. */
export async function completePhoneSignUp(name: string, email: string): Promise<void> {
  const { user } = await api.post<{ user: SessionUser }>('/auth/otp/complete', { name, email });
  await signedIn(user);
}

/** Signs out on this device. The wishlist stays in the account, not on the device. */
export async function signOut(): Promise<void> {
  await api.post('/auth/logout').catch(() => undefined);
  useSessionStore.getState().setUser(null);
  useWishlistStore.getState().setIds([]);
}

/** "/account" → "/account"; anything off-site or odd → the fallback (no open redirects). */
export function safeNext(next: string | null | undefined, fallback = '/account'): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.includes('\\')) {
    return fallback;
  }
  return next;
}

/** The sign-in page, coming back to where the shopper is now. */
export function signInHref(next?: string): string {
  const here =
    next ??
    (typeof window === 'undefined' ? '/' : window.location.pathname + window.location.search);
  return `/login?next=${encodeURIComponent(safeNext(here, '/'))}`;
}

/**
 * The heart. Signed in: saved to (or removed from) the account at once, put back if the API
 * says no. Signed out: remembered, and the shopper goes to sign in.
 */
export async function toggleWishlist(productId: string): Promise<void> {
  if (useSessionStore.getState().status === 'unknown') await loadSession();
  if (useSessionStore.getState().status !== 'signedIn') {
    rememberPendingWish(productId);
    window.location.assign(signInHref());
    return;
  }
  const store = useWishlistStore.getState();
  const before = store.productIds;
  const saved = before.includes(productId);
  store.setIds(saved ? before.filter((id) => id !== productId) : [productId, ...before]);
  try {
    const { productIds } = saved
      ? await api.delete<{ productIds: string[] }>(`/me/wishlist/${productId}`)
      : await api.post<{ productIds: string[] }>('/me/wishlist', { productId });
    useWishlistStore.getState().setIds(productIds);
  } catch (err: unknown) {
    useWishlistStore.getState().setIds(before);
    if (err instanceof ClientApiError && err.status === 401) {
      useSessionStore.getState().setUser(null);
      if (!saved) rememberPendingWish(productId);
      window.location.assign(signInHref());
    }
  }
}

/** Removes pieces from the account's wishlist (moved to the bag, or no longer sold). */
export function unsaveWishlist(productIds: readonly string[]): void {
  const drop = new Set(productIds);
  const store = useWishlistStore.getState();
  store.setIds(store.productIds.filter((id) => !drop.has(id)));
  if (useSessionStore.getState().status !== 'signedIn') return;
  for (const id of drop) void api.delete(`/me/wishlist/${id}`).catch(() => undefined);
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
