'use client';

/**
 * Publishing workflows in the content editor (Phase 7): the checklist and "what changes" before
 * publishing, publishing now or at a chosen time (India time), asking for a review and answering
 * one, waiting scheduled publishes, and the storefront refresh after a publish.
 */
import {
  type AdminContentBlock,
  type ContentChange,
  type ContentKey,
  type ContentPreflight,
  type ContentSchedule,
  type PreflightCheck,
} from '@bb/shared';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input, Textarea } from '@/components/ui/Field';
import { Dialog } from '@/components/ui/Overlay';
import { api } from '@/lib/api';
import { apiErrors } from '@/lib/forms';
import { newRequestId } from '@/lib/request-id';
import { ErrorNote, Loading, StatusPill } from '../ui';
import { fromIndiaInput, indiaTime, toIndiaInput } from './india-time';

interface BlockResult {
  block: AdminContentBlock;
}

const MAX_CHANGES_SHOWN = 40;

const KIND_LABEL: Record<ContentChange['kind'], string> = {
  added: 'added',
  removed: 'removed',
  changed: 'changed',
};

/** Field-by-field differences between two versions of a block. */
export function ChangeList({ changes, empty }: { changes: ContentChange[]; empty: string }) {
  if (changes.length === 0) return <p className="muted m-0 text-[14px]">{empty}</p>;
  const shown = changes.slice(0, MAX_CHANGES_SHOWN);
  return (
    <div className="flex flex-col gap-2">
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {shown.map((c) => (
          <li key={c.path} className="rounded-[12px] border border-line px-3 py-2 text-[14px]">
            <span className="flex flex-wrap items-center gap-2">
              <b className="font-medium">{c.label}</b>
              <StatusPill tone="plain">{KIND_LABEL[c.kind]}</StatusPill>
            </span>
            <span className="mt-1 grid gap-1 text-[13px] [overflow-wrap:anywhere] sm:grid-cols-2">
              <span>
                <span className="text-cocoa-700">before: </span>
                {c.before ?? '—'}
              </span>
              <span>
                <span className="text-cocoa-700">after: </span>
                {c.after ?? '—'}
              </span>
            </span>
          </li>
        ))}
      </ul>
      {changes.length > shown.length ? (
        <p className="muted m-0 text-[13px]">
          …and {changes.length - shown.length} more change
          {changes.length - shown.length === 1 ? '' : 's'}.
        </p>
      ) : null}
    </div>
  );
}

function CheckRow({ check }: { check: PreflightCheck }) {
  const mark = check.ok ? '✓' : check.level === 'error' ? '✕' : '!';
  const tone = check.ok ? 'text-sage' : check.level === 'error' ? 'text-rose' : 'text-ink';
  return (
    <li className="flex gap-3 text-[14px]">
      <span aria-hidden className={`w-4 shrink-0 font-semibold ${tone}`}>
        {mark}
      </span>
      <span className="min-w-0">
        <span className="sr-only">
          {check.ok ? 'Passed: ' : check.level === 'error' ? 'Needs fixing: ' : 'Worth a look: '}
        </span>
        {check.label}
        {check.detail ? (
          <span className="muted block text-[13px] [overflow-wrap:anywhere]">{check.detail}</span>
        ) : null}
      </span>
    </li>
  );
}

/**
 * The publish dialog: the checklist, what changes on the shop, a note for the history, then
 * publish now or at a time. One request id per opening, so a repeated click can't publish twice.
 */
interface PublishProps {
  blockKey: ContentKey;
  onOpenChange: (open: boolean) => void;
  onDone: (block: AdminContentBlock, message: string, tone: 'good' | 'bad') => void;
}

export function PublishDialog({ open, ...props }: PublishProps & { open: boolean }) {
  return (
    <Dialog
      open={open}
      onOpenChange={props.onOpenChange}
      title="publish"
      description="Check what goes on the shop, then publish it now or pick a time."
      width={640}
    >
      {/* The dialog mounts its content per opening: a fresh checklist, request id and time. */}
      <PublishForm {...props} />
    </Dialog>
  );
}

const inMinutes = (m: number) => toIndiaInput(new Date(Date.now() + m * 60_000));

