create extension if not exists pgcrypto with schema extensions;

create table if not exists public.marketplace_ads (
 id uuid primary key default gen_random_uuid(),
 owner_key_hash text not null,
 title text not null,
 description text not null,
 condition text not null check (condition in ('new','used')),
 price numeric(14,2) not null default 0,
 currency text not null default 'ل.س',
 location text not null,
 advertiser_type text not null check (advertiser_type in ('personal','shop','marketing')),
 business_name text,
 images text[] not null default '{}',
 status text not null default 'pending'
   check (status in ('pending','needs_edit','approved','rejected','sold')),
 admin_note text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);

create table if not exists public.marketplace_contacts (
 ad_id uuid primary key references public.marketplace_ads(id) on delete cascade,
 phone text not null
);

create table if not exists public.marketplace_likes (
 ad_id uuid references public.marketplace_ads(id) on delete cascade,
 visitor_hash text not null,
 created_at timestamptz not null default now(),
 primary key(ad_id,visitor_hash)
);

create table if not exists public.marketplace_comments (
 id uuid primary key default gen_random_uuid(),
 ad_id uuid references public.marketplace_ads(id) on delete cascade,
 visitor_hash text not null,
 display_name text not null default 'زائر',
 body text not null,
 created_at timestamptz not null default now()
);

create table if not exists public.marketplace_messages (
 id uuid primary key default gen_random_uuid(),
 ad_id uuid references public.marketplace_ads(id) on delete cascade,
 owner_key_hash text not null,
 sender text not null check(sender in ('admin','owner')),
 body text not null,
 created_at timestamptz not null default now()
);

alter table public.marketplace_ads enable row level security;
alter table public.marketplace_contacts enable row level security;
alter table public.marketplace_likes enable row level security;
alter table public.marketplace_comments enable row level security;
alter table public.marketplace_messages enable row level security;

drop policy if exists market_public_ads on public.marketplace_ads;
create policy market_public_ads on public.marketplace_ads
 for select to anon, authenticated
 using (status in ('approved','sold') or public.is_5edma_admin());

drop policy if exists market_admin_all_ads on public.marketplace_ads;
create policy market_admin_all_ads on public.marketplace_ads
 for all to authenticated
 using (public.is_5edma_admin())
 with check (public.is_5edma_admin());

drop policy if exists market_public_likes_read on public.marketplace_likes;
create policy market_public_likes_read on public.marketplace_likes
 for select to anon, authenticated using (true);

drop policy if exists market_public_comments_read on public.marketplace_comments;
create policy market_public_comments_read on public.marketplace_comments
 for select to anon, authenticated using (
  exists(select 1 from public.marketplace_ads a
   where a.id=ad_id and a.status in ('approved','sold'))
 );

drop policy if exists market_admin_messages on public.marketplace_messages;
create policy market_admin_messages on public.marketplace_messages
 for all to authenticated
 using(public.is_5edma_admin())
 with check(public.is_5edma_admin());

create or replace function public.market_key_hash(p_key text)
returns text language sql immutable security definer
set search_path=public,extensions,pg_temp
as $$
 select encode(extensions.digest(convert_to(coalesce(p_key,''),'UTF8'),'sha256'),'hex');
$$;

