-- Hosted Postgres such as Supabase also exposes the public schema through its own REST API.
-- Row level security with no policies closes that door: those API roles see nothing, while the
-- shop's API, which connects as the tables' owner, is not affected.
-- New tables: add `ALTER TABLE … ENABLE ROW LEVEL SECURITY;` in the migration that creates them.
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;
END $$;
