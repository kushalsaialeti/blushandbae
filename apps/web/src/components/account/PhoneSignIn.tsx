'use client';

import { OTP_LENGTH, emailSchema, otpCodeSchema, phoneSchema, phoneSignupSchema } from '@bb/shared';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { ClientApiError } from '@/lib/api';
import { apiErrors, zodErrors, type FieldErrors } from '@/lib/forms';
import { completePhoneSignUp, requestSignInCode, safeNext, verifySignInCode } from '@/lib/session';

type Step = 'phone' | 'code' | 'details';

const IDS = {
  phone: 'phone-signin-number',
  code: 'phone-signin-code',
  name: 'phone-signin-name',
  email: 'phone-signin-email',
};

/** Digits only, at most the code's length (pasting "Your code is 482 913" just works). */
function digitsOf(text: string): string {
  return text.replace(/\D/g, '').slice(0, OTP_LENGTH);
}

/**
 * Web OTP API: on Android Chrome, an SMS ending "@<our domain> #123456" fills the code by itself.
 * WhatsApp messages can't reach a web page, so for those the field takes the copied code (the
 * template's copy-code button, then one tap on "paste code" or a long-press paste).
 */
function listenForSmsCode(signal: AbortSignal, onCode: (code: string) => void): void {
  if (typeof window === 'undefined' || !('OTPCredential' in window)) return;
  const creds = navigator.credentials as unknown as {
    get: (options: object) => Promise<unknown>;
  };
  creds
    .get({ otp: { transport: ['sms'] }, signal })
    .then((got) => {
      if (
        typeof got === 'object' &&
        got !== null &&
        'code' in got &&
        typeof got.code === 'string'
      ) {
        onCode(digitsOf(got.code));
      }
    })
    .catch(() => undefined);
}

/**
 * Sign in (or up) with a mobile number: the code arrives on WhatsApp; a new number then adds a
 * name and email (order updates go to the email).
 */
