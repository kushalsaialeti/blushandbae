CREATE TABLE "media_assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"url" text NOT NULL,
	"public_id" text NOT NULL,
	"kind" text NOT NULL,
	"folder" text NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"alt" text DEFAULT '' NOT NULL,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"focal_x" integer,
	"focal_y" integer,
	"format" text,
	"bytes" integer,
	"width" integer,
	"height" integer,
	"source" text NOT NULL,
	"uploaded_by" uuid,
	"uploaded_by_email" text,
	"replaced_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "media_assets_kind_valid" CHECK ("media_assets"."kind" in ('image', 'video')),
	CONSTRAINT "media_assets_source_valid" CHECK ("media_assets"."source" in ('upload', 'found')),
	CONSTRAINT "media_assets_folder_valid" CHECK ("media_assets"."folder" in ('products', 'categories', 'collections', 'gift-boxes', 'content', 'library')),
	CONSTRAINT "media_assets_focal_valid" CHECK (("media_assets"."focal_x" is null and "media_assets"."focal_y" is null) or ("media_assets"."focal_x" between 0 and 100 and "media_assets"."focal_y" between 0 and 100))
);
--> statement-breakpoint
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_replaced_by_id_media_assets_id_fk" FOREIGN KEY ("replaced_by_id") REFERENCES "public"."media_assets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "media_assets_url_unique" ON "media_assets" USING btree ("url");--> statement-breakpoint
CREATE INDEX "media_assets_public_id_idx" ON "media_assets" USING btree ("public_id");--> statement-breakpoint
CREATE INDEX "media_assets_created_idx" ON "media_assets" USING btree ("created_at");--> statement-breakpoint
-- Row-level security with no policies: Supabase's Data API sees nothing (see 0003).
ALTER TABLE "media_assets" ENABLE ROW LEVEL SECURITY;
