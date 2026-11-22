import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AdminLogin } from '@/components/admin/AdminLogin';

export const metadata: Metadata = { title: 'sign in' };

export default function AdminLoginPage() {
  return (
    <Suspense>
      <AdminLogin />
    </Suspense>
  );
}
