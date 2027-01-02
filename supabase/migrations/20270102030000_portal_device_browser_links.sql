create table if not exists public.portal_device_links (
  device_hash text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.portal_device_links enable row level security;
revoke all on public.portal_device_links from anon, authenticated;

insert into public.portal_device_links(device_hash,user_id)
select device_hash,user_id
from public.portal_profiles
where device_hash is not null
on conflict (device_hash) do nothing;
