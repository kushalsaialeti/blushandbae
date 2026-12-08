CREATE TABLE "cms_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"schema_version" integer NOT NULL,
	"draft" jsonb NOT NULL,
	"draft_rev" integer DEFAULT 1 NOT NULL,
	"draft_updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"draft_updated_by" uuid,
	"draft_updated_by_email" text,
	"published_revision_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cms_documents_draft_rev_positive" CHECK ("cms_documents"."draft_rev" >= 1)
);
--> statement-breakpoint
CREATE TABLE "cms_revisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"schema_version" integer NOT NULL,
	"data" jsonb NOT NULL,
	"summary" text DEFAULT '' NOT NULL,
	"source" text NOT NULL,
	"actor_id" uuid,
	"actor_email" text,
	"idempotency_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cms_revisions_number_positive" CHECK ("cms_revisions"."number" >= 1),
	CONSTRAINT "cms_revisions_source_valid" CHECK ("cms_revisions"."source" in ('publish', 'migration'))
);
--> statement-breakpoint
ALTER TABLE "cms_documents" ADD CONSTRAINT "cms_documents_draft_updated_by_users_id_fk" FOREIGN KEY ("draft_updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms_documents" ADD CONSTRAINT "cms_documents_published_revision_id_cms_revisions_id_fk" FOREIGN KEY ("published_revision_id") REFERENCES "public"."cms_revisions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms_revisions" ADD CONSTRAINT "cms_revisions_document_id_cms_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."cms_documents"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms_revisions" ADD CONSTRAINT "cms_revisions_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cms_documents_key_unique" ON "cms_documents" USING btree ("key");--> statement-breakpoint
CREATE UNIQUE INDEX "cms_revisions_document_number_unique" ON "cms_revisions" USING btree ("document_id","number");--> statement-breakpoint
CREATE UNIQUE INDEX "cms_revisions_idempotency_unique" ON "cms_revisions" USING btree ("idempotency_key");--> statement-breakpoint
-- Row-level security with no policies: Supabase's Data API sees nothing (see 0003).
ALTER TABLE "cms_documents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cms_revisions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- Copy the website content into drafts and revisions (owner decision 2026-12-07). Each saved block
-- becomes a document whose draft is today's live content.
INSERT INTO "cms_documents" ("key", "schema_version", "draft", "draft_rev", "draft_updated_at", "draft_updated_by", "draft_updated_by_email")
SELECT sc."key", 1, sc."data", 1, sc."updated_at", sc."updated_by", u."email"
FROM "site_content" sc
LEFT JOIN "users" u ON u."id" = sc."updated_by";--> statement-breakpoint
-- Its saved versions become its history, oldest first…
INSERT INTO "cms_revisions" ("document_id", "number", "schema_version", "data", "summary", "source", "actor_id", "actor_email", "created_at")
SELECT d."id",
       row_number() OVER (PARTITION BY d."id" ORDER BY v."created_at", v."id"),
       1, v."data", 'saved before drafts existed', 'migration', v."actor_id", v."actor_email", v."created_at"
FROM "site_content_versions" v
JOIN "cms_documents" d ON d."key" = v."key";--> statement-breakpoint
-- …and the live content is the newest revision, the one the shop shows.
INSERT INTO "cms_revisions" ("document_id", "number", "schema_version", "data", "summary", "source", "actor_id", "actor_email", "created_at")
SELECT d."id",
       COALESCE((SELECT max(r."number") FROM "cms_revisions" r WHERE r."document_id" = d."id"), 0) + 1,
       1, sc."data", 'live content when drafts were introduced', 'migration', sc."updated_by", u."email", sc."updated_at"
FROM "site_content" sc
JOIN "cms_documents" d ON d."key" = sc."key"
LEFT JOIN "users" u ON u."id" = sc."updated_by";--> statement-breakpoint
UPDATE "cms_documents" d
SET "published_revision_id" = (
  SELECT r."id" FROM "cms_revisions" r WHERE r."document_id" = d."id" ORDER BY r."number" DESC LIMIT 1
);--> statement-breakpoint
-- Publishing is now its own permission; everyone who could edit content keeps publishing.
UPDATE "users"
SET "permissions" = (
  SELECT jsonb_agg(DISTINCT p ORDER BY p)
  FROM jsonb_array_elements_text("permissions" || '["content.publish"]'::jsonb) AS p
)
WHERE "role" = 'admin' AND "permissions" ? 'content';
