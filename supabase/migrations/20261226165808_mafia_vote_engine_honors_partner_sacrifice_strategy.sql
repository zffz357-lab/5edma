-- Honor a deliberate sacrifice_partner plan during automatic Mafia bot voting.
CREATE OR REPLACE FUNCTION public.mafia_resolve_votes(p_room_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
 v_uid uuid:=auth.uid();
 v_room public.mafia_rooms;
 v_target uuid;
 v_votes int;
 v_ties int;
 v_name text;
 v_role text;
 v_alive int;
 v_cast int;
 v_total_weight int;
begin
 if v_uid is null then raise exception 'سجّل الدخول أولاً.'; end if;
 select * into v_room from public.mafia_rooms where id=p_room_id for update;
 if not found or v_room.host_user_id<>v_uid then raise exception 'منشئ الغرفة فقط يستطيع إعلان النتيجة.'; end if;
 if v_room.phase<>'voting' or v_room.status<>'playing' then raise exception 'النتيجة متاحة بعد فتح التصويت.'; end if;
 insert into public.mafia_room_votes(room_id,voter_player_id,target_player_id,round_no)
 select p_room_id,b.id,t.id,v_room.round_no
 from public.mafia_room_players b
 join public.mafia_private_roles br on br.player_id=b.id
 cross join lateral (
  select x.id
  from public.mafia_room_players x
  join public.mafia_private_roles xr on xr.player_id=x.id
  left join public.mafia_bot_memories bm on bm.room_id=p_room_id and bm.bot_player_id=b.id
  where x.room_id=p_room_id and x.alive and x.id<>b.id and x.left_at is null
  order by
   case when br.team='mafia' and xr.team='mafia' then case when bm.strategy->>'plan'='sacrifice_partner' then 2.2 + random()*1.5 else -1.7 + random()*3.4 end else 0 end +
   case when coalesce(bm.suspicion->x.display_name->>'suspicion','') ~ '^-?[0-9]+(\\.[0-9]+)?$'
    then (bm.suspicion->x.display_name->>'suspicion')::numeric else 0 end + (random()-0.5)*2.4 desc,
   case when exists(
    select 1 from public.mafia_room_votes prev
    where prev.room_id=p_room_id and prev.round_no=v_room.round_no-1
      and prev.target_player_id=x.id
   ) then 1 else 0 end asc,
   (select count(*)*2 from public.mafia_room_votes vv
    where vv.room_id=p_room_id and vv.target_player_id=x.id and vv.round_no<v_room.round_no) desc,
   (select count(*) from public.mafia_game_events ev
    where ev.room_id=p_room_id and ev.event_type='message'
      and coalesce(ev.body,'') ilike '%'||x.display_name||'%') desc,
   random()
  limit 1
 ) t
 where b.room_id=p_room_id and b.is_bot and b.alive and b.left_at is null
  and not exists(select 1 from public.mafia_room_votes v
   where v.room_id=p_room_id and v.voter_player_id=b.id and v.round_no=v_room.round_no)
 on conflict(room_id,voter_player_id,round_no) do nothing;
 select count(*) into v_alive from public.mafia_room_players
 where room_id=p_room_id and alive and left_at is null;
 select count(*) into v_cast from public.mafia_room_votes
 where room_id=p_room_id and round_no=v_room.round_no;
 if v_cast=0 then raise exception 'لم يصوّت أحد بعد.'; end if;
 select coalesce(sum(case when v.voter_player_id::text=coalesce(v_room.settings->>'mayor_revealed_player','') then 3 else 1 end),0)
 into v_total_weight
 from public.mafia_room_votes v where v.room_id=p_room_id and v.round_no=v_room.round_no;
 select max(c) into v_votes from (
  select sum(case when v.voter_player_id::text=coalesce(v_room.settings->>'mayor_revealed_player','') then 3 else 1 end)::int c
  from public.mafia_room_votes v
  where v.room_id=p_room_id and v.round_no=v_room.round_no group by v.target_player_id
 ) q;
 select count(*) into v_ties from (
  select v.target_player_id from public.mafia_room_votes v
  where v.room_id=p_room_id and v.round_no=v_room.round_no
  group by v.target_player_id
  having sum(case when v.voter_player_id::text=coalesce(v_room.settings->>'mayor_revealed_player','') then 3 else 1 end)=v_votes
 ) q;
 if v_ties<>1 or v_votes < floor(v_total_weight/2.0)+1 then
  return jsonb_build_object('eliminated',false,
   'reason',case when v_ties>1 then 'تعادل في الأصوات' else 'لم يحصل أحد على أغلبية مطلقة' end,
   'votes',v_votes,'raw_votes',v_cast,'total_weight',v_total_weight,'alive',v_alive);
 end if;
 select v.target_player_id into v_target from public.mafia_room_votes v
 where v.room_id=p_room_id and v.round_no=v_room.round_no
 group by v.target_player_id
 having sum(case when v.voter_player_id::text=coalesce(v_room.settings->>'mayor_revealed_player','') then 3 else 1 end)=v_votes
 limit 1;
 update public.mafia_room_players set alive=false
 where id=v_target and room_id=p_room_id and alive=true;
 select display_name into v_name from public.mafia_room_players where id=v_target;
 select role_name into v_role from public.mafia_private_roles where player_id=v_target;
 return jsonb_build_object('eliminated',true,'player_id',v_target,'name',v_name,
  'role',v_role,'votes',v_votes,'raw_votes',v_cast,'total_weight',v_total_weight,'alive',v_alive-1);
end
$function$
;
