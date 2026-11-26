import type { Metadata } from 'next';
import { GiftFinder } from '@/components/gifting/GiftFinder';
import { getContent } from '@/lib/server';

export const metadata: Metadata = {
  title: 'gift finder',
  description: 'Three quick questions and we pick a box she’ll love.',
  alternates: { canonical: '/gifting/finder' },
};

export default async function FinderPage() {
  const { gifting } = await getContent();
  return <GiftFinder copy={gifting.finder} />;
}
