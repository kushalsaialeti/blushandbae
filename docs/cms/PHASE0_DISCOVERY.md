# Commerce Content Studio: Phase 0 discovery report

Date: 2026-12-07 · Scope: the "Enterprise Commerce Content Management Studio" brief (pasted 2026-12-07),
checked against `CLAUDE.md`, `docs/MASTER_PROMPT.md` and the code on `main` at `81999d6`.

Nothing in this phase changes code. Section 11 lists the decisions the owner needs to make before Phase 1.

---

## 1. What the project is today

BLUSH & BAE is a finished, launch-ready shop (all 8 phases of `MASTER_PROMPT.md` built). It has
two security sprints and a first CMS (2026-11-23), and media uploads were reworked on 2026-12-02.

| Layer | What exists |
| --- | --- |
| Monorepo | pnpm workspaces: `apps/web` (Next.js 16 App Router, storefront + `/admin`), `apps/api` (Express 5 + Drizzle), `packages/shared` (zod schemas, money in paise, pricing, CMS block schemas) |
| Database | Postgres through Drizzle: Supabase in dev/prod, PGlite locally and in tests. 6 migrations (`0000`–`0005`). Row-level security is switched on for every table |
| Auth | JWTs in httpOnly cookies, kept separate for customers and admins. Every sign-in is a `sessions` row with rotating refresh tokens. `requireAdmin(env, db, permission)` checks the session, status and token version in the DB |
| Roles | `customer`, `admin`, `super_admin` (exactly one owner). Admins hold a subset of 6 permissions: `orders, products, content, settings, coupons, customers`. At most 3 active admins. Team and audit log are owner-only |
| CMS | 8 typed blocks in `site_content` (`home, announcements, navigation, store, pages, categories, gifting, seo`), validated by `packages/shared/src/content.ts`. Each save writes a version (newest 20 kept), is audited and refreshes the storefront cache through `POST /api/admin/storefront-refresh` (`revalidateTag`) |
| Media | Signed Cloudinary uploads (`/admin/media/sign`, `/admin/content/media/sign`), drag-and-drop multi-upload with progress (`MediaField`). Images are compressed in the browser and must sit under the shop's own cloud name, enforced by the API. Videos only on products |
| Storefront | Server Components with tagged fetch cache (`catalog` 60 s, `content` 300 s, `settings` 30 s). The home page renders 10 fixed sections in the order and visibility the admin sets |
| Background work | Two in-process `setInterval`s in `apps/api/src/server.ts`: order expiry (60 s) and session/rate-limit sweeps (10 min). No queue |
| Deploy | Web on Vercel. API on Render, **free plan** (`render.yaml`), which sleeps when idle. Migrations run on start |
| Tests | Vitest (shared + 12 API suites on in-memory PGlite), Playwright at 1440 px + mobile with axe (`cms.spec.ts` already covers content editing), and CI on GitHub Actions |

## 2. Architecture today

```
browser ──► Vercel (Next.js)
              ├─ (store) Server Components ── apiGet(tags) ──► Render API ─► Supabase Postgres
              ├─ /admin (client components) ── /api/* proxy ─► Render API (requireAdmin + permission)
              └─ /api/admin/storefront-refresh ─ revalidateTag(content|catalog|settings)
browser ──► Cloudinary (signed direct upload; the secret stays on the API)
```

Content flow today: **save = live**. There are no drafts, preview, scheduling or approval steps.

## 3. What to keep as it is

All of the following works and is tested. The studio builds on it and must not replace it:

- Pricing, quotes, coupons, COD rules and checkout (`packages/shared/src/pricing.ts`, `services/checkout.ts`, `services/orders.ts`). The server decides every price.
- Stock reservation and order expiry, Razorpay signature and webhook verification.
- Sessions, rate limits, CSRF header, CSP, staff password rules.
- The 8 content blocks, their zod schemas and `DEFAULT_CONTENT`. They become the **v1 shape** that the new model migrates from.
- `MediaField` / `lib/media-upload.ts` / `compress-image.ts`, the Cloudinary host lock (`lib/media.ts`), and `components/ui/Image`.
- `fields.tsx` / `BlockEditors.tsx` / `HomeEditor.tsx`. Their field components (heading, link, image, list, product and collection pickers) become the inspector building blocks.
- The audit log, the storefront-refresh route, `lib/routes.ts` (no dead links) and `fillTokens` placeholders.

## 4. Inventory of hard-coded storefront content

The 2026-11-23 CMS work already moved almost all **editorial** copy into blocks. Here is what is still hard-coded:

