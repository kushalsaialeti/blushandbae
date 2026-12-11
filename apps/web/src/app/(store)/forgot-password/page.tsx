import type { Metadata } from 'next';
import Link from 'next/link';
import { AuthShell } from '@/components/account/AuthShell';
import { ForgotPasswordForm } from '@/components/account/PasswordResetForms';
import { buttonClass } from '@/components/ui/Button';
import { getAuthMethods } from '@/lib/server';

export const metadata: Metadata = {
  title: 'forgot password',
  robots: { index: false, follow: false },
};

export default async function ForgotPasswordPage() {
  const methods = await getAuthMethods();
  if (!methods.emailPassword) {
    return (
      <AuthShell
        before="no password"
        script="needed"
        intro="The shop signs you in another way now: no password to remember."
      >
        <Link href="/login" className={buttonClass({ variant: 'dark', fullWidth: true })}>
          go to sign in
        </Link>
      </AuthShell>
    );
  }
  return (
    <AuthShell
      before="forgot your"
      script="password?"
      intro="We’ll email you a link to choose a new one."
    >
      <ForgotPasswordForm />
    </AuthShell>
  );
}
