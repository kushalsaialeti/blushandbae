'use client';

import { loginSchema } from '@bb/shared';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Wordmark } from '@/components/brand/Wordmark';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { signInAdmin } from '@/lib/admin-session';
import { apiErrors, focusFirstError, zodErrors, type FieldErrors } from '@/lib/forms';

/** /admin/login: email + password, separate cookies from customers. */
export function AdminLogin() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const next = params.get('next');
  const target = next?.startsWith('/admin') && !next.startsWith('//') ? next : '/admin';

  return (
    <div className="flex min-h-screen items-center justify-center bg-blush px-5">
      <section
        aria-labelledby="admin-login-title"
        className="w-full max-w-[420px] rounded-[28px] bg-paper p-7 lg:p-9"
      >
        <Wordmark height={34} alt="blush & bae" />
        <h1 id="admin-login-title" className="mt-4 mb-0 text-[28px] font-light text-cocoa">
          admin sign in
        </h1>
        <form
          noValidate
          className="mt-5 flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            setMessage(null);
            const parsed = loginSchema.safeParse({ email, password });
            if (!parsed.success) {
              const fe = zodErrors(parsed.error);
              setErrors(fe);
              focusFirstError(fe, { email: 'admin-email', password: 'admin-password' });
              return;
            }
            setErrors({});
            setBusy(true);
            signInAdmin(parsed.data.email, parsed.data.password)
              .then(() => {
                router.replace(target);
              })
              .catch((err: unknown) => {
                const { fields, message: m } = apiErrors(err);
                setErrors(fields);
                setMessage(m);
                setBusy(false);
              });
          }}
        >
          {message ? (
            <p role="alert" className="m-0 text-[14px] text-rose">
              {message}
            </p>
          ) : null}
          <Input
            id="admin-email"
            label="email"
            type="email"
            autoComplete="username"
            value={email}
            error={errors.email}
            onChange={(e) => {
              setEmail(e.target.value);
            }}
          />
          <Input
            id="admin-password"
            label="password"
            type="password"
            autoComplete="current-password"
            value={password}
            error={errors.password}
            onChange={(e) => {
              setPassword(e.target.value);
            }}
          />
          <Button type="submit" variant="dark" fullWidth disabled={busy}>
            {busy ? 'signing in…' : 'sign in'}
          </Button>
        </form>
      </section>
    </div>
  );
}
