import type { Metadata } from 'next';
import { SettingsAdmin } from '@/components/admin/SettingsAdmin';

export const metadata: Metadata = { title: 'sign-in & checkout' };

export default function Page() {
  return <SettingsAdmin />;
}
