import type { Metadata } from 'next';
import { AuthShell } from '@/components/account/AuthShell';
import { SignInOptions } from '@/components/account/SignInOptions';
import { getAuthMethods } from '@/lib/server';

export const metadata: Metadata = { title: 'sign in', robots: { index: false, follow: false } };

export default async function LoginPage(props: PageProps<'/login'>) {
  const [sp, methods] = await Promise.all([props.searchParams, getAuthMethods()]);
  const next = typeof sp.next === 'string' ? sp.next : null;
  const error = typeof sp.error === 'string' ? sp.error : null;
  return (
    <AuthShell
      before="welcome"
      script="back"
      intro={
        next === '/checkout'
          ? 'Sign in to check out. Your bag is saved.'
          : 'Sign in to see your orders and saved pieces.'
      }
    >
      <SignInOptions methods={methods} next={next} error={error} mode="signin" />
    </AuthShell>
  );
}
