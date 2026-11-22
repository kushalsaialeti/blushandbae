import type { Metadata } from 'next';
import { CollectionsAdmin } from '@/components/admin/CollectionsAdmin';

export const metadata: Metadata = { title: 'collections' };

export default function Page() {
  return <CollectionsAdmin />;
}
