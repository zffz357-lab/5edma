create index if not exists portal_device_links_user_id_idx on public.portal_device_links(user_id);
create index if not exists portal_edit_requests_request_id_idx on public.portal_edit_requests(request_id);
create index if not exists portal_edit_requests_reviewed_by_idx on public.portal_edit_requests(reviewed_by);
create index if not exists portal_edit_requests_user_id_idx on public.portal_edit_requests(user_id);
create index if not exists portal_matches_created_by_idx on public.portal_matches(created_by);
create index if not exists portal_messages_sender_user_id_idx on public.portal_messages(sender_user_id);