| Area | Where | What it is | Plan |
| --- | --- | --- | --- |
| Home section set | `app/(store)/page.tsx`, `HOME_SECTION_IDS` | 10 fixed section types, each appearing exactly once; the hero is always first | Section 6: open-ended section list built from a registry |
| Category list | `DEFAULT_CONTENT.categories.pages` | Keyed by slug, no images or icons | Move to category records (Phase 4) |
| Collections landing | `collections/[slug]/page.tsx` | Title + `story` only | Landing content per collection (Phase 4/9) |
| Product page lines | `pages.productLines` | 2 optional lines | Keep; add a "product page content" block |
| Static pages | `about`, `contact`, 5 fixed policy slugs | Plain paragraph arrays; no new pages possible | Static page documents with safe rich text (Phase 9) |
| Microcopy | ~45 components (bag, checkout, account, filters, empty states, errors, sr-only labels) | Interface wording such as "subtotal", "sold out", "continue shopping", "searching…" | **Leave in code.** This is product UI, not marketing copy. Moving it would risk checkout and accessibility wording and add no business value. *Owner decision 11.7* |
| OG image | `app/opengraph-image.tsx` | Generated image text | Use `seo.shareImage` if set (already exists); leave the fallback as is |
| Mega menu, footer, announcements, SEO, store facts, gifting finder labels | Blocks | Already editable | Add drafts, scheduling and revisions only |

## 5. What the admin is missing, compared with the brief

| Brief section | Exists | Missing |
| --- | --- | --- |
| §6 Navigation / IA | Flat 13-item sidebar; on mobile a "menu" toggle | Grouped navigation, bottom tab bar on mobile, command palette, global search |
| §7 Dashboard | Today's orders and revenue, to pack/ship, COD to collect, low stock, latest orders | Catalogue health (drafts, missing images or SEO, out of stock), content status, scheduled and expiring items, failed jobs, quick actions |
| §8 Page builder | Form editor for home with up/down reorder | Three-panel editor, iframe preview of the real storefront at 3 widths, click-to-select, undo/redo, add/duplicate/remove sections |
| §9 Registry | Fixed 10 home sections | Typed registry; new types (carousel, video hero, countdown, FAQ, trust, testimonials, promo image, split banner…) |
| §10 Responsive | One image per hero | Desktop and mobile images, focal points, device visibility, density/column tokens |
| §11 Mobile admin | Pages stack; tables scroll | Card lists, bottom sheets, sticky actions, autosave, camera upload, offline-safe drafts |
| §12 PIM | name, slug, description, details, category, tags, images, videos, variants (price/mrp/stock/swatch), flags, SEO, personalisation, box eligibility | `updated_at`, short description, specifications, brand, attributes, related/cross-sell, completeness score, advanced filters, bulk actions, CSV import/export, duplicate product |
| §13 Categories/collections | Flat categories (name, slug, sort, visible, hero image); manual collections | Parent/child, icon, description; rule-based collections; schedule windows; landing content |
| §14 DAM | Upload into fields; URLs stored as text | Asset table, library browser, folders/tags/alt text, usage tracking, delete protection, replacement |
| §15 Campaigns | Coupons only (with start/end) | Campaign entity, placements, calendar, priority/conflicts, expiry fallback, coupon link |
| §17–18 Lifecycle | Save = live; 20 versions; restore | Drafts, review/approve, schedule, immutable published revisions, diff, preview, publish jobs |
| §19 RBAC | 6 permissions, owner + 3 admins | Finer permissions (`content.publish` etc.), role presets, maker-checker |
| §27 Analytics | `window.dataLayer` events, GA4 only if `NEXT_PUBLIC_GA_ID` is set; **no consent banner** | Placement IDs, impression and click events, an admin view |
| Orders / returns / refunds | Orders with a status flow; `payment_status = refunded` exists | **No returns or refunds module.** The brief lists them as "existing"; they aren't. *Owner decision 11.2* |

## 6. Proposed CMS architecture

### 6.1 One document model for all content (evolve `site_content`, don't duplicate it)

All editable content becomes a **content document** with a draft and immutable revisions:

```
cms_documents            one row per editable thing
  id, kind              'block' | 'page' | 'static_page' | 'campaign_content'
  key (unique)          'home', 'navigation', 'announcements', … , 'page:valentines', 'static:faq'
  schema_version int
  draft jsonb           the working copy (never served publicly)
  draft_rev int         optimistic concurrency: PATCH must send it; mismatch → 409
  draft_updated_at/by
  status                draft | in_review | changes_requested | approved | scheduled | published | archived
  published_revision_id → cms_revisions.id (nullable)
  created_at

cms_revisions            immutable, never deleted
  id, document_id, number (unique per document), schema_version, data jsonb,
  summary, created_by, created_at, published_by, published_at, source ('publish'|'restore'|'migration')

cms_schedules            "publish revision R at T" / "unpublish at T"
  id, document_id, revision_id, action, run_at (UTC), status (pending|running|done|failed|cancelled),
  attempts, last_error, locked_at, idempotency_key (unique), created_by

content_reviews          submit / approve / request changes, with comment and actor
```

- **Migration `0006`** copies every `site_content` row into `cms_documents` (as both draft and
  revision #1, published) and every `site_content_versions` row into `cms_revisions` (marked as
  migrated history). The old tables stay, read-only, for one release, and are dropped only with
  owner approval (rule: no destructive migrations).
- Public reads (`GET /api/content`) return **only** `published_revision_id` data. That keeps
  today's response shape, so storefront components need no changes for the 8 existing blocks.
- Drafts are readable only through admin routes, and the preview (6.4) is cookie-gated.

