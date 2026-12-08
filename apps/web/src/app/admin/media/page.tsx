import type { Metadata } from 'next';
import { MediaLibrary } from '@/components/admin/media/MediaLibrary';

export const metadata: Metadata = { title: 'media library' };

export default function Page() {
  return <MediaLibrary />;
}
