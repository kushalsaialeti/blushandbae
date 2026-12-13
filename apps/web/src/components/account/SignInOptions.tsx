import { GOOGLE_SIGN_IN_ERRORS, type AuthSettings } from '@bb/shared';
import Link from 'next/link';
import { Fragment, type ReactNode } from 'react';
import { buttonClass } from '@/components/ui/Button';
import { googleSignInHref } from '@/lib/session';
import { LoginForm } from './LoginForm';
import { PhoneSignIn } from './PhoneSignIn';
import { RegisterForm } from './RegisterForm';

function Divider() {
  return (
    <div className="flex items-center gap-3 text-[13px] text-cocoa-700" aria-hidden>
      <span className="h-px flex-1 bg-line" />
      or
      <span className="h-px flex-1 bg-line" />
    </div>
  );
}

/**
 * Every way in the owner has switched on (admin → settings): Google, a mobile number with a
 * WhatsApp code, and email + password. `mode` picks sign-in or create-account wording for the
 * email form; Google and the phone code make an account on first use either way.
 */
export function SignInOptions({
  methods,
  next,
  error,
  mode,
}: {
  methods: AuthSettings;
  next: string | null;
  error: string | null;
  mode: 'signin' | 'register';
}) {
  const nextQuery = next ? `?next=${encodeURIComponent(next)}` : '';
  const blocks: { key: string; node: ReactNode }[] = [];
  if (methods.google) {
    blocks.push({
      key: 'google',
      node: (
        // A plain link: the API sends the browser to Google and back (no script involved).
        <a
          href={googleSignInHref(next)}
          className={buttonClass({ variant: 'line', fullWidth: true })}
        >
          continue with Google
        </a>
      ),
    });
  }
  if (methods.phoneOtp) blocks.push({ key: 'phone', node: <PhoneSignIn next={next} /> });
  if (methods.emailPassword) {
    blocks.push({
      key: 'email',
      node: mode === 'signin' ? <LoginForm next={next} /> : <RegisterForm next={next} />,
    });
  }
  const message = error ? (GOOGLE_SIGN_IN_ERRORS[error] ?? null) : null;

  return (
    <div className="flex flex-col gap-5">
      {message ? (
        <p role="alert" className="m-0 rounded-[16px] bg-blush px-4 py-3 text-[14px] text-rose">
          {message}
        </p>
      ) : null}
      {blocks.map((b, i) => (
        <Fragment key={b.key}>
          {i > 0 ? <Divider /> : null}
          {b.node}
        </Fragment>
      ))}
      {methods.emailPassword ? (
        <p className="muted m-0 text-center text-[14px]">
          {mode === 'signin' ? 'New here? ' : 'Already have an account? '}
          <Link
            href={`${mode === 'signin' ? '/register' : '/login'}${nextQuery}`}
            className="tap-44 text-rose underline underline-offset-2"
          >
            {mode === 'signin' ? 'create an account' : 'sign in'}
          </Link>
        </p>
      ) : (
        <p className="muted m-0 text-center text-[13px]">
          New here? Your account is made the first time you sign in.
        </p>
      )}
    </div>
  );
}
