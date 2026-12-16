-- Restrict marriage SECURITY DEFINER RPCs to the roles that need them.
-- The public pre-registration device availability check remains callable anonymously.
REVOKE ALL ON FUNCTION public.marriage_can_view_vip(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.marriage_can_view_vip(text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.marriage_claim_device(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.marriage_claim_device(text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.marriage_device_available(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.marriage_device_available(text) TO anon, authenticated, service_role;

-- This maintenance routine must never be callable by website visitors or normal members.
REVOKE ALL ON FUNCTION public.marriage_expire_items() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.marriage_expire_items() TO service_role;

REVOKE ALL ON FUNCTION public.marriage_record_request_view(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.marriage_record_request_view(uuid, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.marriage_request_like_count(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.marriage_request_like_count(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.marriage_request_like_details(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.marriage_request_like_details(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.marriage_request_private_stats(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.marriage_request_private_stats(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.marriage_toggle_like(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.marriage_toggle_like(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.marriage_user_liked_request(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.marriage_user_liked_request(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.marriage_viewer_can_access_request(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.marriage_viewer_can_access_request(uuid) TO authenticated, service_role;