### 6.2 Typed section registry (the page builder's backbone)

`packages/shared/src/cms/sections/*.ts`: each type is one file:

```ts
export const heroBanner = defineSection({
  type: 'hero_banner', version: 2, label: 'hero banner', group: 'hero',
  props: z.object({ … }),            // zod: the only validation source
  responsive: responsiveSchema,      // device visibility, mobile image/heading overrides, spacing token
  defaults: { … },
  required: ['image', 'heading'],
  migrate: { 1: (old) => ({ … }) },  // older stored shapes upgrade on read
});
export const SECTIONS = { hero_banner: heroBanner, product_carousel: …, … } as const;
export type SectionInstance = { [K in keyof typeof SECTIONS]: { id: string; type: K; props: …; responsive: …; visibility: … } }[keyof typeof SECTIONS];
```

- The web side has two maps, `RENDERERS` (Server Components that wrap today's `Hero`,
  `ProductRail`, `CuratedAesthetics`…) and `EDITORS` (inspector forms built from `fields.tsx`),
  both typed `satisfies Record<SectionType, …>`. A missing renderer then fails `tsc`.
- An unknown or invalid section renders nothing and logs; the rest of the page still renders.
- No HTML, CSS or script fields anywhere. Colours, spacing, alignment and density are **token
  enums** (`tone: 'blush'|'petal'|…`, `spacing: 'sm'|'md'|'lg'`), not free values.
- The home page document changes from a fixed `sections` list to `SectionInstance[]`, so a type can
  be used twice and sections can be added or removed. The existing 10 sections map 1:1 to v2 types, so
  migration is lossless.
- Product and collection sections store **references (slugs/ids) and rules only**. Price, stock and
  names always come from the catalogue API at render time (rule 4).

### 6.3 Publishing engine

`services/publishing.ts`, one transaction per publish:
validate (schema + references exist + media on own Cloudinary) → check permission → check placement conflicts
→ insert revision → set `published_revision_id` + status → audit → commit → **then** revalidate cache tags.
The cache refresh is recorded separately (`cache_refreshed_at`, `cache_error`). The UI shows
"published, storefront refresh pending/failed: retry" instead of claiming it is live.

**Scheduling on Render free (it sleeps):** a timer alone is unreliable. Two layers:
1. **Read-time windows.** Campaign content and scheduled revisions carry `starts_at`/`ends_at`, and the
   public resolver picks the active one for `now()`. Expiry and fallback are therefore correct even if no job ran.
   Storefront fetches for time-windowed content use a short cache (60 s) plus tags.
2. **Job sweeper.** It uses the existing `setInterval` pattern every 60 s, claims due rows with
   `FOR UPDATE SKIP LOCKED` and is idempotent (unique `idempotency_key`, status check).
   It makes the switch permanent and triggers the cache refresh. It recovers after a restart because
   state lives in Postgres. *Owner decision 11.5*: optionally a Vercel Cron that pings
   `POST /api/internal/run-schedules` (secret header) every few minutes to wake the API.

No Redis or BullMQ (an extra paid service, and not needed at this scale).

### 6.4 Accurate preview

- New web route `app/(store)/preview/[key]/page.tsx`: dynamic, `noindex`. It reads the admin cookie,
  fetches the **draft** from `GET /api/admin/cms/documents/:key/draft`, and renders the **same**
  section renderers inside the real store layout.
- The editor embeds it in an `<iframe>` at 390 / 768 / 1440 px. The admin sends unsaved edits with
  `postMessage` (origin-checked), and sections report clicks back for click-to-select.
- This needs `frame-ancestors 'self'` and `X-Frame-Options: SAMEORIGIN` **for `/preview/*` only**.
  Every other page keeps `'none'`/`DENY` (`lib/security-headers.ts`).

### 6.5 Media library

```
media_assets      id, public_id (unique), kind, url, format, bytes, width, height, folder, tags[],
                  alt, description, focal_x, focal_y, uploaded_by, created_at, replaced_by_id, deleted_at
media_asset_refs  asset_id, entity ('product'|'category'|'collection'|'cms_revision'|…), entity_id, field
```

- Uploads stay signed and direct-to-Cloudinary. After an upload the browser calls `POST /admin/media`
  with the Cloudinary response. The API **re-checks it against the Cloudinary Admin API** (format,
  bytes, dimensions, own cloud), so the browser can't make up metadata.
- Existing URLs in products, categories and content are back-filled into `media_assets` by a one-time
  idempotent script. Fields keep storing URLs, so nothing in the storefront changes.
- References are rebuilt on every save and publish. Deletion is a soft delete, refused while a
  published revision or live product uses the asset. Revisions keep their URL, so history never breaks.
- Focal point is passed as Cloudinary `g_xy_center`, plus the existing `components/ui/Image`.

### 6.6 Campaigns

```
campaigns            id, code (stable analytics id), name, objective, status, starts_at, ends_at (UTC),
                     owner_id, coupon_id (nullable FK → coupons), notes
campaign_placements  campaign_id, placement ('announcement'|'home_hero'|'home_slot:N'|'collection_banner'…),
                     document_id/revision, priority int, fallback ('default'|'hide')
```

