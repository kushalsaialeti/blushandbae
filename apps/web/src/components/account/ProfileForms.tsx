'use client';

import {
  OTP_LENGTH,
  changePasswordSchema,
  otpCodeSchema,
  profileSchema,
  type SessionUser,
} from '@bb/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { api } from '@/lib/api';
import { apiErrors, focusFirstError, zodErrors, type FieldErrors } from '@/lib/forms';
import { useSessionStore } from '@/lib/session';

/**
 * Proves the saved mobile number with a WhatsApp code, so it can be used to sign in. Shown only
 * while phone sign-in is switched on.
 */
function VerifyPhone({
  user,
  onVerified,
}: {
  user: SessionUser;
  onVerified: (u: SessionUser) => void;
}) {
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const phone = user.phone ?? '';

  const send = () => {
    setError(null);
    setBusy(true);
    api
      .post('/me/phone/otp', { phone })
      .then(() => {
        setSent(true);
        setNote(`We sent a ${OTP_LENGTH}-digit code to WhatsApp on +91 ${phone}.`);
      })
      .catch((err: unknown) => {
        setError(apiErrors(err).message);
      })
      .finally(() => {
        setBusy(false);
      });
  };

  const verify = (value: string) => {
    const parsed = otpCodeSchema.safeParse(value);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the code.');
      return;
    }
    setError(null);
    setBusy(true);
    api
      .post<{ user: SessionUser }>('/me/phone/verify', { phone, code: parsed.data })
      .then((r) => {
        onVerified(r.user);
      })
      .catch((err: unknown) => {
        const { fields, message } = apiErrors(err);
        setError(fields.code ?? message);
        setCode('');
      })
      .finally(() => {
        setBusy(false);
      });
  };

  return (
    <div className="flex max-w-[560px] flex-col gap-3 rounded-[16px] border border-line p-4">
      <p className="m-0 text-[14px]">
        Verify <b className="font-medium">+91 {phone}</b> to sign in with a WhatsApp code.
      </p>
      {note ? (
        <p role="status" className="m-0 text-[13px] text-cocoa-700">
          {note}
        </p>
      ) : null}
      {sent ? (
        <form
          noValidate
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            verify(code);
          }}
        >
          <Input
            id="verify-phone-code"
            label={`${OTP_LENGTH}-digit code`}
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            value={code}
            error={error ?? undefined}
            wrapperClassName="min-w-[180px] flex-1"
            onChange={(e) => {
              const v = e.target.value.replace(/\D/g, '').slice(0, OTP_LENGTH);
              setCode(v);
              if (v.length === OTP_LENGTH) verify(v);
            }}
          />
          <Button type="submit" variant="dark" size="sm" disabled={busy}>
            {busy ? 'checking…' : 'verify'}
          </Button>
        </form>
      ) : (
        <>
          {error ? (
            <p role="alert" className="m-0 text-[13px] text-rose">
              {error}
            </p>
          ) : null}
          <Button
            type="button"
            variant="line"
            size="sm"
            disabled={busy}
            onClick={send}
            className="self-start"
          >
            {busy ? 'sending…' : 'send code on WhatsApp'}
          </Button>
        </>
      )}
    </div>
  );
}

/**
 * /account/profile: name and mobile (and verifying it for phone sign-in), and change password for
 * accounts that have one (section 3).
 */
