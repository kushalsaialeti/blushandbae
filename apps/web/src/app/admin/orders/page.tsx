import type { Metadata } from 'next';
import { Suspense } from 'react';
import { OrdersAdmin } from '@/components/admin/OrdersAdmin';

export const metadata: Metadata = { title: 'orders' };

export default function Page() {
  return (
    <Suspense>
      <OrdersAdmin />
    </Suspense>
  );
}
