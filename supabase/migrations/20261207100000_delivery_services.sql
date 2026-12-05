create table if not exists public.delivery_people (
 id uuid primary key default gen_random_uuid(),
 category text not null check (category in ('delivery','taxi','suzuki')),
 name text not null,
 job text,
 area text,
 age integer,
 phone text not null,
 description text,
 details jsonb not null default '{}'::jsonb,
 active boolean not null default true,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);

create table if not exists public.delivery_votes (
 id bigint generated always as identity primary key,
 person_id uuid not null references public.delivery_people(id) on delete cascade,
 visitor_hash text not null,
 stars integer check (stars between 1 and 5),
 reaction text check (reaction in ('like','dislike')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(person_id, visitor_hash)
);

alter table public.delivery_people enable row level security;
alter table public.delivery_votes enable row level security;

drop policy if exists "delivery public active read" on public.delivery_people;
create policy "delivery public active read" on public.delivery_people
 for select to anon, authenticated using (active = true or public.is_5edma_admin());

drop policy if exists "delivery admin all" on public.delivery_people;
create policy "delivery admin all" on public.delivery_people
 for all to authenticated using (public.is_5edma_admin()) with check (public.is_5edma_admin());

drop policy if exists "delivery votes admin read" on public.delivery_votes;
create policy "delivery votes admin read" on public.delivery_votes
 for select to authenticated using (public.is_5edma_admin());

create or replace function public.delivery_cast_vote(
 p_person_id uuid, p_visitor_key text, p_stars integer default null, p_reaction text default null
) returns void language plpgsql security definer set search_path=public as $$
begin
 if p_visitor_key is null or length(p_visitor_key)<10 then
   raise exception 'معرّف الزائر غير صالح';
 end if;
 if p_stars is not null and (p_stars<1 or p_stars>5) then
   raise exception 'التقييم يجب أن يكون من 1 إلى 5';
 end if;
 if p_reaction is not null and p_reaction not in ('like','dislike') then
   raise exception 'نوع الإعجاب غير صالح';
 end if;
 if p_stars is null and p_reaction is null then
   raise exception 'اختر تقييماً أو إعجاباً';
 end if;
 if not exists(select 1 from public.delivery_people where id=p_person_id and active=true) then
   raise exception 'البطاقة غير متاحة';
 end if;
 insert into public.delivery_votes(person_id,visitor_hash,stars,reaction)
 values(p_person_id,md5(p_visitor_key),p_stars,p_reaction)
 on conflict(person_id,visitor_hash) do update set
 stars=coalesce(excluded.stars,delivery_votes.stars),
 reaction=coalesce(excluded.reaction,delivery_votes.reaction),
 updated_at=now();
end $$;

create or replace function public.delivery_vote_summary(p_person_id uuid)
returns jsonb language sql security definer set search_path=public as $$
 select jsonb_build_object(
  'average',coalesce(round(avg(stars)::numeric,1),0),
  'count',count(stars),
  'likes',count(*) filter(where reaction='like'),
  'dislikes',count(*) filter(where reaction='dislike')
 )
 from public.delivery_votes where person_id=p_person_id
$$;

grant execute on function public.delivery_cast_vote(uuid,text,integer,text) to anon,authenticated;
grant execute on function public.delivery_vote_summary(uuid) to anon,authenticated;
grant select on public.delivery_people to anon,authenticated;
grant select,insert,update,delete on public.delivery_people to authenticated;
grant select on public.delivery_votes to authenticated;