function PublishForm({ blockKey, onOpenChange, onDone }: PublishProps) {
  const [preflight, setPreflight] = useState<ContentPreflight | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [later, setLater] = useState(false);
  const [runAt, setRunAt] = useState(() => inMinutes(60));
  const [earliest] = useState(() => inMinutes(2));
  const [runAtError, setRunAtError] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [requestId] = useState(newRequestId);

  useEffect(() => {
    const ctrl = new AbortController();
    api
      .get<ContentPreflight>(`/admin/content/${blockKey}/preflight`, ctrl.signal)
      .then(setPreflight)
      .catch((err: unknown) => {
        if (!ctrl.signal.aborted) setError(apiErrors(err).message);
      });
    return () => {
      ctrl.abort();
    };
  }, [blockKey]);

  const failing = (preflight?.checks ?? []).filter((c) => c.level === 'error' && !c.ok);
  const waiting = (preflight?.checks ?? []).some((c) => c.id === 'scheduled');
  // Scheduling the same content as the shop is fine while other publishes wait (to switch back).
  const canSchedule = failing.every((c) => c.id === 'changes' && waiting);

  const submit = async () => {
    if (!preflight) return;
    setBusy(true);
    setError(null);
    setRunAtError(undefined);
    try {
      if (later) {
        const iso = fromIndiaInput(runAt);
        if (!iso) {
          setRunAtError('Pick a date and time.');
          return;
        }
        const r = await api.post<BlockResult & { schedule: ContentSchedule }>(
          `/admin/content/${blockKey}/schedule`,
          {
            draftRev: preflight.draftRev,
            runAt: iso,
            summary: note.trim(),
            idempotencyKey: requestId,
          },
        );
        setNote('');
        onDone(
          r.block,
          `Scheduled for ${indiaTime(r.schedule.runAt)}. The shop changes then; until that time it shows the live version.`,
          'good',
        );
        return;
      }
      const r = await api.post<BlockResult & { revision: number }>(
        `/admin/content/${blockKey}/publish`,
        { draftRev: preflight.draftRev, summary: note.trim(), idempotencyKey: requestId },
      );
      setNote('');
      const failed = r.block.refresh?.state === 'failed';
      onDone(
        r.block,
        failed
          ? `Published as #${String(r.revision)}, but the shop’s copy didn’t refresh. It catches up within a minute, or retry below.`
          : `Published as #${String(r.revision)}. It’s live on the shop now.`,
        failed ? 'bad' : 'good',
      );
    } catch (err: unknown) {
      const { fields, message } = apiErrors(err);
      if (fields.runAt) setRunAtError(fields.runAt);
      setError(message ?? (fields.runAt ? null : 'Something went wrong. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <ErrorNote message={error} />
      {!preflight && !error ? <Loading /> : null}
      {preflight ? (
        <>
          <section aria-labelledby="preflight-title" className="flex flex-col gap-2">
            <h3 id="preflight-title" className="eyebrow m-0">
              before it goes live
            </h3>
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {preflight.checks.map((c) => (
                <CheckRow key={c.id} check={c} />
              ))}
            </ul>
          </section>
          <section aria-labelledby="changes-title" className="flex flex-col gap-2">
            <h3 id="changes-title" className="eyebrow m-0">
              what changes on the shop
            </h3>
            <ChangeList changes={preflight.changes} empty="Nothing: the shop shows this already." />
          </section>
          <Input
            id="publish-note"
            label="note for the history (optional)"
            placeholder="e.g. new Diwali hero"
            maxLength={200}
            value={note}
            onChange={(e) => {
              setNote(e.target.value);
            }}
          />
          <fieldset className="m-0 flex flex-col gap-3 border-0 p-0">
            <legend className="mb-2 text-[13px] font-medium">when</legend>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  [false, 'now'],
                  [true, 'at a time I pick'],
                ] as const
              ).map(([value, label]) => (
                <label
                  key={label}
                  className={`chip cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink ${later === value ? 'on' : ''}`}
                >
                  <input
                    type="radio"
                    name="publish-when"
                    className="sr-only"
                    checked={later === value}
                    onChange={() => {
                      setLater(value);
                    }}
                  />
                  {label}
                </label>
              ))}
            </div>
            {later ? (
              <Input
                id="publish-at"
                type="datetime-local"
                label="date and time (India time)"
                hint="The draft as it is now goes live then; later edits don’t change it."
                value={runAt}
                min={earliest}
                error={runAtError}
                onChange={(e) => {
                  setRunAt(e.target.value);
                }}
              />
            ) : null}
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="dark"
              size="sm"
              disabled={busy || (later ? !canSchedule : !preflight.ready)}
              onClick={() => {
                void submit();
              }}
            >
              {busy
                ? later
                  ? 'scheduling…'
                  : 'publishing…'
                : later
                  ? 'schedule publish'
                  : 'publish now'}
            </Button>
            <Button
              variant="line"
              size="sm"
              onClick={() => {
                onOpenChange(false);
              }}
            >
              not yet
            </Button>
          </div>
        </>
      ) : null}
    </div>
  );
}

