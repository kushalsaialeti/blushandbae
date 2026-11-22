import type { Metadata } from 'next';
import { ProfileForms } from '@/components/account/ProfileForms';

export const metadata: Metadata = { title: 'profile' };

export default function ProfilePage() {
  return <ProfileForms />;
}
