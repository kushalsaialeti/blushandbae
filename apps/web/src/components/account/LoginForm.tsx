'use client';

import { loginSchema } from '@bb/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { apiErrors, focusFirstError, zodErrors, type FieldErrors } from '@/lib/forms';
import { safeNext, signIn } from '@/lib/session';

const IDS = { email: 'login-email', password: 'login-password' };

/** Email + password; then back to `next` (same-site paths only). */
export function LoginForm({ next }: { next: string | null }) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const nextQuery = next ? `?next=${encodeURIComponent(next)}` : '';

  const submit = async () => {
    setMessage(null);
    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      const e = zodErrors(parsed.error);
      setErrors(e);
      focusFirstError(e, IDS);
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      await signIn(parsed.data.email, parsed.data.password);
      router.replace(safeNext(next));
    } catch (err: unknown) {
      const { fields, message: m } = apiErrors(err);
      setErrors(fields);
      setMessage(m);
      setBusy(false);
    }
  };

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      {message ? (
        <p role="alert" className="m-0 text-[14px] text-rose">
          {message}
        </p>
      ) : null}
      <Input
        id={IDS.email}
        label="email"
        type="email"
        autoComplete="email"
        value={email}
        error={errors.email}
        onChange={(e) => {
          setEmail(e.target.value);
        }}
      />
      <Input
        id={IDS.password}
        label="password"
        type="password"
        autoComplete="current-password"
        value={password}
        error={errors.password}
        onChange={(e) => {
          setPassword(e.target.value);
        }}
      />
      <Link
        href="/forgot-password"
        className="flex min-h-6 items-center self-start text-[13px] underline underline-offset-2"
      >
        forgot your password?
      </Link>
      <Button type="submit" variant="dark" fullWidth disabled={busy}>
        {busy ? 'signing in…' : 'sign in'}
      </Button>
      <p className="muted m-0 text-center text-[14px]">
        New here?{' '}
        <Link href={`/register${nextQuery}`} className="text-rose underline underline-offset-2">
          create an account
        </Link>
      </p>
    </form>
  );
}
