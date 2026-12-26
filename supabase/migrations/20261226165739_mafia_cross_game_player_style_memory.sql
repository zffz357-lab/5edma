create table if not exists public.mafia_player_style_memory (
 owner_user_id uuid primary key,
 display_name text not null default '',
 games_seen integer not null default 0,
 messages_seen integer not null default 0,
 accusation_count integer not null default 0,
 defense_count integer not null default 0,
 votes_cast integer not null default 0,
 role_claims jsonb not null default '{}'::jsonb,
 recent_public_messages jsonb not null default '[]'::jsonb,
 last_game_rounds integer not null default 0,
 last_game_at timestamptz,
 updated_at timestamptz not null default now()
);
alter table public.mafia_player_style_memory enable row level security;
revoke all on public.mafia_player_style_memory from public,anon,authenticated;
CREATE OR REPLACE FUNCTION public.mafia_record_player_style_on_finish()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
 v_player record;
 v_message_count integer;
 v_accusations integer;
 v_defenses integer;
 v_votes integer;
 v_claims jsonb;
 v_recent jsonb;
begin
 if old.status is distinct from 'finished' and new.status='finished' then
  for v_player in
   select p.id,p.display_name,coalesce(p.owner_user_id,p.user_id) as owner_id
   from public.mafia_room_players p
   where p.room_id=new.id and not p.is_bot and coalesce(p.owner_user_id,p.user_id) is not null
  loop
   select count(*)::int,
     count(*) filter(where body ~* '(أشك|شاكك|متهم|اتهام|مافيا|مشبوه|كذاب|عم يكذب|ما بضمنه|حاسس عليه)')::int,
     count(*) filter(where body ~* '(بريء|بريئة|مو مافيا|مش مافيا|ضمنته صالح|بضمنه|واثق فيه|مستبعده|أنا معه|انا معه)')::int
   into v_message_count,v_accusations,v_defenses
   from public.mafia_room_messages
   where room_id=new.id and player_id=v_player.id;

   select count(*)::int into v_votes
   from public.mafia_room_votes where room_id=new.id and voter_player_id=v_player.id;

   select jsonb_build_object(
     'الشيخ',count(*) filter(where body ~* '(أنا|انا|بصفتي).{0,12}الشيخ')::int,
     'البنت',count(*) filter(where body ~* '(أنا|انا|بصفتي).{0,12}البنت')::int,
     'القناص',count(*) filter(where body ~* '(أنا|انا|بصفتي).{0,12}القناص')::int,
     'العمدة',count(*) filter(where body ~* '(أنا|انا|بصفتي).{0,12}العمدة')::int,
     'الولد',count(*) filter(where body ~* '(أنا|انا|بصفتي).{0,12}الولد')::int,
     'مواطن',count(*) filter(where body ~* '(أنا|انا|بصفتي).{0,12}مواطن')::int
   ) into v_claims
   from public.mafia_room_messages
   where room_id=new.id and player_id=v_player.id;

   select coalesce(jsonb_agg(jsonb_build_object(
      'round',q.round_no,'text',q.body,'at',q.created_at
    ) order by q.created_at),'[]'::jsonb)
   into v_recent
   from (
     select round_no,body,created_at
     from public.mafia_room_messages
     where room_id=new.id and player_id=v_player.id
     order by created_at desc limit 8
   ) q;

   insert into public.mafia_player_style_memory(
    owner_user_id,display_name,games_seen,messages_seen,accusation_count,defense_count,
    votes_cast,role_claims,recent_public_messages,last_game_rounds,last_game_at,updated_at
   ) values(
    v_player.owner_id,v_player.display_name,1,v_message_count,v_accusations,v_defenses,
    v_votes,v_claims,v_recent,new.round_no,now(),now()
   )
   on conflict(owner_user_id) do update set
    display_name=excluded.display_name,
    games_seen=public.mafia_player_style_memory.games_seen+1,
    messages_seen=public.mafia_player_style_memory.messages_seen+excluded.messages_seen,
    accusation_count=public.mafia_player_style_memory.accusation_count+excluded.accusation_count,
    defense_count=public.mafia_player_style_memory.defense_count+excluded.defense_count,
    votes_cast=public.mafia_player_style_memory.votes_cast+excluded.votes_cast,
    role_claims=coalesce(public.mafia_player_style_memory.role_claims,'{}'::jsonb) ||
      jsonb_build_object(
       'الشيخ',coalesce((public.mafia_player_style_memory.role_claims->>'الشيخ')::int,0)+coalesce((excluded.role_claims->>'الشيخ')::int,0),
       'البنت',coalesce((public.mafia_player_style_memory.role_claims->>'البنت')::int,0)+coalesce((excluded.role_claims->>'البنت')::int,0),
       'القناص',coalesce((public.mafia_player_style_memory.role_claims->>'القناص')::int,0)+coalesce((excluded.role_claims->>'القناص')::int,0),
       'العمدة',coalesce((public.mafia_player_style_memory.role_claims->>'العمدة')::int,0)+coalesce((excluded.role_claims->>'العمدة')::int,0),
       'الولد',coalesce((public.mafia_player_style_memory.role_claims->>'الولد')::int,0)+coalesce((excluded.role_claims->>'الولد')::int,0),
       'مواطن',coalesce((public.mafia_player_style_memory.role_claims->>'مواطن')::int,0)+coalesce((excluded.role_claims->>'مواطن')::int,0)
      ),
    recent_public_messages=public.mafia_jsonb_tail(
      coalesce(public.mafia_player_style_memory.recent_public_messages,'[]'::jsonb)||excluded.recent_public_messages,8),
    last_game_rounds=excluded.last_game_rounds,last_game_at=now(),updated_at=now();
  end loop;
 end if;
 return new;
end
$function$
;
revoke all on function public.mafia_record_player_style_on_finish() from public,anon,authenticated;
drop trigger if exists mafia_record_player_style_on_finish on public.mafia_rooms;
create trigger mafia_record_player_style_on_finish after update of status on public.mafia_rooms
for each row execute function public.mafia_record_player_style_on_finish();
