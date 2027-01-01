ALTER TABLE public.portal_conversations
  ADD COLUMN IF NOT EXISTS request_reason text,
  ADD COLUMN IF NOT EXISTS admin_note text;

ALTER TABLE public.portal_conversations
  DROP CONSTRAINT IF EXISTS portal_conversations_status_check;

ALTER TABLE public.portal_conversations
  ADD CONSTRAINT portal_conversations_status_check
  CHECK (status IN ('pending','open','closed'));

CREATE UNIQUE INDEX IF NOT EXISTS portal_conversations_support_pending_unique
  ON public.portal_conversations(user_id)
  WHERE purpose='support' AND status='pending';
