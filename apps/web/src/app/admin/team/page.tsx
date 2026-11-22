import type { Metadata } from 'next';
import { TeamAdmin } from '@/components/admin/TeamAdmin';

export const metadata: Metadata = { title: 'team' };

export default function Page() {
  return <TeamAdmin />;
}
