'use client';

import { changePasswordSchema, profileSchema, type SessionUser } from '@bb/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { api } from '@/lib/api';
import { apiErrors, focusFirstError, zodErrors, type FieldErrors } from '@/lib/forms';
import { useSessionStore } from '@/lib/session';

/** /account/profile: name and mobile, and change password (section 3). */
export function ProfileForms() {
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
          className="mt-4 grid max-w-[560px] gap-3 md:grid-cols-2"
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
      </section>

      <section aria-labelledby="password-title">
        <h2 id="password-title" className="m-0 text-[22px] font-normal">
          change password
        </h2>
        <form
          noValidate
          className="mt-4 grid max-w-[560px] gap-3 md:grid-cols-2"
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
    </div>
  );
}
