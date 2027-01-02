insert into public.portal_public_settings (setting_key, setting_value, updated_at)
values
 ('standard_intake_paused','false',now()),
 ('vip_intake_paused','false',now())
on conflict (setting_key) do nothing;
