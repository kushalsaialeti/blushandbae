'use client';

import {
  formatINR,
  newsletterSchema,
  type SectionProps,
  type StorefrontSettings,
} from '@bb/shared';
import { useState, type SyntheticEvent } from 'react';
import { HeartsBand } from '@/components/brand/HeartsBand';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input } from '@/components/ui/Field';
import { ClientApiError, api } from '@/lib/api';

/**
 * "the bae list": WhatsApp number + consent → POST /api/newsletter. The headline offer comes from
 * the live first-order coupon, so the promise matches what checkout honours.
 */
export function Newsletter({
  content,
  offer,
}: {
  content: SectionProps<'newsletter'>;
  offer: StorefrontSettings['welcomeOffer'];
}) {
  const [phone, setPhone] = useState('');
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<{ phone?: string; consent?: string; form?: string }>({});
  const [state, setState] = useState<'idle' | 'sending' | 'done'>('idle');

  const submit = async (e: SyntheticEvent) => {
    e.preventDefault();
    const parsed = newsletterSchema.safeParse({ phone, consent, source: 'home' });
    if (!parsed.success) {
      const next: typeof errors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === 'phone' || key === 'consent') next[key] ??= issue.message;
      }
      setErrors(next);
      return;
    }
    setErrors({});
    setState('sending');
    try {
      await api.post('/newsletter', parsed.data);
      setState('done');
    } catch (err: unknown) {
      setState('idle');
      setErrors({
        form:
          err instanceof ClientApiError ? err.message : 'Something went wrong. Please try again.',
      });
    }
  };

  return (
    <section aria-labelledby="bae-list-title" className="reveal page-x py-10 lg:py-24">
      <HeartsBand
        as="div"
        className="grid grid-cols-[minmax(0,1fr)] items-center gap-4 rounded-[24px] px-[22px] py-[26px] lg:grid-cols-2 lg:gap-12 lg:rounded-[28px] lg:p-[60px]"
      >
        <div>
          {content.eyebrow ? (
            <div className="eyebrow text-[11px] lg:text-[12px]">{content.eyebrow}</div>
          ) : null}
          <h2 id="bae-list-title" className="h2">
            {offer ? (
              <>
                {formatINR(offer.discount)} off your{' '}
                <span className="script text-[42px] lg:text-[64px]">first order</span>
              </>
            ) : (
              <>
                {content.heading.before ? `${content.heading.before} ` : null}
                <span className="script text-[42px] lg:text-[64px]">{content.heading.script}</span>
                {content.heading.after ? ` ${content.heading.after}` : null}
              </>
            )}
          </h2>
          {content.body ? (
            <p className="muted mt-3.5 mb-0 hidden text-[15px] leading-[1.6] lg:block">
              {content.body}
            </p>
          ) : null}
        </div>

        <div aria-live="polite">
          {state === 'done' ? (
            <div className="rise text-center">
              <div className="hand text-[30px] text-rose lg:text-[42px]">{content.success}</div>
              {offer ? (
                <p className="m-0 text-[15px]">
                  use code <b className="tracking-[0.1em]">{offer.code}</b> on your first order
                </p>
              ) : null}
            </div>
          ) : (
            <form
              noValidate
              onSubmit={(e) => {
                void submit(e);
              }}
              className="flex flex-col gap-3"
            >
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
                <Input
                  label="WhatsApp number"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="+91 98765 43210"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                  }}
                  error={errors.phone}
                  wrapperClassName="flex-1"
                />
                <button
                  type="submit"
                  className="btn btn-dark sm:mt-[25px]"
                  disabled={state === 'sending'}
                >
                  {state === 'sending'
                    ? 'joining…'
                    : offer
                      ? `get my ${formatINR(offer.discount)}`
                      : 'join'}
                </button>
              </div>
              <Checkbox
                checked={consent}
                onCheckedChange={setConsent}
                label="I agree to receive offers on WhatsApp. Opt out anytime."
              />
              {errors.consent ? (
                <span className="field-error" role="alert">
                  {errors.consent}
                </span>
              ) : null}
              {errors.form ? (
                <span className="field-error" role="alert">
                  {errors.form}
                </span>
              ) : null}
            </form>
          )}
        </div>
      </HeartsBand>
    </section>
  );
}
