alter table public.marketplace_ads
 add column if not exists expires_at timestamptz;

update public.marketplace_ads
 set expires_at=created_at + interval '30 days'
 where expires_at is null;

alter table public.marketplace_ads
 alter column expires_at set default (now() + interval '30 days');

create index if not exists marketplace_ads_expiry_idx
 on public.marketplace_ads(expires_at);

-- الإعلانات المنتهية لا تظهر للزوار
drop policy if exists market_public_ads on public.marketplace_ads;
create policy market_public_ads on public.marketplace_ads
 for select to anon,authenticated
 using (
  (status in ('approved','sold') and expires_at > now())
  or public.is_5edma_admin()
 );

create or replace function public.market_get_contact(p_id uuid)
returns text language plpgsql security definer
set search_path=public,pg_temp
as $$
declare v_phone text;
begin
 select c.phone into v_phone
 from public.marketplace_contacts c
 join public.marketplace_ads a on a.id=c.ad_id
 where a.id=p_id
 and a.status in ('approved','sold')
 and a.expires_at > now();

 if v_phone is null then raise exception 'الإعلان منتهي أو بيانات التواصل غير متاحة'; end if;
 return v_phone;
end $$;

-- تحديث حد الملف الواحد إلى 1 ميغابايت
update storage.buckets
 set file_size_limit=1048576,
     allowed_mime_types=array['image/jpeg']
 where id='marketplace-images';

-- السماح للمدير بقراءة ملفات التخزين وحذفها من خلال لوحة الإدارة
drop policy if exists market_admin_storage_read on storage.objects;
create policy market_admin_storage_read on storage.objects
 for select to authenticated
 using(bucket_id='marketplace-images' and public.is_5edma_admin());

drop policy if exists market_admin_storage_delete on storage.objects;
create policy market_admin_storage_delete on storage.objects
 for delete to authenticated
 using(bucket_id='marketplace-images' and public.is_5edma_admin());

-- التجديد يعيد مدة الإعلان 30 يوماً، لصاحب الإعلان فقط
create or replace function public.market_renew_ad(p_key text,p_id uuid)
returns boolean language plpgsql security definer
set search_path=public,extensions,pg_temp
as $$
begin
 update public.marketplace_ads
 set expires_at=now()+interval '30 days',
     updated_at=now(),
     status=case when status='sold' then 'sold' else 'pending' end
 where id=p_id
 and owner_key_hash=public.market_key_hash(p_key);

 if not found then raise exception 'الإعلان غير تابع لهذا الرمز'; end if;
 return true;
end $$;

grant execute on function public.market_renew_ad(text,uuid) to anon,authenticated;