- Placements resolve at read time by window and priority; ties are refused at save time (conflict check).
- A campaign only **links** to a coupon. The coupon's own rules and dates still decide the discount on
  the server. A banner never changes a price (§15, rule 4).
- Calendar: month grid + list, timestamps stored in UTC and shown in `Asia/Kolkata`.

### 6.7 Catalogue (PIM) additions, all additive

- `products`: `updated_at`, `short_description`, `brand` (nullable), `specs jsonb` (label/value pairs), `attributes jsonb` (validated keys).
- `product_relations (product_id, related_id, kind 'related'|'cross_sell'|'upsell', sort)`.
- `categories`: `parent_id` (self-FK, cycle check in a transaction plus a depth limit of 2), `icon` (lucide name from an allow-list), `description`.
- `collections`: `kind 'manual'|'rule'`, `rules jsonb` (zod: category, tag, price range, in-stock, created-after), `starts_at`, `ends_at`, `landing` (section list, same registry).
- Completeness is computed (images ≥ 1, description, SEO, ≥ 1 active variant in stock, alt text) and not stored.
- Bulk actions go through one endpoint with an explicit id list and a dry-run preview. CSV import runs
  validate → preview with row errors → commit in one transaction; it matches on SKU and never deletes.
- **No new price or stock fields.** Variants stay the single source of truth.

### 6.8 Permissions

Recommended: keep `users.permissions` (a jsonb array) and **widen the vocabulary**. Role presets are
code constants, not tables. For a team of at most 4 that is far simpler than `roles` / `user_roles`
tables, and it keeps today's guard. Existing permissions map without loss:

| Today | New |
| --- | --- |
| `content` | `content.read, content.edit, content.publish, content.schedule, content.rollback, media.upload` |
| `products` | `products.read, products.edit, products.publish, products.archive, media.upload` |
| `coupons` | `discounts.manage` (+ `campaigns.manage` only if granted) |
| `orders`, `settings`, `customers` | unchanged |
| owner-only | `roles.manage`, `audit.read`, `media.delete` (grantable) |

Presets: Content manager, Content editor (no publish → maker-checker), Catalogue manager, Marketing,
Orders, Analyst (read-only). The migration expands each admin's stored permissions, so nobody gains
or loses access on deploy.

## 7. API changes (additive, existing conventions)

Admin (all `requireAdmin(…, perm)`, zod-validated, audited, `x-bb-client` CSRF, `no-store`):

```
GET    /api/admin/cms/documents?kind=&status=          list + status
GET    /api/admin/cms/documents/:key                   draft + published meta
PATCH  /api/admin/cms/documents/:key/draft             { draftRev, data } → 409 on stale draftRev
POST   /api/admin/cms/documents/:key/submit | approve | request-changes
POST   /api/admin/cms/documents/:key/publish           { draftRev, summary, idempotencyKey }
POST   /api/admin/cms/documents/:key/schedule          { runAt, endAt?, idempotencyKey }
DELETE /api/admin/cms/schedules/:id
GET    /api/admin/cms/documents/:key/revisions[/:n]    list / one (for diff + preview)
POST   /api/admin/cms/documents/:key/revisions/:n/restore   → new draft (not live)
GET|POST|PATCH|DELETE /api/admin/media[...]            library, register, metadata, usage, soft delete
GET|POST|PATCH /api/admin/campaigns[...]               + /calendar?month=
POST   /api/admin/products/bulk  ·  /products/import (dry-run|commit)  ·  GET /products/export.csv
GET    /api/admin/dashboard/health                     catalogue + content counts
```

Public (unchanged shapes, published-only): `GET /api/content` (all blocks, resolved for now),
`GET /api/content/pages/:slug`, `GET /api/content/placements?page=home`.
The old `PUT /api/admin/content/:key` stays as "save draft + publish" for one release, so `cms.spec.ts` keeps passing while the editor moves over.

## 8. Interface plans

### Desktop (≥ 1024 px)
- Sidebar grouped as the brief's §6: Overview · Catalogue · Content Studio · Media · Marketing · Publishing · Operations (orders, customers, COD & checkout, coupons, reviews) · Administration. Every group is filtered by permission; empty groups are hidden.
- Command palette (`Ctrl K`): pages, products, collections and actions, using the same permission filter.
- Page builder: left structure list (dnd-kit sortable + keyboard: space to lift, arrows to move, plus up/down buttons), centre iframe preview with a width switch, right inspector built from the section's schema. The toolbar has save state ("saved · 12:04" / "unsaved" / "conflict"), undo/redo (local history stack), preview, save draft, submit / publish / schedule and history.
- Lists use the existing admin table styles with filters in the URL (shareable, saved filters in `localStorage`). TanStack Table only if the product list needs column sorting beyond what the API gives (**not planned**).

