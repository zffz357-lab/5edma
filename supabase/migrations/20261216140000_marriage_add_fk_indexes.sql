CREATE INDEX IF NOT EXISTS marriage_request_likes_user_id_idx
  ON public.marriage_request_likes (user_id);
CREATE INDEX IF NOT EXISTS marriage_vip_subscriptions_package_id_idx
  ON public.marriage_vip_subscriptions (package_id);