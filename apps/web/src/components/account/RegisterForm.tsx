'use client';

import { registerSchema } from '@bb/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { apiErrors, focusFirstError, zodErrors, type FieldErrors } from '@/lib/forms';
import { register, safeNext } from '@/lib/session';

const IDS = {
  name: 'reg-name',
  email: 'reg-email',
  phone: 'reg-phone',
  password: 'reg-password',
};

interface Values {
  name: string;
  email: string;
  phone: string;
  password: string;
}

export function RegisterForm({ next }: { next: string | null }) {
  const router = useRouter();
  const [v, setV] = useState<Values>({ name: '', email: '', phone: '', password: '' });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const field = (k: keyof Values) => ({
    value: v[k],
    error: errors[k],
    onChange: (e: { target: { value: string } }) => {
      setV((s) => ({ ...s, [k]: e.target.value }));
    },
  });

  const submit = async () => {
    setMessage(null);
    const parsed = registerSchema.safeParse({
      name: v.name,
      email: v.email,
      password: v.password,
      ...(v.phone.trim() ? { phone: v.phone } : {}),
    });
    if (!parsed.success) {
      const e = zodErrors(parsed.error);
      setErrors(e);
      focusFirstError(e, IDS);
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      await register(parsed.data);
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
      <Input id={IDS.name} label="your name" autoComplete="name" {...field('name')} />
      <Input id={IDS.email} label="email" type="email" autoComplete="email" {...field('email')} />
      <Input
        id={IDS.phone}
        label="mobile number (optional)"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        {...field('phone')}
      />
      <Input
        id={IDS.password}
        label="password"
        type="password"
        autoComplete="new-password"
        hint="at least 8 characters"
        {...field('password')}
      />
      <Button type="submit" variant="dark" fullWidth disabled={busy}>
        {busy ? 'creating your account…' : 'create account'}
      </Button>
      <p className="muted m-0 text-center text-[14px]">
        Already have one?{' '}
        <Link
          href={`/login${next ? `?next=${encodeURIComponent(next)}` : ''}`}
          className="text-rose underline underline-offset-2"
        >
          sign in
        </Link>
      </p>
    </form>
  );
}