### Mobile (320–767 px)
- Bottom tab bar: Dashboard · Catalogue · Studio · Media · More (sheet). 56 px + `env(safe-area-inset-bottom)`.
- The builder becomes **list → section form → preview**, three full-screen steps: the section list with up/down/hide/duplicate in a "⋯" sheet, the section form full screen with a sticky Save/Publish bar, and the preview as a full-screen frame at the phone's width.
- Product list as cards (photo, name, price range, stock chip, status switch) with a "⋯" sheet for edit, duplicate, archive and quick price (only with `products.edit`).
- Autosave drafts every 3 s after typing stops (to the server draft), plus a `localStorage` copy keyed by `draftRev`, so a dropped connection loses nothing. A conflict banner appears on 409.
- `<input type="file" accept="image/*">` gives camera or gallery on phones. Focal point: tap on the image.

Look and feel: same tokens (paper surfaces, line borders, ink text, rose for status links). The admin
uses 12–16 px card radii and plain tables, with no hearts pattern or script headings beyond the
wordmark. That meets the brief's "neutral and efficient" without new colours (CLAUDE.md palette is closed).

## 9. Security and compatibility

- **Draft leakage.** Public routes read `published_revision_id` only. A test asserts that a draft string never appears in `/api/content` or the rendered HTML.
- **Preview.** Admin cookie checked server-side on every render. `noindex`, `no-store`. Framing allowed only from the same origin, and only on `/preview/*`.
- **Rich text** (static pages, FAQ). Store **structured JSON** (paragraph, heading, list, link, bold/italic nodes), not HTML; render with React (no `dangerouslySetInnerHTML`). XSS is then impossible by construction and no sanitiser dependency is needed. Links go through `hrefSchema` (https, site paths, mailto, tel only).
- **Concurrency.** `draftRev` compare-and-set on every draft write and on publish. Publish takes `SELECT … FOR UPDATE` on the document row.
- **Replay.** Publish and schedule take an `idempotencyKey` (unique), so a repeated request returns the first result.
- **Object-level checks.** Every `:key`/`:id` route resolves the entity and checks the permission for its kind (e.g. campaign content needs `campaigns.manage`).
- **Mass assignment.** Each route parses with a strict zod object; status, revision and owner fields are never taken from the body.
- **Uploads.** Existing format/size signing stays. Asset registration is re-verified with Cloudinary (6.5).
- **Rate limits.** Reuse the Postgres limiter for publish, import and media register.
- **Body size.** `/api/admin/cms` gets the same 1 MB JSON limit as `/api/admin/content`. CSV import gets 2 MB.
- **RLS.** Every new table gets `ENABLE ROW LEVEL SECURITY` in its migration (CLAUDE.md).
- **Unchanged.** Checkout, pricing, reservation, Razorpay and sessions are untouched. The existing API and e2e suites are the regression gate for every phase.
- **Performance.** The admin studio is client-only under `/admin`, so the storefront's first-load JS (< 180 KB) is unaffected. dnd-kit loads only in the builder chunk. Section renderers stay Server Components.

## 10. Risks

| Risk | Mitigation |
| --- | --- |
| The home page rebuild breaks today's look | v2 renderers wrap the existing components unchanged. A visual check compares `/` before and after migration (Playwright screenshots at 390/1440) |
| Render free plan sleeps → late schedules | Read-time windows (6.3) make visibility correct regardless; the sweeper and optional cron make it permanent |
| Supabase free 500 MB, impression tracking | Don't store raw impressions; see 11.6 |
| Scope: the brief is roughly 10 large phases | The phases below are ordered so each one ships something usable and keeps every existing test green |
| Old `site_content` readers | Kept read-only for one release; the API serves from the new tables after `0006` |

## 11. Decisions needed from the owner before Phase 1

1. **Team size and roles.** Today's approved rule is owner + **at most 3** admins with 6 permissions. The brief wants 9 roles and finer permissions. Recommend: keep the cap of 3, adopt the finer permissions and role *presets* (6.8). Raise the cap? (Changing it changes an approved business rule.)
2. **Returns, refunds, shipping and payments screens.** The brief says "preserve existing", but they don't exist (only order statuses and `payment_status = refunded`). Rule 7 says out-of-scope features don't appear. Recommend: leave them out of this project. Build them later as their own spec if wanted.
3. **Approval workflow.** With up to 4 people, recommend: the owner and anyone with `content.publish` publish directly. People without it can only "submit for review" (maker-checker happens naturally). Is that enough, or should approval be mandatory for some content (e.g. policies)?
4. **New dependencies.** dnd-kit (`@dnd-kit/core` + `sortable`, admin-only) for drag-and-drop. **Not** adding Tiptap (structured JSON editor built on existing fields instead), TanStack Table, Redis or BullMQ. OK?
5. **Scheduling reliability.** Add a Vercel Cron (free) that wakes the Render API every 5 minutes to run due schedules? Without it, scheduled content still *shows and expires on time* (read-time windows), but a cache refresh can lag until the next visit (≤ 60 s).
6. **Content analytics (§27).** There is no consent banner today, and GA loads only with `NEXT_PUBLIC_GA_ID`. Options: (a) send placement impression and click events to GA4 only, with placement IDs, and show "see GA4" in the admin; (b) also keep **daily aggregated counters** in Postgres (one row per placement per day per device, about 1 MB a year), shown in the admin. Recommend (b) without any personal data. Does this need a cookie/consent notice first? That is a legal and business call.
7. **Microcopy** (section 4): keep interface wording (checkout, bag, account, errors) in code? Recommend yes.
8. **Testimonials section.** Rule 8 forbids invented reviews. Recommend the section shows only **approved product reviews** the owner selects (no free-text testimonials). OK?
9. **Categories with parents.** Allow one level of sub-categories (e.g. jewellery → earrings)? Today "styles" are tags (`?style=earrings`). Recommend: add `parent_id` but keep tag-based styles working; the owner decides per category.
10. **Old content tables.** After migration, keep `site_content` / `site_content_versions` read-only for one release, then drop them in a later migration (needs your explicit OK at that time).

