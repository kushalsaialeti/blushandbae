/**
 * Website content (the content studio). Every block is a `cms_documents` row: a draft the admin
 * edits and, once published, an immutable `cms_revisions` row the shop shows. Saving a draft never
 * changes the shop. Publishing copies the draft into a new numbered revision in one transaction.
 *
 * Concurrency: every draft write names the `draft_rev` it started from; if someone else saved in
 * between, the write is refused (409 stale_draft) instead of silently overwriting their work.
 * Publishing takes an idempotency key, so a repeated request returns the first result.
 *
 * Publishing workflows (Phase 7):
 * - Review: someone without the publish permission asks for a review; a publisher publishes (the
 *   approval) or sends it back with a note. Publishing or discarding closes the request.
 * - Schedules: "publish this draft at that time" copies the draft into `cms_schedules`. Public
 *   reads already serve a due schedule (read-time window), and the sweeper makes it a real
 *   revision (claimed FOR UPDATE SKIP LOCKED, so it runs once). A schedule that is older than the
 *   live revision is skipped: a later publish wins.
 * - Storefront refresh: after a publish the API asks the storefront to drop its cached content
 *   and records how that went on the block, so a failure shows in the admin and can be retried.
 *
 * Public reads are cached for 10 s and only ever see published revisions (or due schedules). A
 * block nobody has published, or one whose stored shape no longer fits its schema, comes back as
 * the default.
 */
import {
  CONTENT_KEYS,
  CONTENT_SCHEMAS,
  CONTENT_SCHEMA_VERSION,
  DEFAULT_CONTENT,
  readContentBlock,
  SCHEDULE_MAX_ATTEMPTS,
  SCHEDULE_MAX_LEAD_MS,
  SCHEDULE_MAX_PENDING,
  SCHEDULE_MIN_LEAD_MS,
  sameContent,
  type AdminContentBlock,
  type AdminContentBlocks,
  type ContentKey,
  type ContentRevisionSummary,
  type ContentSchedule,
  type SiteContent,
} from '@bb/shared';
import { and, asc, count, desc, eq, inArray, lt, lte, max, or } from 'drizzle-orm';
import type { Db } from '../db/client';
import { cmsDocuments, cmsRevisions, cmsSchedules } from '../db/schema';
import { conflict, HttpError, notFound, parse } from '../lib/http';
import type { StorefrontRefresher } from './storefront-refresh';

export const CONTENT_CACHE_MS = 10_000;
/** A failed storefront refresh is retried by the sweeper this many times. */
export const REFRESH_MAX_ATTEMPTS = 5;

export interface ContentActor {
  id: string;
  email: string;
}

export interface PublishInput {
  draftRev: number;
  summary: string;
  idempotencyKey: string;
}

export interface ScheduleInput extends PublishInput {
  runAt: string;
}

export interface PublishResult<K extends ContentKey> {
  block: AdminContentBlock<K>;
  revision: number;
  /** The same request was already handled; nothing new was published. */
  replayed: boolean;
  /** The content the shop showed before (for the audit log). */
  before: SiteContent[K];
}

/** What one sweep did (for logs, the cron endpoint and the audit log). */
export interface SweepResult {
  published: { key: ContentKey; revision: number; scheduleId: string; by: string | null }[];
  skipped: { key: ContentKey; scheduleId: string; note: string }[];
  failed: { key: ContentKey; scheduleId: string; note: string; final: boolean }[];
}

