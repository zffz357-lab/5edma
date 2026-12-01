-- 5EDMA: isolated marriage membership and VIP foundation
-- Does not modify existing application, craftsmen, or admin data.

create extension if not exists pgcrypto;

-- Admin check uses the existing 5EDMA admin_users table.
create or replace function public.is_5edma_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.admin_users
    where user_id = auth.uid()
  );
$$;

revoke all on function public.is_5edma_admin() from public;
grant execute on function public.is_5edma_admin() to authenticated;

-- Member accounts and manual approval.
create table if not exists public.marriage_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  phone text not null unique,
  gender text not null check (gender in ('male', 'female')),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'suspended')),
  vip_women_access boolean not null default false,
  vip_men_access boolean not null default false,
  admin_note text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

-- Packages are configured by the administrator, not hardcoded in the app.
-- audience = male viewers or female viewers.
create table if not exists public.marriage_vip_packages (
  id uuid primary key default gen_random_uuid(),
  audience text not null check (audience in ('male', 'female')),
  name text not null,
  duration_days integer not null check (duration_days > 0),
  price numeric(12,2) not null default 0 check (price >= 0),
  currency text not null default 'SYP',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Subscription dates and payment status are controlled by the administrator.
create table if not exists public.marriage_vip_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.marriage_members(user_id) on delete cascade,
  package_id uuid references public.marriage_vip_packages(id) on delete set null,
  audience text not null check (audience in ('male', 'female')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  payment_status text not null default 'pending'
    check (payment_status in ('pending', 'paid', 'waived', 'cancelled')),
  active boolean not null default true,
  admin_note text,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

create index if not exists marriage_members_status_idx
  on public.marriage_members(status);

create index if not exists marriage_subscriptions_user_dates_idx
  on public.marriage_vip_subscriptions(user_id, starts_at, ends_at);

create index if not exists marriage_subscriptions_active_idx
  on public.marriage_vip_subscriptions(audience, active, payment_status, ends_at);

-- Effective VIP access requires approval, the administrator's access flag,
-- a paid/waived subscription, and a subscription within its date range.
create or replace function public.marriage_can_view_vip(p_audience text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce((
    select
      m.status = 'approved'
      and (
        (p_audience = 'male' and m.gender = 'male' and m.vip_women_access)
        or
        (p_audience = 'female' and m.gender = 'female' and m.vip_men_access)
      )
      and exists (
        select 1
        from public.marriage_vip_subscriptions s
        where s.user_id = m.user_id
          and s.audience = p_audience
          and s.active = true
          and s.payment_status in ('paid', 'waived')
          and now() >= s.starts_at
          and now() < s.ends_at
      )
    from public.marriage_members m
    where m.user_id = auth.uid()
  ), false);
$$;

revoke all on function public.marriage_can_view_vip(text) from public;
grant execute on function public.marriage_can_view_vip(text) to authenticated;

-- Enable row-level security on all new tables.
alter table public.marriage_members enable row level security;
alter table public.marriage_vip_packages enable row level security;
alter table public.marriage_vip_subscriptions enable row level security;

-- Members can only register their own pending account.
drop policy if exists marriage_members_insert_own on public.marriage_members;
create policy marriage_members_insert_own
on public.marriage_members
for insert to authenticated
with check (
  user_id = auth.uid()
  and status = 'pending'
  and vip_women_access = false
  and vip_men_access = false
);

-- Members can read their own status; admins can read all members.
drop policy if exists marriage_members_read_own_or_admin on public.marriage_members;
create policy marriage_members_read_own_or_admin
on public.marriage_members
for select to authenticated
using (user_id = auth.uid() or public.is_5edma_admin());

-- Only administrators can change member status, gender, or VIP permissions.
drop policy if exists marriage_members_admin_update on public.marriage_members;
create policy marriage_members_admin_update
on public.marriage_members
for update to authenticated
using (public.is_5edma_admin())
with check (public.is_5edma_admin());

drop policy if exists marriage_members_admin_delete on public.marriage_members;
create policy marriage_members_admin_delete
on public.marriage_members
for delete to authenticated
using (public.is_5edma_admin());

-- Approved members can view active package offers; admins manage packages.
drop policy if exists marriage_packages_read on public.marriage_vip_packages;
create policy marriage_packages_read
on public.marriage_vip_packages
for select to authenticated
using (
  public.is_5edma_admin()
  or (
    active = true
    and exists (
      select 1 from public.marriage_members m
      where m.user_id = auth.uid() and m.status = 'approved'
    )
  )
);

drop policy if exists marriage_packages_admin_manage on public.marriage_vip_packages;
create policy marriage_packages_admin_manage
on public.marriage_vip_packages
for all to authenticated
using (public.is_5edma_admin())
with check (public.is_5edma_admin());

-- Members can see their own subscriptions; only admins can manage them.
drop policy if exists marriage_subscriptions_read_own_or_admin on public.marriage_vip_subscriptions;
create policy marriage_subscriptions_read_own_or_admin
on public.marriage_vip_subscriptions
for select to authenticated
using (user_id = auth.uid() or public.is_5edma_admin());

drop policy if exists marriage_subscriptions_admin_manage on public.marriage_vip_subscriptions;
create policy marriage_subscriptions_admin_manage
on public.marriage_vip_subscriptions
for all to authenticated
using (public.is_5edma_admin())
with check (public.is_5edma_admin());

grant select, insert, update, delete
on public.marriage_members,
   public.marriage_vip_packages,
   public.marriage_vip_subscriptions
to authenticated;

