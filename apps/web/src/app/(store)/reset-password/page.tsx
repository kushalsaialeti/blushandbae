import type { Metadata } from 'next';
import { AuthShell } from '@/components/account/AuthShell';
import { ResetPasswordForm } from '@/components/account/PasswordResetForms';

export const metadata: Metadata = {
  title: 'choose a new password',
  robots: { index: false, follow: false },
  // The token is in the URL: don't leak it to other sites through the Referer header.
  referrer: 'no-referrer',
};

export default async function ResetPasswordPage(props: PageProps<'/reset-password'>) {
  const sp = await props.searchParams;
  const token = typeof sp.token === 'string' ? sp.token.slice(0, 200) : '';
  return (
    <AuthShell before="choose a new" script="password">
      <ResetPasswordForm token={token} />
    </AuthShell>
  );
}
