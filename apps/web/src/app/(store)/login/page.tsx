import type { Metadata } from 'next';
import { AuthShell } from '@/components/account/AuthShell';
import { LoginForm } from '@/components/account/LoginForm';

export const metadata: Metadata = { title: 'sign in', robots: { index: false, follow: false } };

export default async function LoginPage(props: PageProps<'/login'>) {
  const sp = await props.searchParams;
  const next = typeof sp.next === 'string' ? sp.next : null;
  return (
    <AuthShell before="welcome" script="back" intro="Sign in to see your orders and saved pieces.">
      <LoginForm next={next} />
    </AuthShell>
  );
}
