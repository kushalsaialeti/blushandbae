import type { GiftingConfig } from '@bb/shared';
import type { Metadata } from 'next';
import { BoxBuilder } from '@/components/gifting/BoxBuilder';
import { apiGet } from '@/lib/server';

export const metadata: Metadata = {
  title: 'build a gift box',
  description: 'Pick a box, fill it with her favourites, add a ribbon and a handwritten note.',
  alternates: { canonical: '/gifting/build' },
};

/** Build-your-own box (section 5.4). Boxes, ribbons and tiers come from the admin setup. */
export default async function BuildPage() {
  const config = await apiGet<GiftingConfig>('/gifting/config', { tags: ['gifting'] });
  return <BoxBuilder config={config} />;
}
