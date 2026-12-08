'use client';

import {
  collectionLandingSchema,
  LANDING_SECTION_TYPES,
  MAX_LANDING_SECTIONS,
  sameContent,
  type AdminCollection,
  type CollectionLanding,
} from '@bb/shared';
import { Redo2, Undo2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { api } from '@/lib/api';
import { apiErrors, zodErrors, type FieldErrors } from '@/lib/forms';
import { REFRESH_PATH } from '@/lib/storefront-refresh';
import { record, recordStep, redo, startHistory, undo } from './content/draft-history';
import { DraftProvider, fieldId, getPath } from './content/fields';
import { PageBuilder } from './content/PageBuilder';
import { AdminPage, ErrorNote, Loading, useAdminData } from './ui';

/** /admin/collections/[id]/landing: loads the collection, then edits its landing sections. */
export function CollectionLandingEditor({ id }: { id: string }) {
  const { data, error, reload } = useAdminData<{ collections: AdminCollection[] }>(
    '/admin/collections',
  );
  const collection = data?.collections.find((c) => c.id === id);
  if (error || (data && !collection)) {
    return (
      <AdminPage title="landing page">
        <ErrorNote message={error ?? 'We couldn’t find that collection.'} />
      </AdminPage>
    );
  }
  if (!collection) {
    return (
      <AdminPage title="landing page">
        <Loading />
      </AdminPage>
    );
  }
  return <Editor collection={collection} onSaved={reload} />;
}

function Editor({ collection, onSaved }: { collection: AdminCollection; onSaved: () => void }) {
  const [saved, setSaved] = useState<CollectionLanding>(collection.landing);
  const [history, setHistory] = useState(() => startHistory<unknown>(collection.landing));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const draft = history.present;
  const parsed = useMemo(() => collectionLandingSchema.safeParse(draft), [draft]);
  const dirty = !sameContent(parsed.success ? parsed.data : draft, saved);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
    };
  }, [dirty]);

  const save = async () => {
    setMessage(null);
    setDone(null);
    if (!parsed.success) {
      setErrors(zodErrors(parsed.error));
      setMessage('A few fields need a look (marked below).');
      return;
    }
    setBusy(true);
    try {
      await api.put(`/admin/collections/${collection.id}/landing`, parsed.data);
      // Only this collection's page changes.
      await api
        .post(REFRESH_PATH, { tags: [`collection:${collection.slug}`] })
        .catch(() => undefined);
      setSaved(parsed.data);
      setErrors({});
      setDone('Saved. It’s live on the collection page now.');
      onSaved();
    } catch (err: unknown) {
      const e = apiErrors(err);
      setErrors(e.fields);
      setMessage(e.message ?? 'A few fields need a look (marked below).');
    } finally {
      setBusy(false);
    }
  };

  // After errors are drawn, focus the closest field (the builder opens its section first).
  useEffect(() => {
    const first = Object.keys(errors)[0];
    if (!first) return;
    const raf = requestAnimationFrame(() => {
      const parts = first.split('.');
      for (let n = parts.length; n > 0; n--) {
        const el = document.getElementById(fieldId(parts.slice(0, n).join('.')));
        if (el) {
          el.focus();
          break;
        }
      }
    });
    return () => {
      cancelAnimationFrame(raf);
    };
  }, [errors]);

  return (
    <AdminPage
      title={`${collection.title}: landing page`}
      intro="Sections between the collection’s heading and its products. Saving puts them on the shop straight away."
      actions={
        <Link
          href={`/collections/${collection.slug}`}
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-line btn-sm"
        >
          view on the shop<span className="sr-only"> (opens in a new tab)</span>
        </Link>
      }
    >
      <Link href="/admin/collections" className="w-fit text-[14px] text-rose underline">
        ← all collections
      </Link>
      {!collection.showing ? (
        <p className="m-0 rounded-[14px] bg-blush px-4 py-3 text-[14px]">
          This collection isn’t showing on the shop right now (hidden or outside its dates).
        </p>
      ) : null}
      <form
        noValidate
        className="flex flex-col gap-6 pb-28"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <DraftProvider
          value={draft}
          errors={errors}
          onChange={(next, path) => {
            const field = typeof getPath(next, path) === 'string' ? path : null;
            setHistory((h) => record(h, next, Date.now(), field));
            setDone(null);
          }}
        >
          <PageBuilder
            target={{ kind: 'collection', slug: collection.slug }}
            types={LANDING_SECTION_TYPES}
            maxSections={MAX_LANDING_SECTIONS}
            listLabel="Landing page sections in order"
          />
        </DraftProvider>
        <div className="sticky bottom-[calc(72px+env(safe-area-inset-bottom))] z-10 -mx-1 flex flex-wrap items-center justify-between gap-3 rounded-[18px] border border-line bg-paper px-4 py-3 shadow-[var(--shadow-float)] lg:bottom-0">
          <div aria-live="polite" className="text-[14px]">
            {message ? <span className="text-rose">{message}</span> : null}
            {!message && done ? <span className="text-sage">{done}</span> : null}
            {!message && !done ? (
              <span className="muted">{dirty ? 'You have unsaved changes.' : 'No changes.'}</span>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="ico size-11"
              aria-label="Undo"
              disabled={history.past.length === 0}
              onClick={() => {
                setHistory(undo);
              }}
            >
              <Undo2 aria-hidden size={18} strokeWidth={1.6} />
            </button>
            <button
              type="button"
              className="ico size-11"
              aria-label="Redo"
              disabled={history.future.length === 0}
              onClick={() => {
                setHistory(redo);
              }}
            >
              <Redo2 aria-hidden size={18} strokeWidth={1.6} />
            </button>
            {dirty ? (
              <Button
                variant="line"
                size="sm"
                disabled={busy}
                onClick={() => {
                  setHistory((h) => recordStep(h, saved));
                  setErrors({});
                  setMessage(null);
                }}
              >
                undo all changes
              </Button>
            ) : null}
            <Button type="submit" variant="dark" size="sm" disabled={busy || !dirty}>
              {busy ? 'saving…' : 'save'}
            </Button>
          </div>
        </div>
      </form>
    </AdminPage>
  );
}
