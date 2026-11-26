/**
 * Website content (the CMS). Blocks are read together and cached for 10 s; a block nobody has
 * saved yet, or one whose stored shape no longer fits its schema, comes back as the default.
 */
import {
  CONTENT_KEYS,
  CONTENT_SCHEMAS,
  readContentBlock,
  type ContentBlockMeta,
  type ContentKey,
  type ContentVersion,
  type SiteContent,
} from '@bb/shared';
import { and, desc, eq, inArray, notInArray } from 'drizzle-orm';
import type { Db } from '../db/client';
import { siteContent, siteContentVersions, users } from '../db/schema';
import { parse } from '../lib/http';

export const CONTENT_CACHE_MS = 10_000;
/** Saved versions kept per block. */
export const CONTENT_VERSIONS_KEPT = 20;

export interface ContentActor {
  id: string;
  email: string;
}

export interface ContentService {
  getAll: () => Promise<SiteContent>;
  /** Blocks with who changed them last (admin). */
  getAllWithMeta: () => Promise<{
    content: SiteContent;
    meta: Record<ContentKey, ContentBlockMeta>;
  }>;
  /** Validates, saves, records a version and returns the stored block. */
  save: <K extends ContentKey>(
    key: K,
    data: unknown,
    actor: ContentActor,
  ) => Promise<SiteContent[K]>;
  versions: (key: ContentKey) => Promise<ContentVersion[]>;
  /** Puts an older version back (itself saved as a new version). Null if it doesn't exist. */
  restore: <K extends ContentKey>(
    key: K,
    versionId: string,
    actor: ContentActor,
  ) => Promise<SiteContent[K] | null>;
  clearCache: () => void;
}

export function createContentService(db: Db, now: () => number = Date.now): ContentService {
  let cached: { value: SiteContent; at: number } | null = null;

  const rows = () => db.select().from(siteContent).where(inArray(siteContent.key, CONTENT_KEYS));

  const build = (list: { key: string; data: unknown }[]): SiteContent => {
    const byKey = new Map(list.map((r) => [r.key, r.data]));
    return Object.fromEntries(
      CONTENT_KEYS.map((k) => [k, readContentBlock(k, byKey.get(k))]),
    ) as SiteContent;
  };

  async function write<K extends ContentKey>(key: K, value: SiteContent[K], actor: ContentActor) {
    await db.transaction(async (tx) => {
      await tx
        .insert(siteContent)
        .values({ key, data: value, updatedBy: actor.id })
        .onConflictDoUpdate({
          target: siteContent.key,
          set: { data: value, updatedAt: new Date(), updatedBy: actor.id },
        });
      await tx
        .insert(siteContentVersions)
        .values({ key, data: value, actorId: actor.id, actorEmail: actor.email });
      // Keep the newest versions only.
      const keep = tx
        .select({ id: siteContentVersions.id })
        .from(siteContentVersions)
        .where(eq(siteContentVersions.key, key))
        .orderBy(desc(siteContentVersions.createdAt), desc(siteContentVersions.id))
        .limit(CONTENT_VERSIONS_KEPT);
      await tx
        .delete(siteContentVersions)
        .where(and(eq(siteContentVersions.key, key), notInArray(siteContentVersions.id, keep)));
    });
    cached = null;
  }

  return {
    async getAll() {
      if (cached && now() - cached.at < CONTENT_CACHE_MS) return cached.value;
      const value = build(await rows());
      cached = { value, at: now() };
      return value;
    },

    async getAllWithMeta() {
      const list = await db
        .select({
          key: siteContent.key,
          data: siteContent.data,
          updatedAt: siteContent.updatedAt,
          updatedBy: users.email,
        })
        .from(siteContent)
        .leftJoin(users, eq(users.id, siteContent.updatedBy))
        .where(inArray(siteContent.key, CONTENT_KEYS));
      const byKey = new Map(list.map((r) => [r.key, r]));
      const meta = Object.fromEntries(
        CONTENT_KEYS.map((k) => {
          const r = byKey.get(k);
          return [
            k,
            { updatedAt: r?.updatedAt.toISOString() ?? null, updatedBy: r?.updatedBy ?? null },
          ];
        }),
      ) as Record<ContentKey, ContentBlockMeta>;
      return { content: build(list), meta };
    },

    async save(key, data, actor) {
      // Throws a 400 with per-field messages ("hero.primary.href": […]).
      const value = parse(CONTENT_SCHEMAS[key], data) as SiteContent[typeof key];
      await write(key, value, actor);
      return value;
    },

    async versions(key) {
      const list = await db
        .select({
          id: siteContentVersions.id,
          createdAt: siteContentVersions.createdAt,
          actorEmail: siteContentVersions.actorEmail,
        })
        .from(siteContentVersions)
        .where(eq(siteContentVersions.key, key))
        .orderBy(desc(siteContentVersions.createdAt), desc(siteContentVersions.id))
        .limit(CONTENT_VERSIONS_KEPT);
      return list.map((v) => ({
        id: v.id,
        createdAt: v.createdAt.toISOString(),
        actorEmail: v.actorEmail,
      }));
    },

    async restore(key, versionId, actor) {
      const [v] = await db
        .select({ data: siteContentVersions.data })
        .from(siteContentVersions)
        .where(and(eq(siteContentVersions.id, versionId), eq(siteContentVersions.key, key)))
        .limit(1);
      if (!v) return null;
      // An old version that no longer fits today's schema restores as the default.
      const value = readContentBlock(key, v.data);
      await write(key, value, actor);
      return value;
    },

    clearCache() {
      cached = null;
    },
  };
}