export function ProfileForms({ phoneSignIn }: { phoneSignIn: boolean }) {
  const user = useSessionStore((s) => s.user);
  const setUser = useSessionStore((s) => s.setUser);
  const [name, setName] = useState(user?.name ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [profileErrors, setProfileErrors] = useState<FieldErrors>({});
  const [profileNote, setProfileNote] = useState<string | null>(null);

  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [pwErrors, setPwErrors] = useState<FieldErrors>({});
  const [pwNote, setPwNote] = useState<string | null>(null);
  const [busy, setBusy] = useState<'profile' | 'password' | null>(null);

  const saveProfile = () => {
    setProfileNote(null);
    const parsed = profileSchema.safeParse({ name, ...(phone.trim() ? { phone } : {}) });
    if (!parsed.success) {
      const e = zodErrors(parsed.error);
      setProfileErrors(e);
      focusFirstError(e, { name: 'profile-name', phone: 'profile-phone' });
      return;
    }
    setProfileErrors({});
    setBusy('profile');
    api
      .patch<{ user: SessionUser }>('/me/profile', parsed.data)
      .then((r) => {
        setUser(r.user);
        setPhone(r.user.phone ?? '');
        setProfileNote('Saved.');
      })
      .catch((err: unknown) => {
        const { fields, message } = apiErrors(err);
        setProfileErrors(fields);
        setProfileNote(message);
      })
      .finally(() => {
        setBusy(null);
      });
  };

  const savePassword = () => {
    setPwNote(null);
    const parsed = changePasswordSchema.safeParse({ currentPassword: current, newPassword: next });
    if (!parsed.success) {
      const e = zodErrors(parsed.error);
      setPwErrors(e);
      focusFirstError(e, { currentPassword: 'pw-current', newPassword: 'pw-new' });
      return;
    }
    setPwErrors({});
    setBusy('password');
    api
      .post('/me/password', parsed.data)
      .then(() => {
        setCurrent('');
        setNext('');
        setPwNote('Password changed. You’ve been signed out on your other devices.');
      })
      .catch((err: unknown) => {
        const { fields, message } = apiErrors(err);
        setPwErrors(fields);
        if (!fields.currentPassword) setPwNote(message);
      })
      .finally(() => {
        setBusy(null);
      });
  };

  return (
    <div className="flex flex-col gap-10">
      <section aria-labelledby="profile-title">
        <h2 id="profile-title" className="m-0 text-[22px] font-normal">
          your details
        </h2>
        <form
          noValidate
          className="mt-4 grid grid-cols-[minmax(0,1fr)] max-w-[560px] gap-3 md:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            saveProfile();
          }}
        >
          <Input
            id="profile-name"
            label="name"
            autoComplete="name"
            value={name}
            error={profileErrors.name}
            onChange={(e) => {
              setName(e.target.value);
            }}
          />
          <Input
            id="profile-phone"
            label="mobile number"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={phone}
            error={profileErrors.phone}
            onChange={(e) => {
              setPhone(e.target.value);
            }}
          />
          <p className="m-0 text-[13px] text-cocoa-700 md:col-span-2">
            email: {user?.email} (contact us to change it)
            {user?.phoneVerified ? ' · mobile number verified' : ''}
          </p>
          <div className="flex items-center gap-3 md:col-span-2">
            <Button type="submit" variant="dark" size="sm" disabled={busy !== null}>
              {busy === 'profile' ? 'saving…' : 'save details'}
            </Button>
            <span role="status" className="text-[14px] text-sage">
              {profileNote}
            </span>
          </div>
        </form>
        {phoneSignIn && user?.phone && !user.phoneVerified ? (
          <div className="mt-4">
            <VerifyPhone user={user} onVerified={setUser} />
          </div>
        ) : null}
      </section>

      {user?.hasPassword === false ? null : (
        <section aria-labelledby="password-title">
          <h2 id="password-title" className="m-0 text-[22px] font-normal">
            change password
          </h2>
          <form
            noValidate
            className="mt-4 grid grid-cols-[minmax(0,1fr)] max-w-[560px] gap-3 md:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              savePassword();
            }}
          >
            <Input
              id="pw-current"
              label="current password"
              type="password"
              autoComplete="current-password"
              value={current}
              error={pwErrors.currentPassword}
              onChange={(e) => {
                setCurrent(e.target.value);
              }}
            />
            <Input
              id="pw-new"
              label="new password"
              type="password"
              autoComplete="new-password"
              hint="at least 8 characters"
              value={next}
              error={pwErrors.newPassword}
              onChange={(e) => {
                setNext(e.target.value);
              }}
            />
            <div className="flex flex-wrap items-center gap-3 md:col-span-2">
              <Button type="submit" variant="dark" size="sm" disabled={busy !== null}>
                {busy === 'password' ? 'saving…' : 'change password'}
              </Button>
              <span role="status" className="text-[14px]">
                {pwNote}
              </span>
            </div>
          </form>
        </section>
      )}
    </div>
  );
}
