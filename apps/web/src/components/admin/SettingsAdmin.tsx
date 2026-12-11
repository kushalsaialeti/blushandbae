'use client';

import {
  AUTH_METHODS,
  AUTH_METHOD_LABELS,
  COD_PINCODE_MODES,
  authSettingsSchema,
  checkoutSettingsSchema,
  formatINR,
  type AdminAuthSettingsResponse,
  type AuthMethod,
  type AuthSettings,
  type CheckoutSettings,
  type StorefrontSettings,
} from '@bb/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input, Textarea } from '@/components/ui/Field';
import { Select } from '@/components/ui/Select';
import { Switch } from '@/components/ui/Switch';
import { api } from '@/lib/api';
import { apiErrors, zodErrors, type FieldErrors } from '@/lib/forms';
import { policyFacts } from '@/lib/policies';
import { AdminPage, ErrorNote, Loading, RupeeInput, useAdminData } from './ui';

function shopperView(s: CheckoutSettings): StorefrontSettings {
  return {
    freeShippingThreshold: s.freeShippingThreshold,
    shippingFee: s.shippingFee,
    prepaidDiscount: s.onlinePaymentsEnabled ? s.prepaidDiscount : 0,
    giftWrapFee: s.giftWrapFee,
    codEnabled: s.codEnabled,
    codFee: s.codFee,
    codMinOrder: s.codMinOrder,
    codMaxOrder: s.codMaxOrder,
    codFirstOrderAllowed: s.codFirstOrderAllowed,
    codBlockAfterRto: s.codBlockAfterRto,
    codPincodesLimited: s.codPincodeMode !== 'all',
    onlinePaymentsEnabled: s.onlinePaymentsEnabled,
    welcomeOffer: null,
  };
}

const MODE_LABEL: Record<(typeof COD_PINCODE_MODES)[number], string> = {
  all: 'every pincode',
  allow: 'only the pincodes listed',
  block: 'every pincode except those listed',
};

