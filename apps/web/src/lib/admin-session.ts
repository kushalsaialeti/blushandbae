'use client';

/**
 * The signed-in admin (separate cookies from customers, section 12). The server re-checks the
 * admin and their permissions on every request; this only drives the sidebar and page guards.
 */
import type { AdminMe, Permission } from '@bb/shared';
import { create } from 'zustand';
import { api, ClientApiError, refreshSession } from './api';

interface AdminSessionState {
  status: 'unknown' | 'guest' | 'signedIn';
  admin: AdminMe | null;
  set: (admin: AdminMe | null) => void;
}

export const useAdminSession = create<AdminSessionState>((set) => ({
  status: 'unknown',
  admin: null,
  set: (admin) => {
    set({ admin, status: admin ? 'signedIn' : 'guest' });
  },
}));

export async function loadAdmin(): Promise<void> {
  const me = () => api.get<{ admin: AdminMe }>('/admin/auth/me');
  // A sign-in that finished while this check was in flight wins over a stale "signed out".
  const settle = (admin: AdminMe | null) => {
    if (admin || useAdminSession.getState().status !== 'signedIn') {
      useAdminSession.getState().set(admin);
    }
  };
  try {
    settle((await me()).admin);
  } catch (err: unknown) {
    if (err instanceof ClientApiError && err.status === 401 && (await refreshSession('admin'))) {
      try {
        settle((await me()).admin);
        return;
      } catch {
        // fall through
      }
    }
    settle(null);
  }
}

export async function signInAdmin(email: string, password: string): Promise<void> {
  const { admin } = await api.post<{ admin: AdminMe }>('/admin/auth/login', { email, password });
  useAdminSession.getState().set(admin);
}

export async function signOutAdmin(): Promise<void> {
  await api.post('/admin/auth/logout').catch(() => undefined);
  useAdminSession.getState().set(null);
}

export function can(admin: AdminMe | null, permission: Permission | 'super'): boolean {
  if (!admin) return false;
  if (permission === 'super') return admin.role === 'super_admin';
  return admin.permissions.includes(permission);
}
