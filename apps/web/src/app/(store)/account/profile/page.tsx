import type { Metadata } from 'next';
import { ProfileForms } from '@/components/account/ProfileForms';
import { getAuthMethods } from '@/lib/server';

export const metadata: Metadata = { title: 'profile' };

export default async function ProfilePage() {
  const methods = await getAuthMethods();
  return <ProfileForms phoneSignIn={methods.phoneOtp} />;
}