## 12. Phase checklist

Each phase ends with typecheck, lint, unit, integration and e2e checks plus a manual run by the owner, then **stops** for "continue" (CLAUDE.md).
Phase numbers follow the brief, with dependencies re-checked:

**Phase 1: Admin foundation**
- [ ] Grouped, permission-filtered nav (desktop sidebar + mobile bottom bar + "More" sheet, safe areas)
- [ ] Permission vocabulary v2 + presets + migration expanding existing admins (API guards updated, tests per permission)
- [ ] Shared admin pieces: `ListPage` (filters in URL, card view < 768 px), `StatusBadge`, `ConfirmDialog`, `BottomSheet`, `StickyActionBar`, `EmptyState`
- [ ] Dashboard v2: catalogue health, content status, quick actions, warnings deep-linking to filtered lists (real counts only)
- [ ] Command palette (`Ctrl K`) over nav + products + collections
- [ ] e2e: 320/390/768/1440 no horizontal overflow on every admin page; axe clean

**Phase 2: CMS backend foundation** (done 2026-12-07)
- [x] Migration `0007`: `cms_documents`, `cms_revisions` (+ RLS); copies `site_content` (current → draft and newest revision) and `site_content_versions` (→ older revisions, source `migration`); grants `content.publish` to admins with `content`. Migration `0008` drops the old tables.
- [x] Draft / publish / discard / revisions / restore-to-draft service with `draftRev` (409 `stale_draft`) and idempotent publish (409 `no_changes` when nothing changed); the draft is re-validated on publish
- [x] `GET /api/content` served from published revisions only (same shape)
- [x] New permission `content.publish`; presets content manager / content editor / marketing
- [x] Editor: save draft, publish (with an optional note), discard, history with "restore to draft", conflict reload; per-block status on the overview and dashboard
- [x] Tests: draft never public, 409 on stale draft, replayed publish, unauthorised publish, restore creates a draft, migration run on a database at the old schema
- Moved: the section registry with v1→v2 migrations goes to Phase 5 (home builder), where it is first needed. `cms_schedules` and `content_reviews` come with their phases (scheduling, approvals).