/** A review request on the draft, or its answer; the buttons that go with it. */
export function ReviewBanner({
  blockKey,
  block,
  canPublish,
  dirty,
  onChanged,
}: {
  blockKey: ContentKey;
  block: AdminContentBlock;
  canPublish: boolean;
  dirty: boolean;
  onChanged: (block: AdminContentBlock, message: string) => void;
}) {
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const review = block.review;
  if (!review) return null;

  const withdraw = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.post<BlockResult>(`/admin/content/${blockKey}/withdraw`, {});
      onChanged(
        r.block,
        review.state === 'in_review' ? 'Review request withdrawn.' : 'Note cleared.',
      );
    } catch (err: unknown) {
      setError(apiErrors(err).message);
    } finally {
      setBusy(false);
    }
  };

  const sendBack = async () => {
    setBusy(true);
    setError(null);
    setNoteError(undefined);
    try {
      const r = await api.post<BlockResult>(`/admin/content/${blockKey}/request-changes`, {
        draftRev: block.draftRev,
        note: note.trim(),
      });
      setAsking(false);
      setNote('');
      onChanged(r.block, 'Sent back with your note. It stays off the shop.');
    } catch (err: unknown) {
      const { fields, message } = apiErrors(err);
      setNoteError(fields.note);
      setError(message);
    } finally {
      setBusy(false);
    }
  };

  const inReview = review.state === 'in_review';
  return (
    <div
      role="status"
      className="flex flex-col gap-3 rounded-[14px] bg-blush px-4 py-3 text-[14px]"
    >
      <span>
        <b className="font-medium">
          {inReview
            ? `${review.by ?? 'Someone'} asked for a review`
            : `${review.by ?? 'Someone'} asked for changes`}
        </b>{' '}
        <span className="text-cocoa-700">({indiaTime(review.at)})</span>
        {review.note ? (
          <span className="mt-1 block [overflow-wrap:anywhere]">“{review.note}”</span>
        ) : null}
        <span className="muted mt-1 block text-[13px]">
          {inReview
            ? canPublish
              ? 'Publishing it is the approval. Or send it back with what to change.'
              : 'Someone who can publish will look at it. Saving more changes keeps the request open.'
            : 'Make the changes, save, then ask for a review again.'}
        </span>
      </span>
      <ErrorNote message={error} />
      <span className="flex flex-wrap gap-2">
        {inReview && canPublish ? (
          <Button
            variant="line"
            size="sm"
            disabled={busy || dirty}
            onClick={() => {
              setAsking(true);
            }}
          >
            request changes
          </Button>
        ) : null}
        <Button
          variant="line"
          size="sm"
          disabled={busy}
          onClick={() => {
            void withdraw();
          }}
        >
          {inReview ? 'withdraw the request' : 'clear this note'}
        </Button>
      </span>
      <Dialog
        open={asking}
        onOpenChange={setAsking}
        title="request changes"
        description="The draft stays off the shop. Say what to change; whoever asked sees your note in the editor."
      >
        <div className="flex flex-col gap-3">
          <Textarea
            id="review-note"
            label="what needs changing"
            maxLength={500}
            rows={4}
            value={note}
            error={noteError}
            onChange={(e) => {
              setNote(e.target.value);
            }}
          />
          <span className="flex flex-wrap gap-2">
            <Button
              variant="dark"
              size="sm"
              disabled={busy}
              onClick={() => {
                void sendBack();
              }}
            >
              {busy ? 'sending…' : 'send back'}
            </Button>
            <Button
              variant="line"
              size="sm"
              onClick={() => {
                setAsking(false);
              }}
            >
              cancel
            </Button>
          </span>
        </div>
      </Dialog>
    </div>
  );
}

