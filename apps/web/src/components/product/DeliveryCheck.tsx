'use client';

import { pincodeSchema, type DeliveryCheckResponse, type Paise } from '@bb/shared';
import { Check, MapPin, RotateCcw, X } from 'lucide-react';
import { useState, type SyntheticEvent } from 'react';
import { ClientApiError, api } from '@/lib/api';
import { useContent } from '@/components/content/ContentProvider';
import { shortDate } from '@/lib/format';

/** Pincode check: delivery window and live COD eligibility (with its reason) from the API. */
export function DeliveryCheck({ value }: { value: Paise }) {
  const { productLines } = useContent();
  const [pin, setPin] = useState('');
  const [result, setResult] = useState<DeliveryCheckResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const check = async (e: SyntheticEvent) => {
    e.preventDefault();
    const parsed = pincodeSchema.safeParse(pin);
    if (!parsed.success) {
      setResult(null);
      setError(parsed.error.issues[0]?.message ?? 'Enter a 6-digit pincode.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const r = await api.get<DeliveryCheckResponse>(
        `/catalog/delivery-check?pincode=${parsed.data}&value=${value}`,
      );
      setResult(r);
    } catch (err: unknown) {
      setResult(null);
      setError(
        err instanceof ClientApiError
          ? err.message
          : 'Could not check right now. Please try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 rounded-[18px] bg-blush p-4 lg:p-5">
      <h2 className="m-0 flex items-center gap-1.5 text-[15px] font-medium">
        <MapPin aria-hidden size={16} strokeWidth={1.6} /> check delivery
      </h2>
      <form
        noValidate
        className="flex gap-2"
        onSubmit={(e) => {
          void check(e);
        }}
      >
        <label htmlFor="pdp-pincode" className="sr-only">
          Pincode
        </label>
        <input
          id="pdp-pincode"
          enterKeyHint="go"
          className="input h-[46px] flex-1"
          inputMode="numeric"
          autoComplete="postal-code"
          maxLength={6}
          placeholder="enter pincode"
          value={pin}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'pdp-pincode-error' : undefined}
          onChange={(e) => {
            setPin(e.target.value.replace(/\D/g, '').slice(0, 6));
            setResult(null);
            setError(null);
          }}
        />
        <button type="submit" className="btn btn-dark btn-sm" disabled={busy}>
          {busy ? 'checking…' : 'check'}
        </button>
      </form>
      <div aria-live="polite">
        {error ? (
          <span id="pdp-pincode-error" className="field-error mt-0">
            {error}
          </span>
        ) : null}
        {result ? (
          <ul className="rise m-0 flex list-none flex-col gap-2 p-0 text-[14px]">
            <li>
              delivery by{' '}
              <b className="font-semibold">
                {shortDate(result.etaDates.from)} – {shortDate(result.etaDates.to)}
              </b>{' '}
              to {result.pincode}
            </li>
            <li className={result.cod.available ? 'text-sage' : 'text-rose'}>
              {result.cod.available ? (
                <Check aria-hidden size={15} strokeWidth={2} className="mr-1 inline align-[-2px]" />
              ) : (
                <X aria-hidden size={15} strokeWidth={2} className="mr-1 inline align-[-2px]" />
              )}
              {result.cod.message}
            </li>
            {productLines.damagedReplacement ? (
              <li>
                <RotateCcw
                  aria-hidden
                  size={14}
                  strokeWidth={1.6}
                  className="mr-1 inline align-[-2px]"
                />
                {productLines.damagedReplacement}
              </li>
            ) : null}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
