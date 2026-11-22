import type { Metadata } from 'next';
import { AuthShell } from '@/components/account/AuthShell';
import { RegisterForm } from '@/components/account/RegisterForm';

export const metadata: Metadata = {
  title: 'create account',
  robots: { index: false, follow: false },
};

export default async function RegisterPage(props: PageProps<'/register'>) {
  const sp = await props.searchParams;
  const next = typeof sp.next === 'string' ? sp.next : null;
  return (
    <AuthShell
      before="hello,"
      script="bae"
      intro="Save your wishlist, addresses and orders in one place."
    >
      <RegisterForm next={next} />
    </AuthShell>
  );
}
