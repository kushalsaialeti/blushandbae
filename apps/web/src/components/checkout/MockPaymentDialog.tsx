'use client';

import { formatINR, type PaymentInit } from '@bb/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Overlay';
import { api, ClientApiError } from '@/lib/api';
import type { GatewayResult, PaymentHandlers } from '@/lib/checkout';

type MockAnswer =
  | { failed: true; reason: string }
  | { failed: false; gatewayOrderId: string; gatewayPaymentId: string; signature: string };

/**
 * Stand-in for Razorpay Checkout when the API runs the mock provider (local development and
 * e2e; never in production). The API signs the result, so the real verify path runs.
 */
export function MockPaymentDialog({
  payment,
  onClose,
  handlers,
}: {
  payment: PaymentInit | null;
  onClose: () => void;
  handlers: PaymentHandlers;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const answer = async (outcome: 'success' | 'failure') => {
    if (!payment) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api.post<MockAnswer>('/payments/mock/pay', {
        gatewayOrderId: payment.gatewayOrderId,
        outcome,
      });
      onClose();
      if (r.failed) {
        handlers.onFailure(r.reason);
      } else {
        const result: GatewayResult = {
          gatewayOrderId: r.gatewayOrderId,
          gatewayPaymentId: r.gatewayPaymentId,
          signature: r.signature,
        };
        handlers.onSuccess(result);
      }
    } catch (err: unknown) {
      setError(err instanceof ClientApiError ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={payment !== null}
      onOpenChange={(o) => {
        if (!o) {
          onClose();
          handlers.onDismiss();
        }
      }}
      title="test payment"
      description="Payments are in test mode: no money moves. Choose what the payment should do."
      width={440}
    >
      <p className="m-0 text-[15px]">
        amount <b className="price">{payment ? formatINR(payment.amount) : ''}</b>
      </p>
      <div className="mt-5 flex flex-col gap-3">
        <Button
          variant="dark"
          fullWidth
          disabled={busy}
          onClick={() => {
            void answer('success');
          }}
        >
          pay {payment ? formatINR(payment.amount) : ''} (test)
        </Button>
        <Button
          variant="line"
          fullWidth
          disabled={busy}
          onClick={() => {
            void answer('failure');
          }}
        >
          decline payment (test)
        </Button>
      </div>
      {error ? (
        <p role="alert" className="field-error mt-3">
          {error}
        </p>
      ) : null}
    </Dialog>
  );
}
