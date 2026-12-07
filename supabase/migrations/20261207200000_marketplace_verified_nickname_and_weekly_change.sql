alter table public.marketplace_ads
  add column if not exists owner_nickname text;

alter table public.marketplace_profiles
  add column if not exists nickname_updated_at timestamptz;

create or replace function public.marketplace_ads_sync_owner_nickname()
returns trigger language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if new.owner_user_id is null then
    new.owner_nickname := null;
  else
    select p.nickname into new.owner_nickname
    from public.marketplace_profiles p
    where p.user_id = new.owner_user_id and p.is_verified = true;
  end if;
  return new;
end;
$$;

drop trigger if exists marketplace_ads_owner_nickname_trigger on public.marketplace_ads;
create trigger marketplace_ads_owner_nickname_trigger
before insert or update of owner_user_id on public.marketplace_ads
for each row execute function public.marketplace_ads_sync_owner_nickname();

update public.marketplace_ads a
set owner_nickname = p.nickname
from public.marketplace_profiles p
where a.owner_user_id = p.user_id and a.owner_verified = true;

create or replace function public.marketplace_profiles_sync_ad_nickname()
returns trigger language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if new.nickname is distinct from old.nickname then
    update public.marketplace_ads
    set owner_nickname = new.nickname
    where owner_user_id = new.user_id;
  end if;
  return new;
end;
$$;

drop trigger if exists marketplace_profiles_nickname_ads_trigger on public.marketplace_profiles;
create trigger marketplace_profiles_nickname_ads_trigger
after update of nickname on public.marketplace_profiles
for each row execute function public.marketplace_profiles_sync_ad_nickname();

create or replace function public.market_member_update_nickname(p_nickname text)
returns boolean language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_nickname text := trim(coalesce(p_nickname, ''));
  v_uid uuid := auth.uid();
  v_updated integer;
begin
  if v_uid is null then raise exception 'سجّل الدخول أولاً'; end if;
  if char_length(v_nickname) < 2 or char_length(v_nickname) > 30 then
    raise exception 'الاسم المستعار يجب أن يكون بين حرفين و30 حرفاً';
  end if;

  update public.marketplace_profiles
  set nickname = v_nickname, nickname_updated_at = now()
  where user_id = v_uid and is_verified = true
    and (nickname_updated_at is null or nickname_updated_at <= now() - interval '7 days');

  get diagnostics v_updated = row_count;

  if v_updated = 0 then
    if not exists (
      select 1 from public.marketplace_profiles
      where user_id = v_uid and is_verified = true
    ) then raise exception 'هذا الحساب غير موثّق في سوق المستعمل'; end if;
    raise exception 'يمكنك تغيير الاسم المستعار مرة واحدة كل 7 أيام';
  end if;

  return true;
end;
$$;

revoke all on function public.market_member_update_nickname(text) from public, anon;
grant execute on function public.market_member_update_nickname(text) to authenticated;
