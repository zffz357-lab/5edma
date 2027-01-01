alter table public.portal_requests add column if not exists origin_governorate text;
comment on column public.portal_requests.origin_governorate is 'The male applicant original Syrian governorate.';