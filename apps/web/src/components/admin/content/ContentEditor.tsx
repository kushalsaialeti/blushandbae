'use client';

import {
  CONTENT_LABELS,
  CONTENT_SCHEMAS,
  DEFAULT_CONTENT,
  type ContentBlockMeta,
  type ContentKey,
  type ContentVersion,
  type SiteContent,
} from '@bb/shared';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Overlay';
import { api } from '@/lib/api';
import { apiErrors, zodErrors, type FieldErrors } from '@/lib/forms';
import { AdminPage, ErrorNote, Loading, useAdminData } from '../ui';
import { DraftProvider, fieldId } from './fields';

export interface AdminContentResponse {
  content: SiteContent;
  meta: Record<ContentKey, ContentBlockMeta>;
}

/** Where to look at each block on the shop. */
export const CONTENT_PREVIEW: Readonly<Record<ContentKey, string>> = {
  home: '/',
  announcements: '/',
  navigation: '/',
  store: '/contact',
  pages: '/about',
  categories: '/shop',
  gifting: '/gifting',
  seo: '/',
};

export const CONTENT_INTROS: Readonly<Record<ContentKey, string>> = {
  home: 'The hero, every section’s words, which sections show and in what order.',
  announcements: 'The scrolling bar at the very top of every page.',
  navigation: 'The header menu, the shop mega menu, the phone menu, the footer and search ideas.',
  store: 'Contact details, the store address, WhatsApp and the legal details shoppers see.',
  pages: 'Our story, contact page words, the policies and the short lines on product pages.',
  categories: 'The intro line and the styling tip on each category page.',
  gifting: 'The Gifting Studio heading and the gift finder’s questions and answers.',
  seo: 'The title and description search engines and link previews show.',
};

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

