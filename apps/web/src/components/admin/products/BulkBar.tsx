'use client';

import {
  BULK_ACTION_LABELS,
  BULK_ACTION_VALUE,
  BULK_ACTIONS,
  bulkActionSchema,
  type AdminCategory,
  type AdminCollection,
  type BulkAction,
  type BulkResult,
} from '@bb/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { Dialog } from '@/components/ui/Overlay';
import { Select } from '@/components/ui/Select';
import { toast } from '@/components/ui/Toast';
import { api } from '@/lib/api';
import { apiErrors } from '@/lib/forms';
import { ErrorNote, Table, Td, useAdminData } from '../ui';

const NONE = 'none';

/** "3 will change, 1 already is, 1 can't" */
export function bulkSummary(r: BulkResult): string {
  const n = (k: 'change' | 'same' | 'refused') => r.outcomes.filter((o) => o.result === k).length;
  const parts = [`${String(n('change'))} will change`];
  if (n('same')) parts.push(`${String(n('same'))} already ${n('same') === 1 ? 'is' : 'are'}`);
  if (n('refused')) parts.push(`${String(n('refused'))} can’t`);
  return `${parts.join(', ')}.`;
}

const RESULT_LABEL = { change: 'will change', same: 'no change needed', refused: 'can’t' };

/** One change to every selected product: pick it, preview what happens, then apply. */
export function BulkBar({
  ids,
  onClear,
  onDone,
}: {
  ids: string[];
  onClear: () => void;
  onDone: () => void;
}) {
  const [action, setAction] = useState<BulkAction | typeof NONE>(NONE);
  const [value, setValue] = useState('');
  const [preview, setPreview] = useState<BulkResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const need = action === NONE ? undefined : BULK_ACTION_VALUE[action];
  const cats = useAdminData<{ categories: AdminCategory[] }>(
    need === 'category' ? '/admin/categories' : null,
  );
  const cols = useAdminData<{ collections: AdminCollection[] }>(
    need === 'collection' ? '/admin/collections' : null,
  );

  const send = (dryRun: boolean) => {
    if (action === NONE) return;
    const parsed = bulkActionSchema.safeParse({
      ids,
      action,
      ...(need ? { value: value.trim() } : {}),
      dryRun,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the action.');
      return;
    }
    setBusy(true);
    setError(null);
    api
      .post<BulkResult>('/admin/products/bulk', parsed.data)
      .then((r) => {
        if (dryRun) {
          setPreview(r);
          return;
        }
        const changed = r.outcomes.filter((o) => o.result === 'change').length;
        toast(
          r.applied
            ? `Changed ${String(changed)} ${changed === 1 ? 'product' : 'products'}.`
            : 'Nothing needed changing.',
        );
        setPreview(null);
        setAction(NONE);
        setValue('');
        onDone();
      })
      .catch((err: unknown) => {
        setError(apiErrors(err).message ?? 'That didn’t work. Please try again.');
      })
      .finally(() => {
        setBusy(false);
      });
  };

  const changes = preview?.outcomes.filter((o) => o.result === 'change').length ?? 0;

  return (
    <section
      aria-label="Change selected products"
      className="sticky bottom-[84px] z-10 flex flex-wrap items-end gap-3 rounded-[18px] border border-line bg-paper p-3 shadow-lift lg:bottom-4"
    >
      <p className="m-0 self-center text-[14px] font-medium" aria-live="polite">
        {ids.length} selected
      </p>
      <Select
        label="action"
        value={action}
        triggerClassName="min-w-[220px]"
        options={[
          { value: NONE, label: 'pick an action' },
          ...BULK_ACTIONS.map((a) => ({ value: a, label: BULK_ACTION_LABELS[a] })),
        ]}
        onValueChange={(v) => {
          setAction(v);
          setValue('');
          setError(null);
        }}
      />
      {need === 'tag' ? (
        <Input
          id="bulk-tag"
          label="tag"
          value={value}
          maxLength={40}
          onChange={(e) => {
            setValue(e.target.value);
          }}
        />
      ) : null}
      {need === 'category' ? (
        <Select
          label="category"
          value={value || NONE}
          options={[
            { value: NONE, label: 'pick a category' },
            ...(cats.data?.categories ?? []).map((c) => ({ value: c.id, label: c.name })),
          ]}
          onValueChange={(v) => {
            setValue(v === NONE ? '' : v);
          }}
        />
      ) : null}
      {need === 'collection' ? (
        <Select
          label="collection"
          value={value || NONE}
          options={[
            { value: NONE, label: 'pick a collection' },
            ...(cols.data?.collections ?? [])
              .filter((c) => c.kind === 'manual')
              .map((c) => ({ value: c.id, label: c.title })),
          ]}
          onValueChange={(v) => {
            setValue(v === NONE ? '' : v);
          }}
        />
      ) : null}
      <Button
        variant="dark"
        size="sm"
        disabled={busy || action === NONE}
        onClick={() => {
          send(true);
        }}
      >
        preview
      </Button>
      <Button variant="line" size="sm" onClick={onClear}>
        clear selection
      </Button>
      {error && !preview ? (
        <p role="alert" className="field-error m-0 w-full">
          {error}
        </p>
      ) : null}
      <Dialog
        open={preview !== null}
        onOpenChange={(o) => {
          if (!o) setPreview(null);
        }}
        title={action === NONE ? 'preview' : BULK_ACTION_LABELS[action]}
        width={640}
      >
        {preview ? (
          <div className="flex flex-col gap-3">
            <p className="m-0 text-[14px]">{bulkSummary(preview)}</p>
            <ErrorNote message={error} />
            <Table label="What will happen" head={['product', 'result']}>
              {preview.outcomes.map((o) => (
                <tr key={o.id}>
                  <Td>{o.name}</Td>
                  <Td>
                    <span className={o.result === 'refused' ? 'text-rose' : undefined}>
                      {RESULT_LABEL[o.result]}
                    </span>
                    {o.reason ? (
                      <span className="block text-[12px] text-cocoa-700">{o.reason}</span>
                    ) : null}
                  </Td>
                </tr>
              ))}
            </Table>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="dark"
                disabled={busy || changes === 0}
                onClick={() => {
                  send(false);
                }}
              >
                {busy
                  ? 'applying…'
                  : `apply to ${String(changes)} ${changes === 1 ? 'product' : 'products'}`}
              </Button>
              <Button
                variant="line"
                onClick={() => {
                  setPreview(null);
                }}
              >
                cancel
              </Button>
            </div>
          </div>
        ) : null}
      </Dialog>
    </section>
  );
}
