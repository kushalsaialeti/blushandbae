'use client';

import { type ImportResult } from '@bb/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Overlay';
import { toast } from '@/components/ui/Toast';
import { api } from '@/lib/api';
import { apiErrors } from '@/lib/forms';
import { ErrorNote, Table, Td } from '../ui';

const MAX_BYTES = 2 * 1024 * 1024;

/** Saves a blob as a file in the browser. */
function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

const FIELD_LABEL: Record<string, string> = {
  price: 'price ₹',
  mrp: 'MRP ₹',
  stock: 'stock',
  active: 'active',
};

/** Export every option's price and stock as CSV; import an edited copy back (checked first). */
export function CsvTools({ onImported }: { onImported: () => void }) {
  const [exporting, setExporting] = useState(false);
  const [open, setOpen] = useState(false);
  const [csv, setCsv] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const exportCsv = () => {
    setExporting(true);
    api
      .download('/admin/products/export.csv')
      .then((blob) => {
        saveFile(blob, `products-${new Date().toISOString().slice(0, 10)}.csv`);
      })
      .catch((err: unknown) => {
        toast(apiErrors(err).message ?? 'The export didn’t work. Please try again.');
      })
      .finally(() => {
        setExporting(false);
      });
  };

  const check = (text: string, commit: boolean) => {
    setBusy(true);
    setError(null);
    api
      .post<ImportResult>('/admin/products/import', { csv: text, commit })
      .then((r) => {
        setResult(r);
        if (r.applied) {
          toast(
            `Updated ${String(r.changed.length)} ${r.changed.length === 1 ? 'option' : 'options'}.`,
          );
          setOpen(false);
          onImported();
        }
      })
      .catch((err: unknown) => {
        setError(apiErrors(err).message ?? 'The import didn’t work. Please try again.');
      })
      .finally(() => {
        setBusy(false);
      });
  };

  const pick = (file: File | undefined) => {
    setResult(null);
    setError(null);
    setCsv(null);
    if (!file) return;
    setFileName(file.name);
    if (file.size > MAX_BYTES) {
      setError('That file is over 2 MB. Split it into smaller files.');
      return;
    }
    file
      .text()
      .then((text) => {
        setCsv(text);
        check(text, false);
      })
      .catch(() => {
        setError('We couldn’t read that file.');
      });
  };

  const canApply = Boolean(
    csv && result && !result.applied && !result.errors.length && result.changed.length,
  );

  return (
    <>
      <Button variant="line" size="sm" disabled={exporting} onClick={exportCsv}>
        {exporting ? 'exporting…' : 'export CSV'}
      </Button>
      <Button
        variant="line"
        size="sm"
        onClick={() => {
          setOpen(true);
          setResult(null);
          setError(null);
          setCsv(null);
          setFileName('');
        }}
      >
        import CSV
      </Button>
      <Dialog open={open} onOpenChange={setOpen} title="import prices and stock" width={720}>
        <div className="flex flex-col gap-3 text-[14px]">
          <p className="m-0">
            Export the CSV, change the price, MRP, stock or active columns, and bring it back. Rows
            are matched by SKU; nothing is created or deleted, and other columns are ignored. You’ll
            see every change before anything is saved.
          </p>
          <div>
            <label htmlFor="csv-file" className="field-label">
              CSV file (up to 2 MB)
            </label>
            <input
              id="csv-file"
              type="file"
              accept=".csv,text/csv"
              className="block min-h-11 text-[14px]"
              onChange={(e) => {
                pick(e.target.files?.[0]);
              }}
            />
          </div>
          <ErrorNote message={error} />
          <div role="status" aria-live="polite">
            {busy ? <p className="m-0">Checking {fileName}…</p> : null}
            {result && !busy ? (
              <p className="m-0">
                {String(result.rows)} rows: {String(result.changed.length)} to change,{' '}
                {String(result.unchanged)} unchanged
                {result.errors.length ? `, ${String(result.errors.length)} with problems` : ''}.
              </p>
            ) : null}
          </div>
          {result?.errors.length ? (
            <section aria-labelledby="csv-problems" className="flex flex-col gap-1">
              <h3 id="csv-problems" className="m-0 text-[14px] font-medium text-rose">
                Fix these and choose the file again (nothing is saved while any remain):
              </h3>
              <ul className="m-0 list-disc pl-5">
                {result.errors.slice(0, 50).map((e) => (
                  <li key={`${String(e.line)}-${e.message}`}>
                    row {e.line}: {e.message}
                  </li>
                ))}
              </ul>
              {result.errors.length > 50 ? (
                <p className="m-0 text-cocoa-700">…and {result.errors.length - 50} more.</p>
              ) : null}
            </section>
          ) : null}
          {result?.changed.length ? (
            <Table label="Changes in the file" head={['row', 'SKU', 'product', 'changes']}>
              {result.changed.slice(0, 200).map((c) => (
                <tr key={c.sku}>
                  <Td>{c.line}</Td>
                  <Td>{c.sku}</Td>
                  <Td>
                    {c.product}
                    <span className="block text-[12px] text-cocoa-700">{c.option}</span>
                  </Td>
                  <Td>
                    {c.changes.map((ch) => (
                      <span key={ch.field} className="block whitespace-nowrap">
                        {FIELD_LABEL[ch.field] ?? ch.field}: {ch.from} → {ch.to}
                      </span>
                    ))}
                  </Td>
                </tr>
              ))}
            </Table>
          ) : null}
          <Button
            variant="dark"
            disabled={busy || !canApply}
            onClick={() => {
              if (csv) check(csv, true);
            }}
          >
            {result?.changed.length
              ? `apply ${String(result.changed.length)} ${result.changed.length === 1 ? 'change' : 'changes'}`
              : 'apply changes'}
          </Button>
        </div>
      </Dialog>
    </>
  );
}
