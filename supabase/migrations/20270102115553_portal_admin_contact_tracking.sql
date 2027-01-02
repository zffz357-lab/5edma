alter table public.portal_requests
  add column if not exists admin_contact_status text not null default 'not_contacted',
  add column if not exists admin_contact_notes text,
  add column if not exists admin_contact_updated_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.portal_requests'::regclass
      and conname = 'portal_requests_admin_contact_status_check'
  ) then
    alter table public.portal_requests
      add constraint portal_requests_admin_contact_status_check
      check (admin_contact_status in ('not_contacted','contacted','waiting_reply'));
  end if;
end $$;
