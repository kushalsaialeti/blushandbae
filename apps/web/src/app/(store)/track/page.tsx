import type { Metadata } from 'next';
import { TrackForm } from '@/components/checkout/TrackForm';
import { PageHeader } from '@/components/layout/PageHeader';

export const metadata: Metadata = {
  title: 'track order',
  alternates: { canonical: '/track' },
};

export default async function TrackPage(props: PageProps<'/track'>) {
  const sp = await props.searchParams;
  const number = typeof sp.number === 'string' ? sp.number.slice(0, 20) : '';
  return (
    <>
      <PageHeader id="track-title" eyebrow="orders" before="track your" script="order">
        Enter your order number and the mobile number you ordered with.
      </PageHeader>
      <TrackForm initialNumber={number} />
    </>
  );
}