export interface ContentService {
  /** What the shop shows: published revisions (or a due schedule), defaults elsewhere. */
  getAll: () => Promise<SiteContent>;
  /** Every block's draft beside its live content (admin). */
  getAdmin: () => Promise<AdminContentBlocks>;
  getBlock: <K extends ContentKey>(key: K) => Promise<AdminContentBlock<K>>;
  /** Validates and saves the draft. The shop doesn't change. */
  saveDraft: <K extends ContentKey>(
    key: K,
    data: unknown,
    draftRev: number,
    actor: ContentActor,
  ) => Promise<AdminContentBlock<K>>;
  /** Puts the draft live as a new revision, then refreshes the storefront. */
  publish: <K extends ContentKey>(
    key: K,
    input: PublishInput,
    actor: ContentActor,
  ) => Promise<PublishResult<K>>;
  /** Throws the draft away: it becomes the live content again. */
  discard: <K extends ContentKey>(
    key: K,
    draftRev: number,
    actor: ContentActor,
  ) => Promise<AdminContentBlock<K>>;
  revisions: (key: ContentKey) => Promise<ContentRevisionSummary[]>;
  revision: <K extends ContentKey>(
    key: K,
    number: number,
  ) => Promise<{ summary: ContentRevisionSummary; data: SiteContent[K] } | null>;
  /** Copies an earlier revision into the draft (not live until published). Null if missing. */
  restore: <K extends ContentKey>(
    key: K,
    number: number,
    draftRev: number,
    actor: ContentActor,
  ) => Promise<AdminContentBlock<K> | null>;
  /** Asks a publisher to look at the saved draft. */
  submit: <K extends ContentKey>(
    key: K,
    draftRev: number,
    note: string,
    actor: ContentActor,
  ) => Promise<AdminContentBlock<K>>;
  /** A publisher sends the draft back with a note. */
  requestChanges: <K extends ContentKey>(
    key: K,
    draftRev: number,
    note: string,
    actor: ContentActor,
  ) => Promise<AdminContentBlock<K>>;
  /** Takes a review request (or its answer) away. */
  withdraw: <K extends ContentKey>(key: K) => Promise<AdminContentBlock<K>>;
  /** Copies the draft into a publish at `runAt`. */
  schedule: <K extends ContentKey>(
    key: K,
    input: ScheduleInput,
    actor: ContentActor,
  ) => Promise<{ block: AdminContentBlock<K>; schedule: ContentSchedule; replayed: boolean }>;
  /** Cancels a waiting publish; returns its block's key. */
  cancelSchedule: (id: string, actor: ContentActor) => Promise<ContentKey>;
  /** Runs every due schedule, then retries storefront refreshes that failed. */
  runDue: () => Promise<SweepResult>;
  /** Asks the storefront to refresh again for every block whose refresh is pending or failed. */
  retryRefresh: () => Promise<void>;
  clearCache: () => void;
}

const staleDraft = () =>
  conflict(
    'Someone else saved this since you opened it. Reload to see their version, then make your change again.',
    'stale_draft',
  );

const noChanges = () =>
  conflict('There’s nothing new to publish: the shop already shows this.', 'no_changes');

const unfitDraft = () =>
  new HttpError(
    400,
    'validation',
    'This draft no longer fits the form. Open it, fix the marked fields and save.',
  );

type DocumentRow = typeof cmsDocuments.$inferSelect;
type RevisionRow = typeof cmsRevisions.$inferSelect;
type ScheduleRow = typeof cmsSchedules.$inferSelect;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

function summaryOf(r: RevisionRow, liveId: string | null): ContentRevisionSummary {
  return {
    number: r.number,
    createdAt: r.createdAt.toISOString(),
    actorEmail: r.actorEmail,
    summary: r.summary,
    source: r.source,
    live: r.id === liveId,
  };
}

function scheduleOf(s: ScheduleRow, revisionNumber: number | null): ContentSchedule {
  return {
    id: s.id,
    runAt: s.runAt.toISOString(),
    status: s.status,
    summary: s.summary,
    createdBy: s.createdByEmail,
    createdAt: s.createdAt.toISOString(),
    attempts: s.attempts,
    note: s.lastError,
    revision: revisionNumber,
    finishedAt: s.finishedAt?.toISOString() ?? null,
  };
}

/** Waiting publishes, and failures nobody has published over since. */
function visibleSchedules(rows: ScheduleRow[], live: RevisionRow | null): ContentSchedule[] {
  return rows
    .filter(
      (s) =>
        s.status === 'pending' ||
        (s.status === 'failed' && (!live || (s.finishedAt ?? s.runAt) > live.createdAt)),
    )
    .sort((a, b) => a.runAt.getTime() - b.runAt.getTime())
    .map((s) => scheduleOf(s, null));
}

