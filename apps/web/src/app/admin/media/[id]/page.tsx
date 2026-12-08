import type { Metadata } from 'next';
import { MediaDetails } from '@/components/admin/media/MediaDetails';

export const metadata: Metadata = { title: 'media file' };

export default async function Page(props: PageProps<'/admin/media/[id]'>) {
  const { id } = await props.params;
  const search = await props.searchParams;
  return <MediaDetails id={id} replaced={search.replaced === '1'} />;
}
