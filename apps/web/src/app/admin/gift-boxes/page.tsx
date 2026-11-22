import type { Metadata } from 'next';
import { GiftSetupAdmin } from '@/components/admin/GiftSetupAdmin';

export const metadata: Metadata = { title: 'gift box setup' };

export default function Page() {
  return <GiftSetupAdmin />;
}
