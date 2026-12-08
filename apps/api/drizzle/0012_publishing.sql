-- Content studio Phase 7: review requests, scheduled publishes and the storefront refresh status.
CREATE TABLE "cms_schedules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_id" uuid NOT NULL,
	"data" jsonb NOT NULL,
	"schema_version" integer NOT NULL,
	"summary" text DEFAULT '' NOT NULL,
	"run_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"revision_id" uuid,
	"idempotency_key" text NOT NULL,
	"created_by" uuid,
	"created_by_email" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"finished_by_email" text,
	CONSTRAINT "cms_schedules_status_valid" CHECK ("cms_schedules"."status" in ('pending', 'done', 'failed', 'cancelled')),
	CONSTRAINT "cms_schedules_attempts_valid" CHECK ("cms_schedules"."attempts" >= 0)
);
--> statement-breakpoint
ALTER TABLE "cms_revisions" DROP CONSTRAINT "cms_revisions_source_valid";--> statement-breakpoint
ALTER TABLE "cms_documents" ADD COLUMN "review_state" text;--> statement-breakpoint
ALTER TABLE "cms_documents" ADD COLUMN "review_note" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "cms_documents" ADD COLUMN "review_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "cms_documents" ADD COLUMN "review_by" uuid;--> statement-breakpoint
ALTER TABLE "cms_documents" ADD COLUMN "review_by_email" text;--> statement-breakpoint
ALTER TABLE "cms_documents" ADD COLUMN "refresh_state" text;--> statement-breakpoint
ALTER TABLE "cms_documents" ADD COLUMN "refresh_error" text;--> statement-breakpoint
ALTER TABLE "cms_documents" ADD COLUMN "refresh_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "cms_documents" ADD COLUMN "refresh_attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "cms_schedules" ADD CONSTRAINT "cms_schedules_document_id_cms_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."cms_documents"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms_schedules" ADD CONSTRAINT "cms_schedules_revision_id_cms_revisions_id_fk" FOREIGN KEY ("revision_id") REFERENCES "public"."cms_revisions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms_schedules" ADD CONSTRAINT "cms_schedules_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cms_schedules_idempotency_unique" ON "cms_schedules" USING btree ("idempotency_key");--> statement-breakpoint
CREATE INDEX "cms_schedules_due_idx" ON "cms_schedules" USING btree ("status","run_at");--> statement-breakpoint
CREATE INDEX "cms_schedules_document_idx" ON "cms_schedules" USING btree ("document_id");--> statement-breakpoint
ALTER TABLE "cms_documents" ADD CONSTRAINT "cms_documents_review_by_users_id_fk" FOREIGN KEY ("review_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms_documents" ADD CONSTRAINT "cms_documents_review_state_valid" CHECK ("cms_documents"."review_state" is null or "cms_documents"."review_state" in ('in_review', 'changes_requested'));--> statement-breakpoint
ALTER TABLE "cms_documents" ADD CONSTRAINT "cms_documents_refresh_state_valid" CHECK ("cms_documents"."refresh_state" is null or "cms_documents"."refresh_state" in ('pending', 'done', 'failed'));--> statement-breakpoint
ALTER TABLE "cms_revisions" ADD CONSTRAINT "cms_revisions_source_valid" CHECK ("cms_revisions"."source" in ('publish', 'migration', 'schedule'));--> statement-breakpoint
-- Row-level security with no policies: Supabase's Data API sees nothing (see 0003).
ALTER TABLE "cms_schedules" ENABLE ROW LEVEL SECURITY;
