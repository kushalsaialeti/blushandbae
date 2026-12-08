-- Content studio Phase 6: landing page sections per collection (no new table, so no new RLS).
ALTER TABLE "collections" ADD COLUMN "landing" jsonb DEFAULT '{"sections":[]}'::jsonb NOT NULL;
