import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ProductsAdmin } from '@/components/admin/ProductsAdmin';

export const metadata: Metadata = { title: 'products' };

export default function Page() {
  return (
    <Suspense>
      <ProductsAdmin />
    </Suspense>
  );
}
