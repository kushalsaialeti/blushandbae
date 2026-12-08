import type { Metadata } from 'next';
import { CollectionLandingEditor } from '@/components/admin/CollectionLandingEditor';

export const metadata: Metadata = { title: 'collection landing page' };

export default async function Page(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  return <CollectionLandingEditor id={id} />;
}
