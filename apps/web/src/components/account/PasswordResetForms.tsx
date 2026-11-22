'use client';

import { forgotPasswordSchema, resetPasswordSchema } from '@bb/shared';
import Link from 'next/link';
import { useState } from 'react';
import { Button, buttonClass } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { api } from '@/lib/api';
import { apiErrors, zodErrors, type FieldErrors } from '@/lib/forms';

/** Step 1: ask for the link. The answer is the same whether or not the email has an account. */
export function ForgotPasswordForm() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (sentTo) {
    return (
      <div role="status" className="flex flex-col gap-4">
        <p className="m-0 text-[15px] leading-[1.6]">
          If there’s an account for <b className="font-medium">{sentTo}</b>, we’ve emailed a link to
          choose a new password. It works once, for 30 minutes.
        </p>
        <Link href="/login" className={buttonClass({ variant: 'line', className: 'self-start' })}>
          back to sign in
        </Link>
      </div>
    );
  }
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const parsed = forgotPasswordSchema.safeParse({ email });
        if (!parsed.success) {
          setError(zodErrors(parsed.error).email);
          document.getElementById('forgot-email')?.focus();
          return;
        }
        setBusy(true);
        api
          .post('/auth/forgot', parsed.data)
          .then(() => {
            setSentTo(parsed.data.email);
          })
          .catch((err: unknown) => {
            setError(apiErrors(err).message ?? undefined);
          })
          .finally(() => {
            setBusy(false);
          });
      }}
    >
      <Input
        id="forgot-email"
        label="email"
        type="email"
        autoComplete="email"
        value={email}
        error={error}
        onChange={(e) => {
          setEmail(e.target.value);
          setError(undefined);
        }}
      />
      <Button type="submit" variant="dark" fullWidth disabled={busy}>
        {busy ? 'sending…' : 'email me a link'}
      </Button>
    </form>
  );
}

/** Step 2: the link from the email (single use, 30 minutes). */
export function ResetPasswordForm({ token }: { token: string }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  if (done) {
    return (
      <div role="status" className="flex flex-col gap-4">
        <p className="m-0 text-[15px]">Your password is changed. Sign in with the new one.</p>
        <Link href="/login" className={buttonClass({ variant: 'dark', className: 'self-start' })}>
          sign in
        </Link>
      </div>
    );
  }
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        setMessage(null);
        const parsed = resetPasswordSchema.safeParse({ token, password });
        const next: FieldErrors = parsed.success ? {} : zodErrors(parsed.error);
        if (confirm !== password) next.confirm = 'The two passwords don’t match.';
        if (next.token) setMessage('This link isn’t complete.');
        if (!parsed.success || next.confirm) {
          setErrors(next);
          document.getElementById(next.password ? 'reset-password' : 'reset-confirm')?.focus();
          return;
        }
        setErrors({});
        setBusy(true);
        api
          .post('/auth/reset', parsed.data)
          .then(() => {
            setDone(true);
          })
          .catch((err: unknown) => {
            setMessage(apiErrors(err).message);
          })
          .finally(() => {
            setBusy(false);
          });
      }}
    >
      {message ? (
        <p role="alert" className="m-0 text-[14px] text-rose">
          {message}{' '}
          <Link href="/forgot-password" className="underline">
            ask for a new link
          </Link>
        </p>
      ) : null}
      <Input
        id="reset-password"
        label="new password"
        type="password"
        autoComplete="new-password"
        hint="at least 8 characters"
        value={password}
        error={errors.password}
        onChange={(e) => {
          setPassword(e.target.value);
        }}
      />
      <Input
        id="reset-confirm"
        label="type it again"
        type="password"
        autoComplete="new-password"
        value={confirm}
        error={errors.confirm}
        onChange={(e) => {
          setConfirm(e.target.value);
        }}
      />
      <Button type="submit" variant="dark" fullWidth disabled={busy}>
        {busy ? 'saving…' : 'save new password'}
      </Button>
    </form>
  );
}