function blockOf<K extends ContentKey>(
  key: K,
  doc: DocumentRow | null,
  live: RevisionRow | null,
  schedules: ScheduleRow[],
): AdminContentBlock<K> {
  const liveValue = live ? readContentBlock(key, live.data) : DEFAULT_CONTENT[key];
  const draft = doc ? readContentBlock(key, doc.draft) : liveValue;
  return {
    draft,
    live: liveValue,
    draftRev: doc?.draftRev ?? 0,
    hasUnpublishedChanges: !sameContent(draft, liveValue),
    draftSaved: doc ? { at: doc.draftUpdatedAt.toISOString(), by: doc.draftUpdatedByEmail } : null,
    published: live
      ? { at: live.createdAt.toISOString(), by: live.actorEmail, revision: live.number }
      : null,
    review:
      doc?.reviewState && doc.reviewAt
        ? {
            state: doc.reviewState,
            at: doc.reviewAt.toISOString(),
            by: doc.reviewByEmail,
            note: doc.reviewNote,
          }
        : null,
    schedules: visibleSchedules(schedules, live),
    refresh:
      doc?.refreshState && doc.refreshAt
        ? { state: doc.refreshState, at: doc.refreshAt.toISOString(), error: doc.refreshError }
        : null,
  };
}

const errorText = (err: unknown) =>
  (err instanceof Error ? err.message : 'unknown error').slice(0, 300);

export interface ContentServiceOptions {
  now?: () => Date;
  refresher?: StorefrontRefresher;
}