/** "Ask for a review" for admins who can save drafts but not publish them. */
export function SubmitForReview({
  blockKey,
  block,
  disabled,
  onChanged,
}: {
  blockKey: ContentKey;
  block: AdminContentBlock;
  disabled: boolean;
  onChanged: (block: AdminContentBlock, message: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.post<BlockResult>(`/admin/content/${blockKey}/submit`, {
        draftRev: block.draftRev,
        note: note.trim(),
      });
      setOpen(false);
      setNote('');
      onChanged(r.block, 'Sent for review. Someone who can publish will put it on the shop.');
    } catch (err: unknown) {
      setError(apiErrors(err).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button
        variant="dark"
        size="sm"
        disabled={disabled}
        onClick={() => {
          setOpen(true);
        }}
      >
        ask for a review
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="ask for a review"
        description="Someone who can publish sees your saved draft and puts it on the shop, or sends it back with a note."
      >
        <div className="flex flex-col gap-3">
          <ErrorNote message={error} />
          <Textarea
            id="submit-note"
            label="note for the reviewer (optional)"
            maxLength={500}
            rows={3}
            value={note}
            onChange={(e) => {
              setNote(e.target.value);
            }}
          />
          <span className="flex flex-wrap gap-2">
            <Button
              variant="dark"
              size="sm"
              disabled={busy}
              onClick={() => {
                void send();
              }}
            >
              {busy ? 'sending…' : 'send for review'}
            </Button>
            <Button
              variant="line"
              size="sm"
              onClick={() => {
                setOpen(false);
              }}
            >
              cancel
            </Button>
          </span>
        </div>
      </Dialog>
    </>
  );
}

/** Waiting scheduled publishes (cancel needs the publish permission) and ones that failed. */
export function SchedulesPanel({
  block,
  canPublish,
  onChanged,
}: {
  block: AdminContentBlock;
  canPublish: boolean;
  onChanged: (block: AdminContentBlock, message: string) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (block.schedules.length === 0) return null;

  const cancel = async (s: ContentSchedule) => {
    setBusy(s.id);
    setError(null);
    try {
      const r = await api.delete<BlockResult>(`/admin/content/schedules/${s.id}`);
      onChanged(r.block, `The publish at ${indiaTime(s.runAt)} is cancelled.`);
    } catch (err: unknown) {
      setError(apiErrors(err).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <section
      aria-labelledby="schedules-title"
      className="flex flex-col gap-2 rounded-[16px] border border-line p-4"
    >
      <h2 id="schedules-title" className="eyebrow m-0">
        scheduled publishes
      </h2>
      <ErrorNote message={error} />
      <ul className="m-0 flex list-none flex-col p-0">
        {block.schedules.map((s) => (
          <li
            key={s.id}
            className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-2 last:border-b-0"
          >
            <span className="min-w-0 text-[14px]">
              <b className="font-medium">{indiaTime(s.runAt)}</b>{' '}
              {s.status === 'failed' ? (
                <StatusPill tone="bad">didn’t publish</StatusPill>
              ) : (
                <StatusPill tone="plain">waiting</StatusPill>
              )}
              <span className="muted block text-[12px] [overflow-wrap:anywhere]">
                {s.createdBy ?? 'someone'}
                {s.summary ? ` · ${s.summary}` : ''}
                {s.status === 'pending' && s.note ? ` · last try: ${s.note}` : ''}
              </span>
              {s.status === 'failed' && s.note ? (
                <span className="block text-[13px] text-rose">{s.note}</span>
              ) : null}
            </span>
            {s.status === 'pending' && canPublish ? (
              <Button
                variant="line"
                size="sm"
                disabled={busy !== null}
                onClick={() => {
                  void cancel(s);
                }}
              >
                {busy === s.id ? 'cancelling…' : 'cancel'}
                <span className="sr-only"> the publish at {indiaTime(s.runAt)}</span>
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Shown when the storefront didn't drop its cached copy after the last publish. */
export function RefreshNotice({
  blockKey,
  block,
  onChanged,
}: {
  blockKey: ContentKey;
  block: AdminContentBlock;
  onChanged: (block: AdminContentBlock, message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (block.refresh?.state !== 'failed') return null;

  const retry = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.post<{ blocks: Record<ContentKey, AdminContentBlock> }>(
        '/admin/content/refresh-storefront',
        {},
      );
      const next = r.blocks[blockKey];
      onChanged(
        next,
        next.refresh?.state === 'failed'
          ? 'The shop still couldn’t be reached. It catches up within a minute anyway.'
          : 'The shop is up to date.',
      );
    } catch (err: unknown) {
      setError(apiErrors(err).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] bg-blush px-4 py-3 text-[14px]"
    >
      <span className="min-w-0">
        Published, but the shop’s copy didn’t refresh
        {block.refresh.error ? ` (${block.refresh.error})` : ''}. The shop catches up within a
        minute on its own.
        <ErrorNote message={error} />
      </span>
      <Button
        variant="dark"
        size="sm"
        disabled={busy}
        onClick={() => {
          void retry();
        }}
      >
        {busy ? 'retrying…' : 'retry'}
      </Button>
    </div>
  );
}
