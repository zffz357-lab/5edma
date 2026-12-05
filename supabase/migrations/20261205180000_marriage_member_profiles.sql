create table if not exists public.marriage_member_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  nickname text not null check (char_length(nickname) between 2 and 24),
  avatar text not null,
  updated_at timestamptz not null default now()
);

alter table public.marriage_member_profiles enable row level security;

drop policy if exists marriage_profiles_read on public.marriage_member_profiles;
create policy marriage_profiles_read
on public.marriage_member_profiles
for select
to authenticated
using (
  public.is_5edma_admin()
  or exists (
    select 1 from public.marriage_members m
    where m.user_id = marriage_member_profiles.user_id
      and m.status = 'approved'
  )
);

drop policy if exists marriage_profiles_insert on public.marriage_member_profiles;
create policy marriage_profiles_insert
on public.marriage_member_profiles
for insert
to authenticated
with check (
  auth.uid() = user_id
  and exists (
    select 1 from public.marriage_members m
    where m.user_id = auth.uid()
      and m.status = 'approved'
      and (
        (m.gender = 'female' and avatar in ('👩🏻','👩🏼','👩🏽‍🦱','🧕🏻','🧕🏽'))
        or
        (m.gender = 'male' and avatar in ('👨🏻','👨🏽‍🦱','🧑🏻','🧔🏻','👨🏼'))
      )
  )
);

drop policy if exists marriage_profiles_update on public.marriage_member_profiles;
create policy marriage_profiles_update
on public.marriage_member_profiles
for update
to authenticated
using (auth.uid() = user_id)
with check (
  auth.uid() = user_id
  and exists (
    select 1 from public.marriage_members m
    where m.user_id = auth.uid()
      and m.status = 'approved'
      and (
        (m.gender = 'female' and avatar in ('👩🏻','👩🏼','👩🏽‍🦱','🧕🏻','🧕🏽'))
        or
        (m.gender = 'male' and avatar in ('👨🏻','👨🏽‍🦱','🧑🏻','🧔🏻','👨🏼'))
      )
  )
);
