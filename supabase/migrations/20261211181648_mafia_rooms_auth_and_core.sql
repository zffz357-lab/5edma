-- Mafia online core. Private roles are readable only by their owner.
create table if not exists public.mafia_rooms (
 id uuid primary key default gen_random_uuid(), code text not null unique,
 host_user_id uuid not null references auth.users(id) on delete cascade,
 status text not null default 'lobby' check(status in('lobby','playing','finished')),
 phase text not null default 'lobby' check(phase in('lobby','night','day','voting','finished')),
 round_no integer not null default 0, settings jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.mafia_room_players (
 id uuid primary key default gen_random_uuid(), room_id uuid not null references public.mafia_rooms(id) on delete cascade,
 user_id uuid references auth.users(id) on delete cascade, owner_user_id uuid not null references auth.users(id) on delete cascade,
 display_name text not null, is_bot boolean not null default false, seat_no integer not null, alive boolean not null default true,
 joined_at timestamptz not null default now(), unique(room_id,seat_no), unique(room_id,user_id)
);
create table if not exists public.mafia_private_roles (
 player_id uuid primary key references public.mafia_room_players(id) on delete cascade,
 room_id uuid not null references public.mafia_rooms(id) on delete cascade,
 owner_user_id uuid references auth.users(id) on delete cascade, role_name text not null,
 team text not null check(team in('town','mafia'))
);
create table if not exists public.mafia_room_messages (
 id bigint generated always as identity primary key, room_id uuid not null references public.mafia_rooms(id) on delete cascade,
 player_id uuid not null references public.mafia_room_players(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 body text not null check(char_length(body) between 1 and 700), round_no integer not null, created_at timestamptz not null default now()
);
create table if not exists public.mafia_room_votes (
 room_id uuid not null references public.mafia_rooms(id) on delete cascade,
 voter_player_id uuid not null references public.mafia_room_players(id) on delete cascade,
 target_player_id uuid not null references public.mafia_room_players(id) on delete cascade,
 round_no integer not null, created_at timestamptz not null default now(),
 primary key(room_id,voter_player_id,round_no)
);
alter table public.mafia_rooms enable row level security;
alter table public.mafia_room_players enable row level security;
alter table public.mafia_private_roles enable row level security;
alter table public.mafia_room_messages enable row level security;
alter table public.mafia_room_votes enable row level security;

create or replace function public.mafia_is_room_member(p_room_id uuid)
returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from public.mafia_room_players p where p.room_id=p_room_id and p.user_id=(select auth.uid()))
$$;
revoke all on function public.mafia_is_room_member(uuid) from anon,public;
grant execute on function public.mafia_is_room_member(uuid) to authenticated;

drop policy if exists "mafia room members can read rooms" on public.mafia_rooms;
create policy "mafia room members can read rooms" on public.mafia_rooms for select to authenticated using(public.mafia_is_room_member(mafia_rooms.id));
drop policy if exists "mafia room members can read players" on public.mafia_room_players;
create policy "mafia room members can read players" on public.mafia_room_players for select to authenticated using(public.mafia_is_room_member(mafia_room_players.room_id));
drop policy if exists "mafia players read own secret role" on public.mafia_private_roles;
create policy "mafia players read own secret role" on public.mafia_private_roles for select to authenticated using(owner_user_id=(select auth.uid()));
drop policy if exists "mafia room members read messages" on public.mafia_room_messages;
create policy "mafia room members read messages" on public.mafia_room_messages for select to authenticated using(public.mafia_is_room_member(mafia_room_messages.room_id));
drop policy if exists "mafia room members read votes" on public.mafia_room_votes;
create policy "mafia room members read votes" on public.mafia_room_votes for select to authenticated using(public.mafia_is_room_member(mafia_room_votes.room_id));

revoke all on table public.mafia_rooms,public.mafia_room_players,public.mafia_private_roles,public.mafia_room_messages,public.mafia_room_votes from anon,public;
grant select on table public.mafia_rooms,public.mafia_room_players,public.mafia_private_roles,public.mafia_room_messages,public.mafia_room_votes to authenticated;
revoke all on sequence public.mafia_room_messages_id_seq from anon,public;
grant usage,select on sequence public.mafia_room_messages_id_seq to authenticated;

create or replace function public.mafia_create_room(p_display_name text,p_settings jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_uid uuid:=auth.uid(); v_room public.mafia_rooms; v_player public.mafia_room_players; v_code text;
begin
 if v_uid is null then raise exception 'يجب تسجيل الدخول لإنشاء غرفة.'; end if;
 if char_length(trim(coalesce(p_display_name,''))) not between 2 and 24 then raise exception 'الاسم يجب أن يكون بين حرفين و24 حرفاً.'; end if;
 loop v_code:=upper(substr(encode(gen_random_bytes(6),'hex'),1,6)); exit when not exists(select 1 from public.mafia_rooms where code=v_code); end loop;
 insert into public.mafia_rooms(code,host_user_id,settings) values(v_code,v_uid,coalesce(p_settings,'{}'::jsonb)) returning * into v_room;
 insert into public.mafia_room_players(room_id,user_id,owner_user_id,display_name,seat_no) values(v_room.id,v_uid,v_uid,trim(p_display_name),1) returning * into v_player;
 return jsonb_build_object('room_id',v_room.id,'code',v_room.code,'player_id',v_player.id);
end $$;

create or replace function public.mafia_join_room(p_code text,p_display_name text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_uid uuid:=auth.uid(); v_room public.mafia_rooms; v_player public.mafia_room_players; v_seat int; v_count int; v_limit int;
begin
 if v_uid is null then raise exception 'سجّل الدخول للانضمام إلى غرفة جماعية.'; end if;
 if char_length(trim(coalesce(p_display_name,''))) not between 2 and 24 then raise exception 'الاسم يجب أن يكون بين حرفين و24 حرفاً.'; end if;
 select * into v_room from public.mafia_rooms where code=upper(trim(p_code)) and status='lobby' for update;
 if not found then raise exception 'الغرفة غير موجودة أو بدأت اللعبة.'; end if;
 if exists(select 1 from public.mafia_room_players where room_id=v_room.id and user_id=v_uid) then
  select * into v_player from public.mafia_room_players where room_id=v_room.id and user_id=v_uid;
  return jsonb_build_object('room_id',v_room.id,'code',v_room.code,'player_id',v_player.id);
 end if;
 select count(*),coalesce(max(seat_no),0)+1 into v_count,v_seat from public.mafia_room_players where room_id=v_room.id;
 v_limit:=coalesce((v_room.settings->>'player_count')::int,50);
 if v_count>=v_limit or v_seat>50 then raise exception 'الغرفة اكتمل عدد لاعبيها المحدد.'; end if;
 insert into public.mafia_room_players(room_id,user_id,owner_user_id,display_name,seat_no) values(v_room.id,v_uid,v_uid,trim(p_display_name),v_seat) returning * into v_player;
 return jsonb_build_object('room_id',v_room.id,'code',v_room.code,'player_id',v_player.id);
end $$;

create or replace function public.mafia_add_bots(p_room_id uuid,p_count integer)
returns integer language plpgsql security definer set search_path=public as $$
declare v_uid uuid:=auth.uid(); v_count int; v_i int; v_seat int; v_limit int;
begin
 if v_uid is null then raise exception 'سجّل الدخول أولاً.'; end if;
 if p_count not between 1 and 49 then raise exception 'عدد البوتات غير صالح.'; end if;
 if not exists(select 1 from public.mafia_rooms where id=p_room_id and host_user_id=v_uid and status='lobby') then raise exception 'فقط منشئ الغرفة يستطيع إضافة البوتات.'; end if;
 select count(*),coalesce(max(seat_no),0)+1 into v_count,v_seat from public.mafia_room_players where room_id=p_room_id;
 select coalesce((settings->>'player_count')::int,50) into v_limit from public.mafia_rooms where id=p_room_id;
 if v_count+p_count>v_limit or v_count+p_count>50 then raise exception 'عدد البوتات يتجاوز عدد اللاعبين المحدد.'; end if;
 for v_i in 1..p_count loop
  insert into public.mafia_room_players(room_id,user_id,owner_user_id,display_name,is_bot,seat_no) values(p_room_id,null,v_uid,'بوت '||v_seat,true,v_seat);
  v_seat:=v_seat+1;
 end loop;
 return p_count;
end $$;

create or replace function public.mafia_start_room(p_room_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_uid uuid:=auth.uid(); v_room public.mafia_rooms; v_total int; v_limit int; v_mafia int; v_roles text[]; v_role text; v_p record; v_i int:=1; v_j int; v_cfg jsonb;
begin
 select * into v_room from public.mafia_rooms where id=p_room_id for update;
 if not found or v_room.host_user_id<>v_uid then raise exception 'فقط منشئ الغرفة يستطيع بدء اللعبة.'; end if;
 if v_room.status<>'lobby' then raise exception 'اللعبة بدأت بالفعل.'; end if;
 select count(*) into v_total from public.mafia_room_players where room_id=p_room_id;
 v_limit:=coalesce((v_room.settings->>'player_count')::int,50);
 if v_total<6 or v_total>50 or v_total<>v_limit then raise exception 'يجب اكتمال عدد اللاعبين الذي اخترته قبل بدء اللعبة.'; end if;
 v_cfg:=coalesce(v_room.settings,'{}'::jsonb); v_mafia:=coalesce((v_cfg->>'mafia_count')::int,1);
 if v_mafia<1 or v_mafia>=v_total then raise exception 'عدد المافيا غير صالح.'; end if;
 if v_mafia+coalesce((select sum(value::int) from jsonb_each_text(coalesce(v_cfg->'roles','{}'::jsonb))),0)>v_total then raise exception 'مجموع الكروت أكبر من عدد اللاعبين.'; end if;
 v_roles:=array_fill('مواطن'::text,array[v_total]);
 for v_j in 1..v_mafia loop v_roles[v_j]:='مافيا'; end loop;
 v_i:=v_mafia+1;
 foreach v_role in array array['الشيخ','البنت','القناص','العمدة','الولد'] loop
  for v_j in 1..least(coalesce((v_cfg->'roles'->>v_role)::int,0),v_total-v_i+1) loop
   if v_i<=v_total then v_roles[v_i]:=v_role; v_i:=v_i+1; end if;
  end loop;
 end loop;
 select array_agg(x order by random()) into v_roles from unnest(v_roles) as t(x);
 delete from public.mafia_private_roles where room_id=p_room_id;
 for v_p in select * from public.mafia_room_players where room_id=p_room_id order by seat_no loop
  v_role:=v_roles[v_p.seat_no];
  insert into public.mafia_private_roles(player_id,room_id,owner_user_id,role_name,team)
  values(v_p.id,p_room_id,case when v_p.is_bot then null else v_p.user_id end,v_role,case when v_role='مافيا' then 'mafia' else 'town' end);
 end loop;
 update public.mafia_rooms set status='playing',phase='night',round_no=1,updated_at=now() where id=p_room_id;
 return jsonb_build_object('started',true,'players',v_total,'round',1,'phase','night');
end $$;

create or replace function public.mafia_room_snapshot(p_room_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_uid uuid:=auth.uid(); v_room public.mafia_rooms; v_role text; v_team text; v_me uuid;
begin
 if v_uid is null or not exists(select 1 from public.mafia_room_players where room_id=p_room_id and user_id=v_uid) then raise exception 'ليس لديك صلاحية دخول هذه الغرفة.'; end if;
 select * into v_room from public.mafia_rooms where id=p_room_id;
 select id into v_me from public.mafia_room_players where room_id=p_room_id and user_id=v_uid;
 select role_name,team into v_role,v_team from public.mafia_private_roles where player_id=v_me;
 return jsonb_build_object('room',jsonb_build_object('id',v_room.id,'code',v_room.code,'status',v_room.status,'phase',v_room.phase,'round',v_room.round_no,'settings',v_room.settings),'me',jsonb_build_object('player_id',v_me,'role',v_role,'team',v_team),
 'players',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.display_name,'is_bot',p.is_bot,'alive',p.alive,'seat',p.seat_no) order by p.seat_no),'[]'::jsonb) from public.mafia_room_players p where p.room_id=p_room_id));
end $$;

create or replace function public.mafia_send_message(p_room_id uuid,p_body text)
returns bigint language plpgsql security definer set search_path=public as $$
declare v_uid uuid:=auth.uid(); v_player public.mafia_room_players; v_room public.mafia_rooms; v_id bigint;
begin
 if v_uid is null then raise exception 'سجّل الدخول أولاً.'; end if;
 select * into v_room from public.mafia_rooms where id=p_room_id;
 select * into v_player from public.mafia_room_players where room_id=p_room_id and user_id=v_uid and alive=true;
 if not found or v_room.status<>'playing' or v_room.phase not in('day','voting') then raise exception 'الدردشة غير متاحة الآن.'; end if;
 if char_length(trim(coalesce(p_body,''))) not between 1 and 700 then raise exception 'الرسالة يجب أن تكون بين حرف و700 حرف.'; end if;
 insert into public.mafia_room_messages(room_id,player_id,user_id,body,round_no) values(p_room_id,v_player.id,v_uid,trim(p_body),v_room.round_no) returning id into v_id;
 return v_id;
end $$;

create or replace function public.mafia_submit_vote(p_room_id uuid,p_target_player_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare v_uid uuid:=auth.uid(); v_room public.mafia_rooms; v_me public.mafia_room_players; v_target public.mafia_room_players;
begin
 select * into v_room from public.mafia_rooms where id=p_room_id;
 select * into v_me from public.mafia_room_players where room_id=p_room_id and user_id=v_uid and alive=true;
 select * into v_target from public.mafia_room_players where id=p_target_player_id and room_id=p_room_id and alive=true;
 if v_uid is null or v_me.id is null or v_target.id is null or v_me.id=v_target.id or v_room.phase not in('day','voting') then raise exception 'التصويت غير متاح.'; end if;
 insert into public.mafia_room_votes(room_id,voter_player_id,target_player_id,round_no) values(p_room_id,v_me.id,v_target.id,v_room.round_no)
 on conflict(room_id,voter_player_id,round_no) do update set target_player_id=excluded.target_player_id,created_at=now();
end $$;

create or replace function public.mafia_host_set_phase(p_room_id uuid,p_phase text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_uid uuid:=auth.uid(); v_room public.mafia_rooms;
begin
 if v_uid is null then raise exception 'سجّل الدخول أولاً.'; end if;
 if p_phase not in('night','day','voting') then raise exception 'مرحلة غير صالحة.'; end if;
 select * into v_room from public.mafia_rooms where id=p_room_id for update;
 if not found or v_room.host_user_id<>v_uid then raise exception 'فقط منشئ الغرفة يستطيع تغيير المرحلة.'; end if;
 if v_room.status<>'playing' then raise exception 'اللعبة لم تبدأ بعد.'; end if;
 update public.mafia_rooms set phase=p_phase,round_no=case when v_room.phase='voting' and p_phase='night' then round_no+1 else round_no end,updated_at=now() where id=p_room_id;
 return jsonb_build_object('phase',p_phase,'round',case when v_room.phase='voting' and p_phase='night' then v_room.round_no+1 else v_room.round_no end);
end $$;

revoke all on function public.mafia_create_room(text,jsonb),public.mafia_join_room(text,text),public.mafia_add_bots(uuid,integer),public.mafia_start_room(uuid),public.mafia_room_snapshot(uuid),public.mafia_send_message(uuid,text),public.mafia_submit_vote(uuid,uuid),public.mafia_host_set_phase(uuid,text),public.mafia_is_room_member(uuid) from anon,public;
grant execute on function public.mafia_create_room(text,jsonb),public.mafia_join_room(text,text),public.mafia_add_bots(uuid,integer),public.mafia_start_room(uuid),public.mafia_room_snapshot(uuid),public.mafia_send_message(uuid,text),public.mafia_submit_vote(uuid,uuid),public.mafia_host_set_phase(uuid,text),public.mafia_is_room_member(uuid) to authenticated;
do $$ begin
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='mafia_room_messages') then alter publication supabase_realtime add table public.mafia_room_messages; end if;
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='mafia_room_players') then alter publication supabase_realtime add table public.mafia_room_players; end if;
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='mafia_rooms') then alter publication supabase_realtime add table public.mafia_rooms; end if;
end $$;
