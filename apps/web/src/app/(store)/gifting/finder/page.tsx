import type { Metadata } from 'next';
import { GiftFinder } from '@/components/gifting/GiftFinder';

export const metadata: Metadata = {
  title: 'gift finder',
  description: 'Three quick questions and we pick a box she’ll love.',
  alternates: { canonical: '/gifting/finder' },
};

export default function FinderPage() {
  return <GiftFinder />;
}
