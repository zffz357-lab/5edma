alter table public.portal_requests
  add column if not exists name_visibility text not null default 'named',
  add column if not exists display_name text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'portal_requests_name_visibility_check'
      and conrelid = 'public.portal_requests'::regclass
  ) then
    alter table public.portal_requests
      add constraint portal_requests_name_visibility_check
      check (name_visibility in ('named', 'anonymous'));
  end if;
end $$;
