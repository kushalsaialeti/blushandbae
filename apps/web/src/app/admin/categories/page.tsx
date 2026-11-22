import type { Metadata } from 'next';
import { CategoriesAdmin } from '@/components/admin/CategoriesAdmin';

export const metadata: Metadata = { title: 'categories' };

export default function Page() {
  return <CategoriesAdmin />;
}
