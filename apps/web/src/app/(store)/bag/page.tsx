import type { Metadata } from 'next';
import { BagPageView } from '@/components/checkout/BagPageView';
import { getStorefrontSettings } from '@/lib/server';

export const metadata: Metadata = { title: 'your bag', robots: { index: false, follow: true } };

export default async function BagPage() {
  return <BagPageView settings={await getStorefrontSettings()} />;
}
