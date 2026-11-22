import type { Metadata } from 'next';
import { CheckoutView } from '@/components/checkout/CheckoutView';
import { getStorefrontSettings } from '@/lib/server';

export const metadata: Metadata = { title: 'checkout', robots: { index: false, follow: false } };

/** One-page checkout (section 5.5). The live totals come from POST /api/checkout/quote. */
export default async function CheckoutPage() {
  const settings = await getStorefrontSettings();
  return <CheckoutView settings={settings} />;
}
