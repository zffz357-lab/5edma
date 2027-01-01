alter table public.portal_requests
  add column if not exists publish_delay_value integer,
  add column if not exists publish_delay_unit text,
  add column if not exists publish_at timestamptz;

alter table public.portal_requests
  drop constraint if exists portal_requests_publish_delay_value_check;
alter table public.portal_requests
  add constraint portal_requests_publish_delay_value_check
  check (publish_delay_value is null or publish_delay_value between 1 and 365);

alter table public.portal_requests
  drop constraint if exists portal_requests_publish_delay_unit_check;
alter table public.portal_requests
  add constraint portal_requests_publish_delay_unit_check
  check (publish_delay_unit is null or publish_delay_unit in ('minutes', 'hours', 'days'));
