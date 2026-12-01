'use client';

import type { AdminProduct } from '@bb/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Overlay';
import { api, ClientApiError } from '@/lib/api';
import { apiErrors } from '@/lib/forms';
import { ErrorNote } from './ui';

export interface RemovableProduct {
  id: string;
  name: string;
  status: string;
}

/**
 * Confirms removing a product. "Delete for good" works only for products nobody has ordered;
 * otherwise the API refuses and the dialog offers to archive instead (order history stays).
 */
export function RemoveProductDialog({
  product,
  onClose,
  onArchived,
  onDeleted,
}: {
  product: RemovableProduct | null;
  onClose: () => void;
  onArchived: (product: AdminProduct) => void;
  onDeleted: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [hasOrders, setHasOrders] = useState(false);

  const close = () => {
    setMessage(null);
    setHasOrders(false);
    onClose();
  };

  const remove = () => {
    if (!product) return;
    setBusy(true);
    setMessage(null);
    api
      .delete<null>(`/admin/products/${product.id}/permanent`)
      .then(() => {
        setHasOrders(false);
        onDeleted();
      })
      .catch((err: unknown) => {
        if (err instanceof ClientApiError && err.code === 'has_orders') setHasOrders(true);
        setMessage(apiErrors(err).message);
      })
      .finally(() => {
        setBusy(false);
      });
  };

  const archive = () => {
    if (!product) return;
    setBusy(true);
    setMessage(null);
    api
      .delete<{ product: AdminProduct }>(`/admin/products/${product.id}`)
      .then(({ product: archived }) => {
        setHasOrders(false);
        onArchived(archived);
      })
      .catch((err: unknown) => {
        setMessage(apiErrors(err).message);
      })
      .finally(() => {
        setBusy(false);
      });
  };

  const archived = product?.status === 'archived';
  return (
    <Dialog
      open={product !== null}
      onOpenChange={(o) => {
        if (!o) close();
      }}
      title="remove product"
      description={
        product
          ? `What should happen to “${product.name}”? Archiving hides it from the shop and keeps its orders. Deleting removes it for good and can’t be undone.`
          : undefined
      }
    >
      <div className="flex flex-col gap-4">
        <ErrorNote message={message} />
        <div className="flex flex-wrap gap-3">
          {!archived ? (
            <Button
              type="button"
              variant={hasOrders ? 'dark' : 'line'}
              disabled={busy}
              onClick={archive}
            >
              archive
            </Button>
          ) : null}
          {!hasOrders ? (
            <Button type="button" variant="dark" disabled={busy} onClick={remove}>
              {busy ? 'working…' : 'delete for good'}
            </Button>
          ) : null}
          <Button type="button" variant="line" disabled={busy} onClick={close}>
            cancel
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
