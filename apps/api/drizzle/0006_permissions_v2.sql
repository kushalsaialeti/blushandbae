-- Finer admin permissions (owner decision 2026-12-07). Review moderation, publishing products and
-- archiving products used to come with "products"; they are now separate permissions. Every admin
-- who had "products" keeps exactly the access they had. Data only: no schema change. Safe to re-run.
UPDATE "users"
SET "permissions" = (
  SELECT jsonb_agg(DISTINCT p ORDER BY p)
  FROM jsonb_array_elements_text("permissions" || '["products.publish","products.archive","reviews"]'::jsonb) AS p
)
WHERE "role" = 'admin' AND "permissions" ? 'products';
