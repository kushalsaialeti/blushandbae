import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AdminShell } from '@/components/admin/AdminShell';

export const metadata: Metadata = {
  title: { default: 'admin', template: '%s · admin · blush & bae' },
  robots: { index: false, follow: false },
};

/** The admin has its own layout: no store header, footer or bag (section 3). */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AdminShell>{children}</AdminShell>;
}