export function PhoneSignIn({ next }: { next: string | null }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>('phone');
  const [phone, setPhone] = useState('');
  const [verifiedPhone, setVerifiedPhone] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const codeRef = useRef<HTMLInputElement>(null);
  const submitting = useRef(false);

  // Count down to "send a new code".
  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => {
      setResendIn((n) => n - 1);
    }, 1000);
    return () => {
      clearTimeout(t);
    };
  }, [resendIn]);

  const fail = (err: unknown) => {
    const { fields, message: m } = apiErrors(err);
    setErrors(fields);
    setMessage(m);
    if (err instanceof ClientApiError && err.code === 'otp_cooldown') {
      const retry = (err.details as { retryIn?: number } | undefined)?.retryIn;
      if (typeof retry === 'number') setResendIn(retry);
    }
  };

  const sendCode = async () => {
    setMessage(null);
    setNotice(null);
    const parsed = phoneSchema.safeParse(phone);
    if (!parsed.success) {
      setErrors({ phone: parsed.error.issues[0]?.message });
      document.getElementById(IDS.phone)?.focus();
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      const res = await requestSignInCode(parsed.data);
      setVerifiedPhone(parsed.data);
      setResendIn(res.resendIn);
      setCode('');
      setStep('code');
      setNotice(`We sent a ${OTP_LENGTH}-digit code to WhatsApp on +91 ${parsed.data}.`);
    } catch (err: unknown) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  const checkCode = async (value: string) => {
    if (submitting.current) return;
    setMessage(null);
    const parsed = otpCodeSchema.safeParse(value);
    if (!parsed.success) {
      setErrors({ code: parsed.error.issues[0]?.message });
      codeRef.current?.focus();
      return;
    }
    setErrors({});
    setBusy(true);
    submitting.current = true;
    try {
      const status = await verifySignInCode(verifiedPhone, parsed.data);
      if (status === 'signed_in') {
        router.replace(safeNext(next));
        return;
      }
      setNotice('Number verified. Just your name and email and you’re in.');
      setStep('details');
    } catch (err: unknown) {
      fail(err);
      setCode('');
      codeRef.current?.focus();
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  const onCodeInput = (raw: string) => {
    const value = digitsOf(raw);
    setCode(value);
    if (value.length === OTP_LENGTH) void checkCode(value);
  };

  // Focus the code field, and let an SMS fill it where the browser can.
  useEffect(() => {
    if (step !== 'code') return;
    codeRef.current?.focus();
    const controller = new AbortController();
    listenForSmsCode(controller.signal, (c) => {
      setCode(c);
      if (c.length === OTP_LENGTH) void checkCode(c);
    });
    return () => {
      controller.abort();
    };
    // checkCode reads the latest state through refs and setters; run once per step.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  const finish = async () => {
    setMessage(null);
    const parsed = phoneSignupSchema.safeParse({ name, email });
    if (!parsed.success) {
      const e = zodErrors(parsed.error);
      setErrors(e);
      document.getElementById(e.name ? IDS.name : IDS.email)?.focus();
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      await completePhoneSignUp(parsed.data.name, parsed.data.email);
      router.replace(safeNext(next));
    } catch (err: unknown) {
      fail(err);
      if (err instanceof ClientApiError && err.code === 'phone_unverified') {
        setStep('phone');
      }
      setBusy(false);
    }
  };

  // Shown only after a code was sent (client-side state), so server and client HTML agree.
  const canPaste = typeof navigator !== 'undefined' && 'clipboard' in navigator;

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      aria-label="sign in with your mobile number"
      onSubmit={(e) => {
        e.preventDefault();
        if (step === 'phone') void sendCode();
        else if (step === 'code') void checkCode(code);
        else void finish();
      }}
    >
      {message ? (
        <p role="alert" className="m-0 text-[14px] text-rose">
          {message}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="m-0 text-[14px] text-cocoa-700">
          {notice}
        </p>
      ) : null}

      {step === 'phone' ? (
        <>
          <Input
            id={IDS.phone}
            label="mobile number"
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            value={phone}
            error={errors.phone}
            hint="We’ll send a one-time code on WhatsApp."
            onChange={(e) => {
              setPhone(e.target.value);
            }}
          />
          <Button type="submit" variant="dark" fullWidth disabled={busy}>
            {busy ? 'sending…' : 'send code on WhatsApp'}
          </Button>
        </>
      ) : null}

      {step === 'code' ? (
        <>
          <Input
            ref={codeRef}
            id={IDS.code}
            label={`${OTP_LENGTH}-digit code`}
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={OTP_LENGTH + 4}
            value={code}
            error={errors.code}
            onChange={(e) => {
              onCodeInput(e.target.value);
            }}
            onPaste={(e) => {
              e.preventDefault();
              onCodeInput(e.clipboardData.getData('text'));
            }}
          />
          <div className="flex flex-wrap gap-2">
            {canPaste ? (
              <Button
                type="button"
                variant="line"
                size="sm"
                onClick={() => {
                  navigator.clipboard
                    .readText()
                    .then(onCodeInput)
                    .catch(() => {
                      codeRef.current?.focus();
                    });
                }}
              >
                paste code
              </Button>
            ) : null}
            <Button
              type="button"
              variant="line"
              size="sm"
              disabled={busy || resendIn > 0}
              onClick={() => {
                void sendCode();
              }}
            >
              {resendIn > 0 ? `new code in ${resendIn}s` : 'send a new code'}
            </Button>
            <Button
              type="button"
              variant="line"
              size="sm"
              onClick={() => {
                setStep('phone');
                setNotice(null);
                setMessage(null);
                setErrors({});
              }}
            >
              change number
            </Button>
          </div>
          <Button type="submit" variant="dark" fullWidth disabled={busy}>
            {busy ? 'checking…' : 'continue'}
          </Button>
        </>
      ) : null}

      {step === 'details' ? (
        <>
          <Input
            id={IDS.name}
            label="your name"
            autoComplete="name"
            value={name}
            error={errors.name}
            onChange={(e) => {
              setName(e.target.value);
            }}
          />
          <Input
            id={IDS.email}
            label="email"
            type="email"
            autoComplete="email"
            value={email}
            error={errors.email}
            hint="For your order confirmations."
            onChange={(e) => {
              setEmail(e.target.value);
            }}
            onBlur={() => {
              if (email && !emailSchema.safeParse(email).success) {
                setErrors((x) => ({ ...x, email: 'Enter a valid email address.' }));
              }
            }}
          />
          <Button type="submit" variant="dark" fullWidth disabled={busy}>
            {busy ? 'creating your account…' : 'create my account'}
          </Button>
        </>
      ) : null}
    </form>
  );
}
