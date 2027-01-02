create table if not exists public.portal_donations (
 id uuid primary key default gen_random_uuid(),
 donor_name text,
 amount numeric(14,2) not null check (amount > 0 and amount <= 10000000),
 currency text not null check (currency in ('SYP_NEW','USD')),
 payment_reference text,
 proof_path text,
 status text not null default 'pending' check (status in ('pending','received','rejected')),
 admin_note text,
 created_at timestamptz not null default now(),
 reviewed_at timestamptz
);
create unique index if not exists portal_donations_payment_reference_unique
 on public.portal_donations (lower(regexp_replace(payment_reference, '\\s+', '', 'g')))
 where payment_reference is not null and length(trim(payment_reference)) > 0;
alter table public.portal_donations enable row level security;
revoke all on public.portal_donations from anon, authenticated;
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('portal-donation-proofs','portal-donation-proofs',false,5242880,array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=false,file_size_limit=5242880,allowed_mime_types=array['image/jpeg','image/png','image/webp'];
