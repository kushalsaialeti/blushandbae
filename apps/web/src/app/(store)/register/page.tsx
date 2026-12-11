import type { Metadata } from 'next';
import { AuthShell } from '@/components/account/AuthShell';
import { SignInOptions } from '@/components/account/SignInOptions';
import { getAuthMethods } from '@/lib/server';

export const metadata: Metadata = {
  title: 'create account',
  robots: { index: false, follow: false },
};

export default async function RegisterPage(props: PageProps<'/register'>) {
  const [sp, methods] = await Promise.all([props.searchParams, getAuthMethods()]);
  const next = typeof sp.next === 'string' ? sp.next : null;
  return (
    <AuthShell
      before="hello,"
      script="bae"
      intro="Save your wishlist, addresses and orders in one place."
    >
      <SignInOptions methods={methods} next={next} error={null} mode="register" />
    </AuthShell>
  );
}
