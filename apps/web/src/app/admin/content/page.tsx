import type { Metadata } from 'next';
import { ContentOverview } from '@/components/admin/content/ContentOverview';

export const metadata: Metadata = { title: 'website content' };

export default function Page() {
  return <ContentOverview />;
}
