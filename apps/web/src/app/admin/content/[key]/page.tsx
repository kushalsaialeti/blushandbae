import { CONTENT_LABELS, isContentKey } from '@bb/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ContentBlockPage } from '@/components/admin/content/ContentBlockPage';

export async function generateMetadata(
  props: PageProps<'/admin/content/[key]'>,
): Promise<Metadata> {
  const { key } = await props.params;
  return isContentKey(key) ? { title: CONTENT_LABELS[key] } : {};
}

export default async function Page(props: PageProps<'/admin/content/[key]'>) {
  const { key } = await props.params;
  if (!isContentKey(key)) notFound();
  return <ContentBlockPage blockKey={key} />;
}
