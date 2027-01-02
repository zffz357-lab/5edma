alter table public.portal_conversations drop constraint if exists portal_conversations_purpose_check;
alter table public.portal_conversations add constraint portal_conversations_purpose_check check (purpose in ('request','support','direct'));
create unique index if not exists portal_conversations_direct_unique on public.portal_conversations (user_id) where purpose = 'direct' and user_id is not null;