create or replace function public.market_submit_ad(
 p_key text,p_title text,p_description text,p_condition text,
 p_price numeric,p_currency text,p_location text,p_type text,
 p_business text,p_phone text,p_images text[]
) returns uuid language plpgsql security definer
set search_path=public,extensions,pg_temp
as $$
declare v_id uuid;
begin
 if length(coalesce(p_key,'')) < 20 then raise exception 'رمز الزائر غير صالح'; end if;
 if length(trim(coalesce(p_title,''))) < 3 then raise exception 'اكتب عنواناً واضحاً'; end if;
 if length(trim(coalesce(p_description,''))) < 8 then raise exception 'الوصف قصير جداً'; end if;
 if p_condition not in ('new','used') then raise exception 'حالة المنتج غير صحيحة'; end if;
 if p_type not in ('personal','shop','marketing') then raise exception 'نوع المعلن غير صحيح'; end if;
 if length(trim(coalesce(p_phone,''))) < 7 then raise exception 'رقم التواصل غير صحيح'; end if;
 if coalesce(array_length(p_images,1),0) > 8 then raise exception 'الحد الأقصى 8 صور'; end if;

 insert into public.marketplace_ads(
  owner_key_hash,title,description,condition,price,currency,location,
  advertiser_type,business_name,images,status
 ) values (
  public.market_key_hash(p_key),trim(p_title),trim(p_description),p_condition,
  greatest(coalesce(p_price,0),0),coalesce(nullif(p_currency,''),'ل.س'),
  trim(p_location),p_type,nullif(trim(coalesce(p_business,'')),''),
  coalesce(p_images,'{}'),'pending'
 ) returning id into v_id;

 insert into public.marketplace_contacts(ad_id,phone) values(v_id,trim(p_phone));
 return v_id;
end $$;

create or replace function public.market_my_ads(p_key text)
returns table(
 id uuid,title text,description text,condition text,price numeric,currency text,
 location text,advertiser_type text,business_name text,images text[],
 status text,admin_note text,created_at timestamptz
) language sql security definer
set search_path=public,extensions,pg_temp
as $$
 select a.id,a.title,a.description,a.condition,a.price,a.currency,a.location,
 a.advertiser_type,a.business_name,a.images,a.status,a.admin_note,a.created_at
 from public.marketplace_ads a
 where a.owner_key_hash=public.market_key_hash(p_key)
 order by a.created_at desc;
$$;

create or replace function public.market_update_ad(
 p_key text,p_id uuid,p_title text,p_description text,p_condition text,
 p_price numeric,p_currency text,p_location text,p_type text,
 p_business text,p_phone text,p_images text[]
) returns boolean language plpgsql security definer
set search_path=public,extensions,pg_temp
as $$
begin
 update public.marketplace_ads set
  title=trim(p_title),description=trim(p_description),condition=p_condition,
  price=greatest(coalesce(p_price,0),0),currency=p_currency,
  location=trim(p_location),advertiser_type=p_type,
  business_name=nullif(trim(coalesce(p_business,'')),''),
  images=coalesce(p_images,'{}'),status='pending',admin_note=null,updated_at=now()
 where id=p_id and owner_key_hash=public.market_key_hash(p_key)
 and status in ('pending','needs_edit');
 if not found then raise exception 'لا يمكن تعديل هذا الإعلان حالياً'; end if;
 update public.marketplace_contacts set phone=trim(p_phone) where ad_id=p_id;
 return true;
end $$;

create or replace function public.market_get_contact(p_id uuid)
returns text language plpgsql security definer
set search_path=public,pg_temp
as $$
declare v_phone text;
begin
 select c.phone into v_phone from public.marketplace_contacts c
 join public.marketplace_ads a on a.id=c.ad_id
 where a.id=p_id and a.status in ('approved','sold');
 if v_phone is null then raise exception 'بيانات التواصل غير متاحة'; end if;
 return v_phone;
end $$;

create or replace function public.market_toggle_like(p_id uuid,p_key text)
returns integer language plpgsql security definer
set search_path=public,extensions,pg_temp
as $$
declare v_hash text; v_count integer;
begin
 v_hash:=public.market_key_hash(p_key);
 if not exists(select 1 from public.marketplace_ads where id=p_id and status in ('approved','sold')) then
  raise exception 'الإعلان غير متاح';
 end if;
 if exists(select 1 from public.marketplace_likes where ad_id=p_id and visitor_hash=v_hash) then
  delete from public.marketplace_likes where ad_id=p_id and visitor_hash=v_hash;
 else
  insert into public.marketplace_likes(ad_id,visitor_hash) values(p_id,v_hash);
 end if;
 select count(*) into v_count from public.marketplace_likes where ad_id=p_id;
 return v_count;
end $$;

