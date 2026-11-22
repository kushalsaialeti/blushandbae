import type { Metadata } from 'next';
import { AuthShell } from '@/components/account/AuthShell';
import { ForgotPasswordForm } from '@/components/account/PasswordResetForms';

export const metadata: Metadata = {
  title: 'forgot password',
  robots: { index: false, follow: false },
};

export default function ForgotPasswordPage() {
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
