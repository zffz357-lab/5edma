-- Independent banner activation for marriage requests
ALTER TABLE public.marriage_requests
  ADD COLUMN IF NOT EXISTS banner_enabled boolean NOT NULL DEFAULT false;

-- Preserve previously configured banners that have not expired.
UPDATE public.marriage_requests
SET banner_enabled = true
WHERE banner_mode IN ('static','carousel')
  AND (banner_until IS NULL OR banner_until > now());