export function createContentService(db: Db, options: ContentServiceOptions = {}): ContentService {
  const now = options.now ?? (() => new Date());
  const refresher = options.refresher;
  let cached: { value: SiteContent; at: number } | null = null;

  /** Documents with their live revision (one query). */
  const documents = (keys: readonly ContentKey[], tx: Db | Tx = db) =>
    tx
      .select({ doc: cmsDocuments, live: cmsRevisions })
      .from(cmsDocuments)
      .leftJoin(cmsRevisions, eq(cmsRevisions.id, cmsDocuments.publishedRevisionId))
      .where(inArray(cmsDocuments.key, [...keys]));

  /** Pending and failed schedules of these documents. */
  const openSchedules = (docIds: string[], tx: Db | Tx = db) =>
    docIds.length === 0
      ? Promise.resolve([])
      : tx
          .select()
          .from(cmsSchedules)
          .where(
            and(
              inArray(cmsSchedules.documentId, docIds),
              inArray(cmsSchedules.status, ['pending', 'failed']),
            ),
          );

  async function loadBlocks(keys: readonly ContentKey[], tx: Db | Tx = db) {
    const rows = await documents(keys, tx);
    const schedules = await openSchedules(
      rows.map((r) => r.doc.id),
      tx,
    );
    const byKey = new Map(rows.map((r) => [r.doc.key, r]));
    return (key: ContentKey) => {
      const r = byKey.get(key);
      return blockOf(
        key,
        r?.doc ?? null,
        r?.live ?? null,
        schedules.filter((s) => s.documentId === r?.doc.id),
      );
    };
  }

  async function loadBlock<K extends ContentKey>(
    key: K,
    tx: Db | Tx = db,
  ): Promise<AdminContentBlock<K>> {
    return (await loadBlocks([key], tx))(key) as AdminContentBlock<K>;
  }

  /** The document row, locked for this transaction (null if the block was never saved). */
  async function lockDocument(tx: Tx, key: ContentKey): Promise<DocumentRow | null> {
    const [doc] = await tx
      .select()
      .from(cmsDocuments)
      .where(eq(cmsDocuments.key, key))
      .for('update')
      .limit(1);
    return doc ?? null;
  }

  /** The locked document, checked against the caller's draftRev. */
  async function lockCurrent(tx: Tx, key: ContentKey, draftRev: number): Promise<DocumentRow> {
    const doc = await lockDocument(tx, key);
    if (doc?.draftRev !== draftRev) throw staleDraft();
    return doc;
  }

  const liveOf = async (tx: Tx, doc: DocumentRow): Promise<RevisionRow | null> => {
    if (!doc.publishedRevisionId) return null;
    const [rev] = await tx
      .select()
      .from(cmsRevisions)
      .where(eq(cmsRevisions.id, doc.publishedRevisionId))
      .limit(1);
    return rev ?? null;
  };

  /** Writes `value` as the draft, checking the caller started from the current revision. */
  async function writeDraft(
    tx: Tx,
    key: ContentKey,
    value: unknown,
    draftRev: number,
    actor: ContentActor,
    extra: Partial<typeof cmsDocuments.$inferInsert> = {},
  ): Promise<void> {
    const doc = await lockDocument(tx, key);
    if (!doc) {
      if (draftRev !== 0) throw staleDraft();
      const inserted = await tx
        .insert(cmsDocuments)
        .values({
          key,
          schemaVersion: CONTENT_SCHEMA_VERSION,
          draft: value,
          draftRev: 1,
          draftUpdatedAt: now(),
          draftUpdatedBy: actor.id,
          draftUpdatedByEmail: actor.email,
        })
        .onConflictDoNothing({ target: cmsDocuments.key })
        .returning({ id: cmsDocuments.id });
      // Two first saves at once: the second one lost the race.
      if (inserted.length === 0) throw staleDraft();
      return;
    }
    if (doc.draftRev !== draftRev) throw staleDraft();
    await tx
      .update(cmsDocuments)
      .set({
        draft: value,
        draftRev: doc.draftRev + 1,
        schemaVersion: CONTENT_SCHEMA_VERSION,
        draftUpdatedAt: now(),
        draftUpdatedBy: actor.id,
        draftUpdatedByEmail: actor.email,
        ...extra,
      })
      .where(eq(cmsDocuments.id, doc.id));
  }

  const noReview = {
    reviewState: null,
    reviewNote: '',
    reviewAt: null,
    reviewBy: null,
    reviewByEmail: null,
  } as const;

  /**
   * Inserts `data` as the document's next revision and puts it live. The caller holds the
   * document lock. The storefront refresh is marked pending (it runs after commit).
   */
  async function putLive(
    tx: Tx,
    doc: DocumentRow,
    data: unknown,
    meta: {
      summary: string;
      source: 'publish' | 'schedule';
      actorId: string | null;
      actorEmail: string | null;
      idempotencyKey: string;
    },
  ): Promise<{ id: string; number: number }> {
    const [{ n } = { n: null }] = await tx
      .select({ n: max(cmsRevisions.number) })
      .from(cmsRevisions)
      .where(eq(cmsRevisions.documentId, doc.id));
    const number = (n ?? 0) + 1;
    const [rev] = await tx
      .insert(cmsRevisions)
      .values({
        documentId: doc.id,
        number,
        schemaVersion: CONTENT_SCHEMA_VERSION,
        data,
        summary: meta.summary,
        source: meta.source,
        actorId: meta.actorId,
        actorEmail: meta.actorEmail,
        idempotencyKey: meta.idempotencyKey,
        createdAt: now(),
      })
      .returning({ id: cmsRevisions.id });
    if (!rev) throw new Error('revision insert returned nothing');
    // The draft that went live closes its review request.
    const draftWentLive = sameContent(
      data,
      CONTENT_SCHEMAS[doc.key as ContentKey].safeParse(doc.draft).data,
    );
    await tx
      .update(cmsDocuments)
      .set({
        publishedRevisionId: rev.id,
        refreshState: 'pending',
        refreshError: null,
        refreshAt: now(),
        refreshAttempts: 0,
        ...(draftWentLive ? noReview : {}),
      })
      .where(eq(cmsDocuments.id, doc.id));
    return { id: rev.id, number };
  }

  /**
   * Asks the storefront to refresh for every block waiting on it (failed ones too when asked),
   * and records the outcome. One request covers them all: website content is one cache entry.
   */
  async function refreshStorefront(includeFailed: boolean): Promise<void> {
    const states = includeFailed ? (['pending', 'failed'] as const) : (['pending'] as const);
    const waiting = await db
      .select({ id: cmsDocuments.id })
      .from(cmsDocuments)
      .where(
        includeFailed
          ? or(
              eq(cmsDocuments.refreshState, 'pending'),
              and(
                eq(cmsDocuments.refreshState, 'failed'),
                lt(cmsDocuments.refreshAttempts, REFRESH_MAX_ATTEMPTS),
              ),
            )
          : inArray(cmsDocuments.refreshState, [...states]),
      );
    if (waiting.length === 0) return;
    const ids = waiting.map((w) => w.id);
    const outcome = refresher
      ? await refresher.refreshContent()
      : ({ ok: false, error: 'The shop refresh isn’t set up.' } as const);
    const rows = await db
      .select({ id: cmsDocuments.id, attempts: cmsDocuments.refreshAttempts })
      .from(cmsDocuments)
      .where(inArray(cmsDocuments.id, ids));
    for (const row of rows) {
      await db
        .update(cmsDocuments)
        .set({
          refreshState: outcome.ok ? 'done' : 'failed',
          refreshError: outcome.ok ? null : outcome.error,
          refreshAt: now(),
          refreshAttempts: row.attempts + 1,
        })
        .where(eq(cmsDocuments.id, row.id));
    }
  }

  async function revisionOf<K extends ContentKey>(
    key: K,
    number: number,
  ): Promise<{ summary: ContentRevisionSummary; data: SiteContent[K] } | null> {
    const [row] = await db
      .select({ rev: cmsRevisions, liveId: cmsDocuments.publishedRevisionId })
      .from(cmsRevisions)
      .innerJoin(cmsDocuments, eq(cmsDocuments.id, cmsRevisions.documentId))
      .where(and(eq(cmsDocuments.key, key), eq(cmsRevisions.number, number)))
      .limit(1);
    if (!row) return null;
    return { summary: summaryOf(row.rev, row.liveId), data: readContentBlock(key, row.rev.data) };
  }

  /** The block's draft, checked against today's schema (an old draft can't go live as it was). */
  function checkedDraft(doc: DocumentRow): unknown {
    const checked = CONTENT_SCHEMAS[doc.key as ContentKey].safeParse(doc.draft);
    if (!checked.success) throw unfitDraft();
    return checked.data;
  }

  /** Runs the soonest due schedule, if any. Returns false when there is nothing left to do. */
  async function runOne(result: SweepResult): Promise<boolean> {
    let claimed: { id: string; key: ContentKey } | null = null;
    try {
      return await db.transaction(async (tx) => {
        const [row] = await tx
          .select({ schedule: cmsSchedules, key: cmsDocuments.key })
          .from(cmsSchedules)
          .innerJoin(cmsDocuments, eq(cmsDocuments.id, cmsSchedules.documentId))
          .where(and(eq(cmsSchedules.status, 'pending'), lte(cmsSchedules.runAt, now())))
          .orderBy(asc(cmsSchedules.runAt), asc(cmsSchedules.createdAt))
          .limit(1)
          .for('update', { of: cmsSchedules, skipLocked: true });
        if (!row) return false;
        const key = row.key as ContentKey;
        const s = row.schedule;
        claimed = { id: s.id, key };
        const finish = (fields: Partial<typeof cmsSchedules.$inferInsert>) =>
          tx
            .update(cmsSchedules)
            .set({ finishedAt: now(), finishedByEmail: null, ...fields })
            .where(eq(cmsSchedules.id, s.id));

        const doc = await lockDocument(tx, key);
        if (!doc) throw new Error('schedule without its document');
        const live = await liveOf(tx, doc);
        if (live && live.createdAt >= s.runAt) {
          const note = 'Skipped: a newer version was published after this time.';
          await finish({ status: 'done', lastError: note, attempts: s.attempts + 1 });
          result.skipped.push({ key, scheduleId: s.id, note });
          return true;
        }
        const checked = CONTENT_SCHEMAS[key].safeParse(s.data);
        if (!checked.success) {
          const note =
            'It no longer fits the form (the shop has changed since it was scheduled). Schedule it again from the editor.';
          await finish({ status: 'failed', lastError: note, attempts: s.attempts + 1 });
          result.failed.push({ key, scheduleId: s.id, note, final: true });
          return true;
        }
        if (live && sameContent(checked.data, readContentBlock(key, live.data))) {
          const note = 'The shop already showed this, so nothing changed.';
          await finish({ status: 'done', lastError: note, attempts: s.attempts + 1 });
          result.skipped.push({ key, scheduleId: s.id, note });
          return true;
        }
        const rev = await putLive(tx, doc, checked.data, {
          summary: s.summary,
          source: 'schedule',
          actorId: s.createdBy,
          actorEmail: s.createdByEmail,
          idempotencyKey: `schedule:${s.id}`,
        });
        await finish({
          status: 'done',
          lastError: null,
          revisionId: rev.id,
          attempts: s.attempts + 1,
        });
        result.published.push({
          key,
          revision: rev.number,
          scheduleId: s.id,
          by: s.createdByEmail,
        });
        return true;
      });
    } catch (err: unknown) {
      // Rolled back: count the attempt; after too many the schedule stops and says why.
      const failed = claimed as { id: string; key: ContentKey } | null;
      if (!failed) throw err;
      const [s] = await db
        .select({ attempts: cmsSchedules.attempts })
        .from(cmsSchedules)
        .where(eq(cmsSchedules.id, failed.id))
        .limit(1);
      const attempts = (s?.attempts ?? 0) + 1;
      const final = attempts >= SCHEDULE_MAX_ATTEMPTS;
      const note = final
        ? `It couldn’t be published after ${String(attempts)} tries (${errorText(err)}).`
        : errorText(err);
      await db
        .update(cmsSchedules)
        .set({
          attempts,
          lastError: note,
          ...(final ? { status: 'failed' as const, finishedAt: now() } : {}),
        })
        .where(eq(cmsSchedules.id, failed.id));
      result.failed.push({ key: failed.key, scheduleId: failed.id, note, final });
      // Stop this sweep; the next one tries again.
      return false;
    }
  }

  return {
    async getAll() {
      const at = now();
      if (cached && at.getTime() - cached.at < CONTENT_CACHE_MS) return cached.value;
      const [rows, due] = await Promise.all([
        db
          .select({ key: cmsDocuments.key, data: cmsRevisions.data, at: cmsRevisions.createdAt })
          .from(cmsDocuments)
          .innerJoin(cmsRevisions, eq(cmsRevisions.id, cmsDocuments.publishedRevisionId))
          .where(inArray(cmsDocuments.key, CONTENT_KEYS)),
        // Read-time window: a schedule whose time has come shows even before the sweeper runs.
        db
          .select({ key: cmsDocuments.key, data: cmsSchedules.data, runAt: cmsSchedules.runAt })
          .from(cmsSchedules)
          .innerJoin(cmsDocuments, eq(cmsDocuments.id, cmsSchedules.documentId))
          .where(and(eq(cmsSchedules.status, 'pending'), lte(cmsSchedules.runAt, at)))
          .orderBy(desc(cmsSchedules.runAt)),
      ]);
      const byKey = new Map<string, unknown>(rows.map((r) => [r.key, r.data]));
      const liveAt = new Map(rows.map((r) => [r.key, r.at]));
      const taken = new Set<string>();
      for (const d of due) {
        if (taken.has(d.key)) continue;
        const publishedAt = liveAt.get(d.key);
        // A later publish wins over an older schedule (the sweeper will skip it too).
        if (publishedAt && publishedAt >= d.runAt) continue;
        if (!(CONTENT_KEYS as readonly string[]).includes(d.key)) continue;
        if (!CONTENT_SCHEMAS[d.key as ContentKey].safeParse(d.data).success) continue;
        byKey.set(d.key, d.data);
        taken.add(d.key);
      }
      const value = Object.fromEntries(
        CONTENT_KEYS.map((k) => [k, readContentBlock(k, byKey.get(k))]),
      ) as SiteContent;
      cached = { value, at: at.getTime() };
      return value;
    },

    async getAdmin() {
      const of = await loadBlocks(CONTENT_KEYS);
      return Object.fromEntries(CONTENT_KEYS.map((k) => [k, of(k)])) as AdminContentBlocks;
    },

    getBlock: (key) => loadBlock(key),

    async saveDraft(key, data, draftRev, actor) {
      // Throws a 400 with per-field messages ("hero.primary.href": […]).
      const value = parse(CONTENT_SCHEMAS[key], data);
      return db.transaction(async (tx) => {
        await writeDraft(tx, key, value, draftRev, actor);
        return loadBlock(key, tx);
      });
    },

    async publish(key, input, actor) {
      const result = await db.transaction(async (tx) => {
        // A replayed request: hand back what the first one did.
        const [earlier] = await tx
          .select({ revision: cmsRevisions, key: cmsDocuments.key })
          .from(cmsRevisions)
          .innerJoin(cmsDocuments, eq(cmsDocuments.id, cmsRevisions.documentId))
          .where(eq(cmsRevisions.idempotencyKey, input.idempotencyKey))
          .limit(1);
        if (earlier) {
          if (earlier.key !== key) throw conflict('That request id was already used.', 'replay');
          const block = await loadBlock(key, tx);
          return { block, revision: earlier.revision.number, replayed: true, before: block.live };
        }

        const doc = await lockCurrent(tx, key, input.draftRev);
        const before = await loadBlock(key, tx);
        const value = checkedDraft(doc);
        if (before.published && sameContent(value, before.live)) throw noChanges();
        const rev = await putLive(tx, doc, value, {
          summary: input.summary,
          source: 'publish',
          actorId: actor.id,
          actorEmail: actor.email,
          idempotencyKey: input.idempotencyKey,
        });
        return { block: before, revision: rev.number, replayed: false, before: before.live };
      });
      cached = null;
      if (!result.replayed) await refreshStorefront(false);
      return { ...result, block: await loadBlock(key) };
    },

    async discard(key, draftRev, actor) {
      return db.transaction(async (tx) => {
        const live = (await loadBlock(key, tx)).live;
        await writeDraft(tx, key, live, draftRev, actor, noReview);
        return loadBlock(key, tx);
      });
    },

    async revisions(key) {
      const [doc] = await db
        .select({ id: cmsDocuments.id, liveId: cmsDocuments.publishedRevisionId })
        .from(cmsDocuments)
        .where(eq(cmsDocuments.key, key))
        .limit(1);
      if (!doc) return [];
      const rows = await db
        .select()
        .from(cmsRevisions)
        .where(eq(cmsRevisions.documentId, doc.id))
        .orderBy(desc(cmsRevisions.number));
      return rows.map((r) => summaryOf(r, doc.liveId));
    },

    revision: (key, number) => revisionOf(key, number),

    async restore(key, number, draftRev, actor) {
      const found = await revisionOf(key, number);
      if (!found) return null;
      // An old revision that no longer fits today's schema restores as the default.
      return db.transaction(async (tx) => {
        await writeDraft(tx, key, found.data, draftRev, actor);
        return loadBlock(key, tx);
      });
    },

    async submit(key, draftRev, note, actor) {
      return db.transaction(async (tx) => {
        const doc = await lockCurrent(tx, key, draftRev);
        const value = checkedDraft(doc);
        const live = await liveOf(tx, doc);
        if (sameContent(value, live ? readContentBlock(key, live.data) : DEFAULT_CONTENT[key])) {
          throw noChanges();
        }
        if (doc.reviewState === 'in_review') {
          throw conflict('This draft is already waiting for a review.', 'already_in_review');
        }
        await tx
          .update(cmsDocuments)
          .set({
            reviewState: 'in_review',
            reviewNote: note,
            reviewAt: now(),
            reviewBy: actor.id,
            reviewByEmail: actor.email,
          })
          .where(eq(cmsDocuments.id, doc.id));
        return loadBlock(key, tx);
      });
    },

    async requestChanges(key, draftRev, note, actor) {
      return db.transaction(async (tx) => {
        const doc = await lockCurrent(tx, key, draftRev);
        if (doc.reviewState !== 'in_review') {
          throw conflict('Nobody has asked for a review of this draft.', 'not_in_review');
        }
        await tx
          .update(cmsDocuments)
          .set({
            reviewState: 'changes_requested',
            reviewNote: note,
            reviewAt: now(),
            reviewBy: actor.id,
            reviewByEmail: actor.email,
          })
          .where(eq(cmsDocuments.id, doc.id));
        return loadBlock(key, tx);
      });
    },

    async withdraw(key) {
      return db.transaction(async (tx) => {
        const doc = await lockDocument(tx, key);
        if (!doc?.reviewState) {
          throw conflict('There’s no review request on this draft.', 'not_in_review');
        }
        await tx.update(cmsDocuments).set(noReview).where(eq(cmsDocuments.id, doc.id));
        return loadBlock(key, tx);
      });
    },

    async schedule(key, input, actor) {
      const runAt = new Date(input.runAt);
      const lead = runAt.getTime() - now().getTime();
      const tooSoon = lead < SCHEDULE_MIN_LEAD_MS;
      if (tooSoon || lead > SCHEDULE_MAX_LEAD_MS) {
        const message = tooSoon
          ? 'Pick a time at least a minute from now (or publish now).'
          : 'Pick a time within the next year.';
        throw new HttpError(400, 'validation', message, { runAt: [message] });
      }
      return db.transaction(async (tx) => {
        const [earlier] = await tx
          .select({ schedule: cmsSchedules, key: cmsDocuments.key })
          .from(cmsSchedules)
          .innerJoin(cmsDocuments, eq(cmsDocuments.id, cmsSchedules.documentId))
          .where(eq(cmsSchedules.idempotencyKey, input.idempotencyKey))
          .limit(1);
        if (earlier) {
          if (earlier.key !== key) throw conflict('That request id was already used.', 'replay');
          return {
            block: await loadBlock(key, tx),
            schedule: scheduleOf(earlier.schedule, null),
            replayed: true,
          };
        }
        const doc = await lockCurrent(tx, key, input.draftRev);
        const value = checkedDraft(doc);
        const [{ waiting } = { waiting: 0 }] = await tx
          .select({ waiting: count() })
          .from(cmsSchedules)
          .where(and(eq(cmsSchedules.documentId, doc.id), eq(cmsSchedules.status, 'pending')));
        if (waiting >= SCHEDULE_MAX_PENDING) {
          throw conflict(
            `This block already has ${String(SCHEDULE_MAX_PENDING)} publishes waiting. Cancel one first.`,
            'too_many_schedules',
          );
        }
        const live = await liveOf(tx, doc);
        const liveValue = live ? readContentBlock(key, live.data) : DEFAULT_CONTENT[key];
        // Same as the shop with nothing else waiting: there's nothing to schedule.
        if (waiting === 0 && sameContent(value, liveValue)) throw noChanges();
        const [row] = await tx
          .insert(cmsSchedules)
          .values({
            documentId: doc.id,
            data: value,
            schemaVersion: CONTENT_SCHEMA_VERSION,
            summary: input.summary,
            runAt,
            idempotencyKey: input.idempotencyKey,
            createdBy: actor.id,
            createdByEmail: actor.email,
            createdAt: now(),
          })
          .returning();
        if (!row) throw new Error('schedule insert returned nothing');
        // A publisher scheduling the draft answers its review request.
        if (doc.reviewState) {
          await tx.update(cmsDocuments).set(noReview).where(eq(cmsDocuments.id, doc.id));
        }
        return {
          block: await loadBlock(key, tx),
          schedule: scheduleOf(row, null),
          replayed: false,
        };
      });
    },

    async cancelSchedule(id, actor) {
      return db.transaction(async (tx) => {
        const [row] = await tx
          .select({ schedule: cmsSchedules, key: cmsDocuments.key })
          .from(cmsSchedules)
          .innerJoin(cmsDocuments, eq(cmsDocuments.id, cmsSchedules.documentId))
          .where(eq(cmsSchedules.id, id))
          .for('update', { of: cmsSchedules })
          .limit(1);
        if (!row) throw notFound('There’s no scheduled publish with that id.');
        if (row.schedule.status !== 'pending') {
          throw conflict('That publish has already run or was cancelled.', 'not_pending');
        }
        await tx
          .update(cmsSchedules)
          .set({ status: 'cancelled', finishedAt: now(), finishedByEmail: actor.email })
          .where(eq(cmsSchedules.id, id));
        cached = null;
        return row.key as ContentKey;
      });
    },

    async runDue() {
      const result: SweepResult = { published: [], skipped: [], failed: [] };
      // One schedule per transaction; a cap keeps one sweep short.
      for (let i = 0; i < 50; i++) {
        if (!(await runOne(result))) break;
      }
      if (result.published.length) cached = null;
      await refreshStorefront(true);
      return result;
    },

    async retryRefresh() {
      await db
        .update(cmsDocuments)
        .set({ refreshState: 'pending', refreshAttempts: 0 })
        .where(eq(cmsDocuments.refreshState, 'failed'));
      await refreshStorefront(false);
    },

    clearCache() {
      cached = null;
    },
  };
}