function Editor({ initial }: { initial: CheckoutSettings }) {
  const [s, setS] = useState<CheckoutSettings>(initial);
  const [pins, setPins] = useState(initial.codPincodes.join(', '));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<CheckoutSettings>) => {
    setS((x) => ({ ...x, ...patch }));
    setSaved(null);
  };

  const save = () => {
    setMessage(null);
    const body = {
      ...s,
      codPincodes: pins
        .split(/[\s,]+/)
        .map((p) => p.trim())
        .filter(Boolean),
    };
    const parsed = checkoutSettingsSchema.safeParse(body);
    if (!parsed.success) {
      const e = zodErrors(parsed.error);
      setErrors(e);
      setMessage(Object.values(e)[0] ?? 'Please check the highlighted fields.');
      return;
    }
    setErrors({});
    setBusy(true);
    api
      .put<{ settings: CheckoutSettings }>('/admin/settings/checkout', parsed.data)
      .then(({ settings }) => {
        setS(settings);
        setSaved('Saved. Checkout uses the new rules straight away.');
      })
      .catch((err: unknown) => {
        const { fields, message: m } = apiErrors(err);
        setErrors(fields);
        setMessage(m ?? Object.values(fields)[0] ?? null);
      })
      .finally(() => {
        setBusy(false);
      });
  };

  const facts = [...policyFacts('shipping', shopperView(s)), ...policyFacts('cod', shopperView(s))];
  return (
    <div className="grid items-start gap-8 xl:grid-cols-[3fr_2fr]">
      <form
        noValidate
        className="flex flex-col gap-6"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <ErrorNote message={message} />
        <fieldset className="m-0 flex flex-col gap-3 rounded-[18px] border border-line p-5">
          <legend className="px-1 text-[16px] font-medium">payment methods</legend>
          <Switch
            checked={s.onlinePaymentsEnabled}
            onCheckedChange={(v) => {
              set({ onlinePaymentsEnabled: v });
            }}
            label="online payment (Razorpay)"
          />
          <Switch
            checked={s.codEnabled}
            onCheckedChange={(v) => {
              set({ codEnabled: v });
            }}
            label="cash on delivery"
            description="At least one method must stay on."
          />
          <div className="grid gap-3 md:grid-cols-2">
            <RupeeInput
              id="s-prepaid"
              label="pay online and save"
              value={s.prepaidDiscount}
              error={errors.prepaidDiscount}
              onChange={(p) => {
                set({ prepaidDiscount: p ?? 0 });
              }}
            />
            <Input
              id="s-window"
              label="unpaid orders expire after (minutes)"
              inputMode="numeric"
              value={String(s.paymentWindowMinutes)}
              error={errors.paymentWindowMinutes}
              onChange={(e) => {
                set({ paymentWindowMinutes: Number(e.target.value.replace(/\D/g, '')) || 0 });
              }}
            />
          </div>
        </fieldset>

        <fieldset className="m-0 flex flex-col gap-3 rounded-[18px] border border-line p-5">
          <legend className="px-1 text-[16px] font-medium">cash on delivery rules</legend>
          <div className="grid gap-3 md:grid-cols-3">
            <RupeeInput
              id="s-codmin"
              label="COD from"
              value={s.codMinOrder}
              error={errors.codMinOrder}
              onChange={(p) => {
                set({ codMinOrder: p ?? 0 });
              }}
            />
            <RupeeInput
              id="s-codmax"
              label="COD up to"
              value={s.codMaxOrder}
              error={errors.codMaxOrder}
              onChange={(p) => {
                set({ codMaxOrder: p ?? 0 });
              }}
            />
            <RupeeInput
              id="s-codfee"
              label="COD fee"
              value={s.codFee}
              error={errors.codFee}
              onChange={(p) => {
                set({ codFee: p ?? 0 });
              }}
            />
          </div>
          <p className="muted m-0 text-[12px]">
            Limits are checked against the amount to collect (the COD total, fee included).
          </p>
          <Select
            label="COD available for"
            value={s.codPincodeMode}
            onValueChange={(v) => {
              set({ codPincodeMode: v });
            }}
            options={COD_PINCODE_MODES.map((m) => ({ value: m, label: MODE_LABEL[m] }))}
          />
          {s.codPincodeMode !== 'all' ? (
            <Textarea
              id="s-pins"
              label="pincodes (comma or new line; 110* matches every 110… pincode)"
              value={pins}
              error={errors.codPincodes}
              onChange={(e) => {
                setPins(e.target.value);
                setSaved(null);
              }}
            />
          ) : null}
          <Switch
            checked={s.codFirstOrderAllowed}
            onCheckedChange={(v) => {
              set({ codFirstOrderAllowed: v });
            }}
            label="allow COD on a first order"
            description="Off: a shopper with no delivered order must pay online."
          />
          <Switch
            checked={s.codBlockAfterRto}
            onCheckedChange={(v) => {
              set({ codBlockAfterRto: v });
            }}
            label="no COD after a returned (RTO) COD order"
          />
        </fieldset>

        <fieldset className="m-0 flex flex-col gap-3 rounded-[18px] border border-line p-5">
          <legend className="px-1 text-[16px] font-medium">shipping, gift wrap &amp; boxes</legend>
          <div className="grid gap-3 md:grid-cols-3">
            <RupeeInput
              id="s-ship"
              label="shipping fee"
              value={s.shippingFee}
              error={errors.shippingFee}
              onChange={(p) => {
                set({ shippingFee: p ?? 0 });
              }}
            />
            <RupeeInput
              id="s-free"
              label="free shipping from"
              value={s.freeShippingThreshold}
              error={errors.freeShippingThreshold}
              onChange={(p) => {
                set({ freeShippingThreshold: p ?? 0 });
              }}
            />
            <RupeeInput
              id="s-wrap"
              label="gift wrap & note"
              value={s.giftWrapFee}
              error={errors.giftWrapFee}
              onChange={(p) => {
                set({ giftWrapFee: p ?? 0 });
              }}
            />
          </div>
          <div className="flex flex-col gap-2">
            <span className="field-label">box savings (on the items in a built box)</span>
            {s.giftBoxSavingTiers.map((t, i) => (
              <div key={i} className="flex flex-wrap items-end gap-3">
                <Input
                  id={`tier-n-${i}`}
                  label="from (items)"
                  inputMode="numeric"
                  value={String(t.minItems)}
                  onChange={(e) => {
                    const tiers = [...s.giftBoxSavingTiers];
                    tiers[i] = { ...t, minItems: Number(e.target.value.replace(/\D/g, '')) || 0 };
                    set({ giftBoxSavingTiers: tiers });
                  }}
                />
                <Input
                  id={`tier-p-${i}`}
                  label="save (%)"
                  inputMode="numeric"
                  value={String(t.percent)}
                  onChange={(e) => {
                    const tiers = [...s.giftBoxSavingTiers];
                    tiers[i] = { ...t, percent: Number(e.target.value.replace(/\D/g, '')) || 0 };
                    set({ giftBoxSavingTiers: tiers });
                  }}
                />
                <Button
                  type="button"
                  variant="line"
                  size="sm"
                  onClick={() => {
                    set({ giftBoxSavingTiers: s.giftBoxSavingTiers.filter((_, k) => k !== i) });
                  }}
                >
                  remove<span className="sr-only"> saving tier {i + 1}</span>
                </Button>
              </div>
            ))}
            {errors.giftBoxSavingTiers ? (
              <p className="field-error mt-0">{errors.giftBoxSavingTiers}</p>
            ) : null}
            {s.giftBoxSavingTiers.length < 5 ? (
              <Button
                type="button"
                variant="line"
                size="sm"
                className="self-start"
                onClick={() => {
                  set({
                    giftBoxSavingTiers: [...s.giftBoxSavingTiers, { minItems: 8, percent: 15 }],
                  });
                }}
              >
                add a saving tier
              </Button>
            ) : null}
          </div>
        </fieldset>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant="dark" disabled={busy}>
            {busy ? 'saving…' : 'save settings'}
          </Button>
          <span role="status" className="text-[14px] text-sage">
            {saved}
          </span>
        </div>
      </form>

      <aside
        aria-labelledby="preview-title"
        className="rounded-[20px] bg-blush p-5 xl:sticky xl:top-8"
      >
        <h2 id="preview-title" className="m-0 text-[18px] font-normal">
          what shoppers will see
        </h2>
        <ul className="m-0 mt-3 flex list-none flex-col gap-2 p-0 text-[14px]" aria-live="polite">
          {!s.onlinePaymentsEnabled ? <li>♡ Online payment is switched off.</li> : null}
          {facts.map((f) => (
            <li key={f}>♡ {f}</li>
          ))}
          <li>
            ♡ Gift wrap and a handwritten note: {s.giftWrapFee ? formatINR(s.giftWrapFee) : 'free'}.
          </li>
          {s.giftBoxSavingTiers.map((t) => (
            <li key={`${t.minItems}-${t.percent}`}>
              ♡ Built boxes save {t.percent}% on the items from {t.minItems} items.
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}

const METHOD_NOTES: Readonly<Record<AuthMethod, string>> = {
  google: 'One tap with their Google account. Needs the Google keys on the server.',
  phoneOtp: 'A 6-digit code on WhatsApp. Needs the WhatsApp sender on the server.',
  emailPassword: 'Shoppers choose a password; “forgot password” emails a reset link.',
};

/** Which ways customers can sign in (checkout and the wishlist need an account). */
function SignInMethods({ initial }: { initial: AdminAuthSettingsResponse }) {
  const [state, setState] = useState(initial);
  const [draft, setDraft] = useState<AuthSettings>(initial.settings);
  const [message, setMessage] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = () => {
    setMessage(null);
    setSaved(null);
    const parsed = authSettingsSchema.safeParse(draft);
    if (!parsed.success) {
      setMessage(parsed.error.issues[0]?.message ?? 'Keep at least one way to sign in on.');
      return;
    }
    setBusy(true);
    api
      .put<AdminAuthSettingsResponse>('/admin/settings/auth', parsed.data)
      .then((next) => {
        setState(next);
        setDraft(next.settings);
        setSaved('Saved. The sign-in page shows the change straight away.');
      })
      .catch((err: unknown) => {
        setMessage(apiErrors(err).message ?? 'Couldn’t save.');
      })
      .finally(() => {
        setBusy(false);
      });
  };

  const fallback =
    !AUTH_METHODS.some((m) => state.settings[m] && state.configured[m]) && state.live.emailPassword;

  return (
    <form
      noValidate
      className="mb-8 flex max-w-[760px] flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <fieldset className="m-0 flex flex-col gap-4 rounded-[18px] border border-line p-5">
        <legend className="px-1 text-[16px] font-medium">customer sign-in</legend>
        <p className="muted m-0 text-[13px]">
          Checkout and the wishlist need an account. Choose how customers sign in; at least one way
          stays on. Switching a way off doesn’t delete anyone’s account.
        </p>
        <ErrorNote message={message} />
        {AUTH_METHODS.map((m) => (
          <Switch
            key={m}
            checked={draft[m]}
            disabled={!state.configured[m] && !draft[m]}
            onCheckedChange={(v) => {
              setDraft((d) => ({ ...d, [m]: v }));
              setSaved(null);
            }}
            label={AUTH_METHOD_LABELS[m]}
            description={
              state.configured[m]
                ? METHOD_NOTES[m]
                : `${METHOD_NOTES[m]} Not set up yet, so it can’t be switched on.`
            }
          />
        ))}
        {fallback ? (
          <p role="note" className="m-0 rounded-[12px] bg-blush px-3 py-2 text-[13px] text-rose">
            None of the switched-on ways are set up on the server yet, so shoppers are offered email
            and password until they are.
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant="dark" size="sm" disabled={busy}>
            {busy ? 'saving…' : 'save sign-in'}
          </Button>
          <span role="status" className="text-[14px] text-sage">
            {saved}
          </span>
        </div>
      </fieldset>
    </form>
  );
}

/** /admin/settings: customer sign-in, then every rule in section 11 with a live summary. */
export function SettingsAdmin() {
  const { data, error } = useAdminData<{ settings: CheckoutSettings }>('/admin/settings/checkout');
  const auth = useAdminData<AdminAuthSettingsResponse>('/admin/settings/auth');
  return (
    <AdminPage title="sign-in, COD & checkout rules">
      <ErrorNote message={auth.error} />
      {auth.data ? <SignInMethods initial={auth.data} /> : null}
      <ErrorNote message={error} />
      {data ? <Editor initial={data.settings} /> : <Loading />}
    </AdminPage>
  );
}