**Phase 3: Media library** (done 2026-12-07)
- [x] `media_assets` (migration `0009`, RLS). Uploads are registered with `POST /admin/media`, which looks the file up with the Cloudinary Admin API (link, size, format, dimensions come from Cloudinary, not the browser). Links already used on the shop join the library automatically (source "found") when it's opened, so no backfill script is needed.
- [x] Library page (grid, search by name / description / tags, folder, type, in use, tag, deleted), detail page (name, description, tags, focal point with crop previews, where it's used, replace everywhere, delete / bring back), picker dialog in every image field (`MediaField` → "choose from the library")
- [x] Focal point travels with the link as `#fp=x,y`; `components/ui/Image` turns it into `object-position`, so every storefront crop follows it without a lookup
- [x] Replace and focal changes rewrite catalogue links at once and website content drafts (new draftRev); published revisions never change. They need the permission for every area the file is used in
- [x] Mobile: `accept="image/*"` offers camera and gallery; card grid 2/3/4/6 columns
- Changed: `media_asset_refs` is not a table. Where a file is used is read from the fields that hold links whenever it's asked (always correct, small shop). Delete is a reversible hide, refused while anything uses it, so it needs no separate `media.delete` permission; the library is open to admins with `products` or `content`, each uploading only into their own folders (plus "library").

**Phase 4: Catalogue** (done 2026-12-08)
- [x] Migration `0010` (RLS on the new `product_relations`). Products gain a short description, brand (empty unless filled: never invented), specifications (label + value, up to 20) and `updated_at`, which every write path stamps (editor, quick edit, archive, bulk, import, media swap)
- [x] Hand-picked "you may also like" (up to 8) and "complete the set" (up to 2) per product; an empty slot keeps the automatic pick, and picks that aren't live are skipped on the shop
- [x] Completeness score (photo, every photo described in the media library, description of 40+ characters, short description, search title and description, an active option in stock), shown in the editor and as a list column and filter. The library description becomes each photo's alt text on the product page
- [x] Duplicate (a draft copy: "(copy)", `-copy` slug, `-C` SKUs, no stock; collections and reviews stay with the original); list filters (category with its sub-categories, tag, price range, stock in / low / out, completeness) and sorts (name, last updated, newest, price, stock); cards on phones; quick edit of status, prices and stock, with the same publish and archive permissions as the editor
- [x] Categories: one level of sub-categories (the parent must be top level; a category with sub-categories can't move under another or be deleted), an icon from a fixed list, a description (meta description and the fallback intro), drag-and-drop order with keyboard support and up/down buttons (`PUT /admin/categories/order`). A parent's page lists its sub-categories' products and links to them
- [x] Collections are hand-picked (drag to order) or rule-based (categories, tags, price range, in stock, added after, order, limit) with a live "what matches" preview; optional show-from / show-until times in India time, read when a page is served (no scheduler). Outside its window a collection is hidden from lists, its page and the collection filter
- [x] Bulk actions with a dry-run preview per product (make live, drafts, archive, bring back, featured on / off, add / remove a tag, move to a category, add to a hand-picked collection), each checked against the admin's permissions
- [x] CSV: export every option (sku, product, option, status, category, price, MRP, stock, active; formula cells defused); import updates only price, MRP, stock and active by SKU, shows every change and every row problem first, and applies nothing while any problem remains (one transaction, 2 MB)
- Changed: "attributes" (6.7) are the specifications list, since the brief gives no attribute keys; upsell has no slot on the shop, so it isn't offered. Collection landing content moves to Phase 5 (page builder). The "specifications" accordion title and other storefront labels become editable with the interface text block (Phase 9).

**Phase 5: Page builder**
- [x] Typed section registry (`packages/shared/src/sections.ts`): home is `{ sections: [{ id, type, visible, layout, props }] }`, one zod schema, launch defaults, label, group and per-page limit per type. A home page stored in the old shape is upgraded when read (`readHome`, no data migration); an invalid section is dropped instead of breaking the page
- [x] dnd-kit structure panel (drag, keyboard, up/down), add (grouped, limits enforced), duplicate, show/hide, remove; an inspector per type built from the field kit (`SectionEditors.tsx`, paths scoped with `ScopedDraft`); a failed save opens the first section with a problem and focuses its field
- [x] Undo / redo (buttons, Ctrl/⌘ Z outside text boxes; typing in one box is one step), autosave 3 s after the last change when the draft is valid, a copy of unsaved edits in the browser (offered back on the next visit, dropped once a newer draft is saved), the existing conflict banner on 409
- [x] New section types: split banner, promo image, product grid / carousel (newest, bestsellers, a collection, or a category / tag filter), category carousel (with icons), FAQ and trust badges (owner text only, hidden while empty), countdown (hidden before it has an end time and after it ends; the ticking numbers aren't announced), video hero (never autoplays, `preload="none"`, label required), bundles, testimonials (approved reviews only, first names, `GET /api/catalog/testimonials`)
- [x] Responsive overrides: phone picture and phone heading on banners, screens (all / computers / phones; the hero always shows, it holds the h1), extra space above; backgrounds from approved tokens only (deep rose carries paper text). With no visible hero the page keeps one hidden h1
- [x] Mobile editor flow: list, then one section's form, with "all sections" to go back
- Changed: videos may now be uploaded to the content folder (video hero). The live preview step of the mobile flow comes with the preview route (Phase 6). The home page already renders from the sections (part of Phase 6); collection landing content stays in Phase 6. Storefront labels inside sections (countdown units, star counts) join the interface text block (Phase 9).

**Phase 6: Storefront integration**
- [x] Draft preview at `/api/admin/preview/home` and `/api/admin/preview/collection?slug=…` (under `/api/admin` because the admin cookie is scoped to that path; static routes, because Next.js applies the `/api` proxy rewrite before dynamic routes). The admin cookie is checked with the API on every render (content permission for home, products for a landing); `noindex`, `no-store`; only these paths may be framed (`frame-ancestors 'self'`, `SAMEORIGIN`), every other page stays `DENY`. The admin pages allow same-site frames (`frame-src 'self'`)
- [x] Live preview in the builder: computer / tablet / phone widths, scaled to fit; unsaved edits go by `postMessage` (origin and sender checked both ways) and the frame re-renders them on the server with the shop's own renderers (a server action, signed-in admins only; a section still being filled in is left out). A click on a section opens it in the builder; the open section is outlined and scrolled to. Links and forms inside the preview do nothing. From 1280 px the preview sits between the list and the form; below, it opens in its own dialog (the phone flow's preview step)
- [x] Home rendered from the sections (Phase 5) through one shared `SectionList`; each section sits in its own error boundary (`SectionBoundary` inside `Suspense`), so a section that fails is left out and the page still renders
- [x] Parity test: the preview and the shop give the same sections with the same text, and the hero matches pixel for pixel within anti-aliasing (under 1% of pixels differ, same size)
- [x] Collection landing sections: `collections.landing` (migration `0011`), split banner, promo image, video hero, countdown, product grid, category carousel, bundles, trust badges, testimonials and FAQ (no hero: the page has its own h1 and products), up to 12, between the collection's heading and its products. Edited at `/admin/collections/[id]/landing` with the same builder and preview; saving is live, like every catalogue edit (no autosave)
- [x] Per-tag refresh: a collection page is tagged `collection:<slug>`; saving its landing refreshes only that tag (`POST /api/admin/storefront-refresh { tags }`, which accepts only `collection:` tags). Website content stays one tag (`/api/content` is one request), so `content:home` wasn't needed
- Changed: the preview path is `/api/admin/preview/*` instead of `/preview/[key]` (cookie scope, see above).

**Phase 7: Publishing workflows** (done 2026-12-08)
- [x] Review (decision 13.3): an admin without `content.publish` saves the draft and asks for a review (optional note); a publisher publishes it (the approval) or sends it back with a required note. Publishing, scheduling or discarding closes the request; it can be withdrawn. State lives on the document (`review_*` columns, migration `0012`); the history of requests is the audit log (`content.submit`, `content.request_changes`, `content.withdraw`)
- [x] Publish checklist (`GET /admin/content/:key/preflight`): fits the form, something new, own Cloudinary only (all three block publishing); warnings for countdowns that have ended and for scheduled publishes still waiting; the open review request; plus "what changes on the shop", a field-by-field diff (`contentDiff`, sections matched by id, moves shown as an order change). The publish button saves, then opens it; the history note moved into it
- [x] History: "what changed" per revision (against the one before; #1 against the launch text), "scheduled" marked, preview of an old home page version (`/api/admin/preview/home?revision=N`)
- [x] Schedules (`cms_schedules`, RLS): the draft is copied in when scheduled (later edits don't change it), India time picker, 1 minute to 1 year ahead, up to 10 waiting per block, idempotent, cancel. Read-time window: `GET /api/content` serves a due schedule before any sweep. The sweep (every minute and at start, plus `POST /api/internal/run-schedules` signed with `INTERNAL_API_SECRET`) claims due rows `FOR UPDATE SKIP LOCKED`, one transaction each; a schedule older than the live revision is skipped (a later publish wins), one that no longer fits fails at once, a database error retries up to 5 times. Failures show in the editor, the overview and the dashboard and are audited (`content.schedule_run`, `content.schedule_failed`)
- [x] Storefront refresh: after every publish the API calls the storefront's `POST /api/internal/storefront-refresh` (signed), and records pending / done / failed with the reason on the block; the editor shows a failure with "retry" (`POST /admin/content/refresh-storefront`), the sweep retries up to 5 times, and the shop's content cache is now 60 s, so it catches up regardless. The browser no longer refreshes content itself
- [x] Cron wake-up: `GET /api/cron/run-schedules` on the storefront (`Authorization: Bearer CRON_SECRET`) forwards to the API
- Changed: `content_reviews` is not a table (current state on the document, history in the audit log). Scheduling needs `content.publish` (no separate `content.schedule` permission: scheduling is publishing later). "Unpublish at" comes with campaigns (Phase 8), which own time windows.

**Phase 8: Campaigns**
- [ ] Campaign + placements + priority/conflict validation, coupon link (display only), calendar (month/list, IST)
- [ ] Expiry fallback e2e using a controllable clock (`now` is already injectable in `createApp`)

**Phase 9: Global website**
- [ ] Navigation, announcement, footer, SEO and store-facts blocks moved into the draft/publish flow (schemas unchanged)
- [ ] Static pages: create any page (`/pages/[slug]`), structured rich text, FAQ page; policies keep their slugs
- [ ] Link checker (internal paths against `lib/routes.ts` + known slugs)

**Phase 10: Production readiness**
- [ ] Security tests (2.x list above + uploads + rich text), axe at all 8 widths, performance budget check
- [ ] Docs: architecture, API, local dev, deploy (Render + Vercel + cron), **owner's manual** (how to change a banner, schedule a campaign, restore a version, add an employee)

Analytics (brief §27) is attached to Phase 8 once decision 11.6 is made.

---

## 13. Owner decisions (2026-12-07)

1. **Team:** keep the cap of 3 active admins. Finer permissions and role presets are adopted (6.8). Existing permission names stay as they are; finer ones are added as each feature ships, so a permission checkbox never exists before the feature it controls.
2. **Returns, refunds, shipping and payments screens are wanted.** The owner will supply how each one works. They become their own phase once that spec arrives. Nothing is built from guesses (rule 8) and no placeholder screens are shown (rule 7).
3. **Approvals:** as recommended. Anyone with the publish permission publishes directly; others submit for review.
4. **Dependencies:** as recommended (dnd-kit only, admin-only).
5. **Scheduling:** as recommended (read-time windows + sweeper + Vercel Cron wake-up).
6. **Analytics:** as recommended (GA4 events + daily aggregated counters in Postgres, no personal data, no cookies).
7. **Interface wording is managed from the admin too** (overrides the recommendation). An "interface text" content block covers the storefront's visible wording (bag, checkout, account, filters, empty states, errors), each string with its launch default. Planned for Phase 9.
8. **Testimonials:** approved reviews only (as recommended).
9. **Sub-categories:** one level, tag-based styles keep working (as recommended).
10. **Old content tables:** approved to drop. `site_content` / `site_content_versions` are dropped in Phase 2 once their rows are copied into the new tables. The owner will enter fresh content after the build.
