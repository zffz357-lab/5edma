ALTER TABLE public.marriage_requests
  ADD COLUMN IF NOT EXISTS weight_kg numeric(5,1),
  ADD COLUMN IF NOT EXISTS weight_mode text,
  ADD COLUMN IF NOT EXISTS height_cm numeric(5,1),
  ADD COLUMN IF NOT EXISTS height_mode text;

ALTER TABLE public.marriage_requests
  DROP CONSTRAINT IF EXISTS marriage_requests_weight_range_check,
  ADD CONSTRAINT marriage_requests_weight_range_check
    CHECK (
      (weight_kg IS NULL AND weight_mode IS NULL)
      OR (weight_kg BETWEEN 25 AND 350 AND weight_mode IN ('exact','approximate'))
    ),
  DROP CONSTRAINT IF EXISTS marriage_requests_height_range_check,
  ADD CONSTRAINT marriage_requests_height_range_check
    CHECK (
      (height_cm IS NULL AND height_mode IS NULL)
      OR (height_cm BETWEEN 100 AND 250 AND height_mode IN ('exact','approximate'))
    );
