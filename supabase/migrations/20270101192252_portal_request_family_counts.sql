ALTER TABLE public.portal_requests
  ADD COLUMN IF NOT EXISTS wife_count smallint,
  ADD COLUMN IF NOT EXISTS children_count smallint;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'portal_requests_wife_count_range') THEN
    ALTER TABLE public.portal_requests
      ADD CONSTRAINT portal_requests_wife_count_range
      CHECK (wife_count IS NULL OR wife_count BETWEEN 1 AND 3);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'portal_requests_children_count_range') THEN
    ALTER TABLE public.portal_requests
      ADD CONSTRAINT portal_requests_children_count_range
      CHECK (children_count IS NULL OR children_count BETWEEN 1 AND 16);
  END IF;
END $$;