create or replace function public.market_add_comment(
 p_id uuid,p_key text,p_name text,p_body text
) returns uuid language plpgsql security definer
set search_path=public,extensions,pg_temp
as $$
declare v_id uuid;
begin
 if length(trim(coalesce(p_body,''))) < 2 or length(p_body)>700 then
  raise exception 'نص التعليق غير مناسب';
 end if;
 if not exists(select 1 from public.marketplace_ads where id=p_id and status in ('approved','sold')) then
  raise exception 'الإعلان غير متاح';
 end if;
 insert into public.marketplace_comments(ad_id,visitor_hash,display_name,body)
 values(p_id,public.market_key_hash(p_key),left(trim(coalesce(p_name,'زائر')),30),trim(p_body))
 returning id into v_id;
 return v_id;
end $$;

create or replace function public.market_send_message(
 p_key text,p_id uuid,p_sender text,p_body text
) returns uuid language plpgsql security definer
set search_path=public,extensions,pg_temp
as $$
declare v_hash text; v_id uuid;
begin
 v_hash:=public.market_key_hash(p_key);
 if p_sender='owner' and not exists(
  select 1 from public.marketplace_ads where id=p_id and owner_key_hash=v_hash
 ) then raise exception 'هذا الإعلان ليس تابعاً لك'; end if;
 if p_sender='admin' and not public.is_5edma_admin() then
  raise exception 'غير مصرح'; end if;
 if length(trim(coalesce(p_body,'')))<1 or length(p_body)>1500 then
  raise exception 'نص الرسالة غير صالح';
 end if;
 insert into public.marketplace_messages(ad_id,owner_key_hash,sender,body)
 values(p_id,v_hash,p_sender,trim(p_body)) returning id into v_id;
 return v_id;
end $$;

create or replace function public.market_get_messages(p_key text,p_id uuid)
returns table(id uuid,sender text,body text,created_at timestamptz)
language plpgsql security definer
set search_path=public,extensions,pg_temp
as $$
declare v_hash text;
begin
 v_hash:=public.market_key_hash(p_key);
 if not public.is_5edma_admin() and not exists(
  select 1 from public.marketplace_ads where id=p_id and owner_key_hash=v_hash
 ) then raise exception 'غير مصرح'; end if;
 return query select m.id,m.sender,m.body,m.created_at
 from public.marketplace_messages m where m.ad_id=p_id
 order by m.created_at;
end $$;

create or replace function public.market_admin_update(
 p_id uuid,p_status text,p_note text
) returns boolean language plpgsql security definer
set search_path=public,pg_temp
as $$
begin
 if not public.is_5edma_admin() then raise exception 'غير مصرح'; end if;
 if p_status not in ('pending','needs_edit','approved','rejected','sold') then
  raise exception 'حالة غير صحيحة';
 end if;
 update public.marketplace_ads set status=p_status,admin_note=nullif(trim(coalesce(p_note,'')),''),
 updated_at=now() where id=p_id;
 return found;
end $$;

grant execute on function public.market_submit_ad(text,text,text,text,numeric,text,text,text,text,text,text[]) to anon,authenticated;
grant execute on function public.market_my_ads(text) to anon,authenticated;
grant execute on function public.market_update_ad(text,uuid,text,text,text,numeric,text,text,text,text,text,text[]) to anon,authenticated;
grant execute on function public.market_get_contact(uuid) to anon,authenticated;
grant execute on function public.market_toggle_like(uuid,text) to anon,authenticated;
grant execute on function public.market_add_comment(uuid,text,text,text) to anon,authenticated;
grant execute on function public.market_send_message(text,uuid,text,text) to anon,authenticated;
grant execute on function public.market_get_messages(text,uuid) to anon,authenticated;
grant execute on function public.market_admin_update(uuid,text,text) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('marketplace-images','marketplace-images',true,6291456,
 array['image/jpeg','image/png','image/webp'])
on conflict(id) do nothing;

drop policy if exists market_images_public_read on storage.objects;
create policy market_images_public_read on storage.objects
 for select to anon,authenticated using(bucket_id='marketplace-images');

drop policy if exists market_images_public_upload on storage.objects;
create policy market_images_public_upload on storage.objects
 for insert to anon,authenticated with check(bucket_id='marketplace-images');
