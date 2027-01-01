-- Portal member messaging, edit requests and featured Facebook links.
create table if not exists public.portal_conversations (
 id uuid primary key default gen_random_uuid(),
 request_id uuid references public.portal_requests(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 purpose text not null default 'request' check (purpose in ('request','support')),
 status text not null default 'open' check (status in ('open','closed')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create unique index if not exists portal_conversations_request_unique on public.portal_conversations(request_id) where request_id is not null;
create unique index if not exists portal_conversations_support_open_unique on public.portal_conversations(user_id) where purpose='support' and status='open';
create index if not exists portal_conversations_user_updated on public.portal_conversations(user_id,updated_at desc);
create table if not exists public.portal_messages (
 id bigint generated always as identity primary key,
 conversation_id uuid not null references public.portal_conversations(id) on delete cascade,
 sender_user_id uuid not null references auth.users(id) on delete cascade,
 sender_role text not null check(sender_role in ('admin','member')),
 body text not null check(length(trim(body)) between 1 and 4000),
 created_at timestamptz not null default now(),
 read_at timestamptz
);
create index if not exists portal_messages_conversation_created on public.portal_messages(conversation_id,created_at);
create table if not exists public.portal_edit_requests (
 id uuid primary key default gen_random_uuid(),
 request_id uuid not null references public.portal_requests(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 requested_changes text not null check(length(trim(requested_changes)) between 3 and 3000),
 reason text not null check(length(trim(reason)) between 3 and 1500),
 status text not null default 'pending' check(status in ('pending','approved','rejected')),
 admin_note text,
 reviewed_by uuid references auth.users(id),
 reviewed_at timestamptz,
 created_at timestamptz not null default now()
);
create index if not exists portal_edit_requests_status_created on public.portal_edit_requests(status,created_at desc);
create table if not exists public.portal_featured_posts (
 slot smallint primary key check(slot between 1 and 5),
 title text not null default '',
 post_url text not null default '',
 active boolean not null default false,
 updated_at timestamptz not null default now()
);
insert into public.portal_featured_posts(slot,title,post_url,active) values
 (1,'','',false),(2,'','',false),(3,'','',false),(4,'','',false),(5,'','',false)
on conflict(slot) do nothing;
create table if not exists public.portal_public_settings (
 setting_key text primary key,
 setting_value text not null default '',
 updated_at timestamptz not null default now()
);
insert into public.portal_public_settings(setting_key,setting_value) values('facebook_page_url','') on conflict(setting_key) do nothing;
alter table public.portal_conversations enable row level security;
alter table public.portal_messages enable row level security;
alter table public.portal_edit_requests enable row level security;
alter table public.portal_featured_posts enable row level security;
alter table public.portal_public_settings enable row level security;
revoke all on public.portal_conversations,public.portal_messages,public.portal_edit_requests,public.portal_featured_posts,public.portal_public_settings from anon,authenticated;
grant all on public.portal_conversations,public.portal_messages,public.portal_edit_requests,public.portal_featured_posts,public.portal_public_settings to service_role;
grant usage,select on sequence public.portal_messages_id_seq to service_role;