function History({
  blockKey,
  onRestored,
}: {
  blockKey: ContentKey;
  onRestored: (value: unknown) => void;
}) {
  const [open, setOpen] = useState(false);
  const [versions, setVersions] = useState<ContentVersion[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = () => {
    setVersions(null);
    setError(null);
    api
      .get<{ versions: ContentVersion[] }>(`/admin/content/${blockKey}/versions`)
      .then((r) => {
        setVersions(r.versions);
      })
      .catch((err: unknown) => {
        setError(apiErrors(err).message);
      });
  };

  const restore = async (id: string) => {
    setBusy(id);
    setError(null);
    try {
      const r = await api.post<{ content: unknown }>(
        `/admin/content/${blockKey}/versions/${id}/restore`,
      );
      onRestored(r.content);
      setOpen(false);
    } catch (err: unknown) {
      setError(apiErrors(err).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <Button
        variant="line"
        size="sm"
        onClick={() => {
          setOpen(true);
          load();
        }}
      >
        history
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="saved versions"
        description="The last 20 saves. Restoring one puts it live straight away."
        width={560}
      >
        <ErrorNote message={error} />
        {versions === null && !error ? <Loading /> : null}
        {versions?.length === 0 ? (
          <p className="muted m-0">Nothing saved yet: the shop shows the launch text.</p>
        ) : null}
        {versions?.length ? (
          <ol className="m-0 flex list-none flex-col p-0">
            {versions.map((v, i) => (
              <li
                key={v.id}
                className="flex items-center justify-between gap-3 border-b border-line py-3"
              >
                <span className="text-[14px]">
                  {when(v.createdAt)}
                  <span className="muted block text-[12px]">
                    {v.actorEmail ?? 'someone'}
                    {i === 0 ? ' · live now' : ''}
                  </span>
                </span>
                {i === 0 ? null : (
                  <Button
                    variant="line"
                    size="sm"
                    disabled={busy !== null}
                    onClick={() => {
                      void restore(v.id);
                    }}
                  >
                    {busy === v.id ? 'restoring…' : 'restore'}
                  </Button>
                )}
              </li>
            ))}
          </ol>
        ) : null}
      </Dialog>
    </>
  );
}

/**
 * Loads one content block, keeps an editable draft, validates it with the shared schema,
 * saves it (live at once) and offers the version history.
 */
export function ContentEditor({
  blockKey,
  children,
}: {
  blockKey: ContentKey;
  children: ReactNode;
}) {
  const { data, error } = useAdminData<AdminContentResponse>('/admin/content');
  if (error) {
    return (
      <AdminPage title={CONTENT_LABELS[blockKey]}>
        <ErrorNote message={error} />
      </AdminPage>
    );
  }
  if (!data) {
    return (
      <AdminPage title={CONTENT_LABELS[blockKey]}>
        <Loading />
      </AdminPage>
    );
  }
  return (
    <Editor blockKey={blockKey} initial={data.content[blockKey]} meta={data.meta[blockKey]}>
      {children}
    </Editor>
  );
}

function Editor({
  blockKey,
  initial,
  meta,
  children,
}: {
  blockKey: ContentKey;
  initial: unknown;
  meta: ContentBlockMeta;
  children: ReactNode;
}) {
  const [saved, setSaved] = useState<unknown>(initial);
  const [draft, setDraft] = useState<unknown>(initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [updated, setUpdated] = useState(meta);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);

  // Leaving with unsaved changes asks first.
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

  const change = (next: unknown) => {
    setDraft(next);
    setDone(null);
  };

  const showErrors = (fields: FieldErrors) => {
    setErrors(fields);
    const first = Object.keys(fields)[0];
    if (first) {
      // The closest field on the page: "tiles.2.plain", else "tiles.2", else "tiles".
      const parts = first.split('.');
      for (let n = parts.length; n > 0; n--) {
        const el = document.getElementById(fieldId(parts.slice(0, n).join('.')));
        if (el) {
          el.focus();
          break;
        }
      }
    }
  };

  const save = async () => {
    setMessage(null);
    setDone(null);
    const parsed = CONTENT_SCHEMAS[blockKey].safeParse(draft);
    if (!parsed.success) {
      showErrors(zodErrors(parsed.error));
      setMessage('A few fields need a look (marked below).');
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      const r = await api.put<{ content: unknown }>(`/admin/content/${blockKey}`, parsed.data);
      setSaved(r.content);
      setDraft(r.content);
      setUpdated({ updatedAt: new Date().toISOString(), updatedBy: 'you' });
      setDone('Saved. It’s live on the shop now.');
    } catch (err: unknown) {
      const { fields, message: m } = apiErrors(err);
      showErrors(fields);
      setMessage(m ?? 'A few fields need a look (marked below).');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AdminPage
      title={CONTENT_LABELS[blockKey]}
      intro={
        <>
          {CONTENT_INTROS[blockKey]}{' '}
          {updated.updatedAt
            ? `Last saved ${when(updated.updatedAt)} by ${updated.updatedBy ?? 'someone'}.`
            : 'Showing the launch text (not edited yet).'}
        </>
      }
      actions={
        <>
          <Link
            href={CONTENT_PREVIEW[blockKey]}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-line btn-sm"
          >
            view on the shop<span className="sr-only"> (opens in a new tab)</span>
          </Link>
          <History
            blockKey={blockKey}
            onRestored={(v) => {
              setSaved(v);
              setDraft(v);
              setErrors({});
              setUpdated({ updatedAt: new Date().toISOString(), updatedBy: 'you' });
              setDone('Restored. That version is live on the shop now.');
            }}
          />
        </>
      }
    >
      <Link href="/admin/content" className="w-fit text-[14px] text-rose underline">
        ← all website content
      </Link>
      <form
        noValidate
        className="flex flex-col gap-6 pb-28"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <DraftProvider value={draft} onChange={change} errors={errors}>
          {children}
        </DraftProvider>

        <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center justify-between gap-3 rounded-[18px] border border-line bg-paper px-4 py-3 shadow-[var(--shadow-float)]">
          <div aria-live="polite" className="text-[14px]">
            {message ? <span className="text-rose">{message}</span> : null}
            {!message && done ? <span className="text-sage">{done}</span> : null}
            {!message && !done ? (
              <span className="muted">{dirty ? 'You have unsaved changes.' : 'No changes.'}</span>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="line"
              size="sm"
              disabled={busy}
              onClick={() => {
                change(DEFAULT_CONTENT[blockKey]);
                setErrors({});
                setMessage(null);
              }}
            >
              use the launch text
            </Button>
            <Button
              variant="line"
              size="sm"
              disabled={!dirty || busy}
              onClick={() => {
                setDraft(saved);
                setErrors({});
                setMessage(null);
              }}
            >
              undo changes
            </Button>
            <Button type="submit" variant="dark" size="sm" disabled={busy || !dirty}>
              {busy ? 'saving…' : 'save'}
            </Button>
          </div>
        </div>
      </form>
    </AdminPage>
  );
}
