-- The boy role privately sees the most publicly accused living player this round.
CREATE OR REPLACE FUNCTION public.mafia_room_snapshot(p_room_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_uid uuid:=auth.uid(); v_room public.mafia_rooms; v_role text; v_team text; v_me uuid; v_alive boolean; v_reveal boolean; v_pass smallint;
begin
 if v_uid is null or not exists(select 1 from public.mafia_room_players where room_id=p_room_id and user_id=v_uid and left_at is null) then
  raise exception 'ليس لديك صلاحية دخول هذه الغرفة.';
 end if;
 select * into v_room from public.mafia_rooms where id=p_room_id;
 select id,alive into v_me,v_alive from public.mafia_room_players where room_id=p_room_id and user_id=v_uid and left_at is null;
 select role_name,team into v_role,v_team from public.mafia_private_roles where player_id=v_me;
 v_reveal:=not coalesce(v_alive,false) or v_room.status='finished';
 v_pass:=case when v_room.round_no=1 then coalesce((v_room.settings->>'discussion_pass')::smallint,0)+1 else 1 end;
 return jsonb_build_object(
  'room',jsonb_build_object('id',v_room.id,'code',v_room.code,'host_user_id',v_room.host_user_id,'status',v_room.status,'phase',v_room.phase,'round',v_room.round_no,'night_stage',v_room.night_stage,'night_result',v_room.night_result,'settings',v_room.settings,'current_turn_seat',v_room.current_turn_seat),
  'me',jsonb_build_object('player_id',v_me,'role',v_role,'team',v_team,'alive',coalesce(v_alive,false),'is_spectator',not coalesce(v_alive,false),
   'ready',exists(select 1 from public.mafia_night_ready nr where nr.room_id=p_room_id and nr.round_no=v_room.round_no and nr.player_id=v_me and nr.ready),
   'sniper_used',exists(select 1 from public.mafia_night_actions sa where sa.room_id=p_room_id and sa.player_id=v_me and sa.action_type='shoot'),
   'mafia_teammates',case when v_alive and v_role='مافيا' then (select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.display_name) order by p.seat_no),'[]'::jsonb) from public.mafia_room_players p join public.mafia_private_roles pr on pr.player_id=p.id where p.room_id=p_room_id and p.alive and pr.role_name='مافيا') else '[]'::jsonb end),
  'ready_count',(select count(*) from public.mafia_night_ready nr join public.mafia_room_players p on p.id=nr.player_id where nr.room_id=p_room_id and nr.round_no=v_room.round_no and nr.ready and p.alive and not p.is_bot),
  'ready_total',(select count(*) from public.mafia_room_players p where p.room_id=p_room_id and p.alive and not p.is_bot),
  'mayor_revealed_player',v_room.settings->>'mayor_revealed_player','spectator_role_reveal',v_reveal,
  'boy_clue',case when v_alive and v_role='الولد' then (
    select jsonb_build_object('player_id',q.id,'name',q.display_name,'accusations',q.accusations)
    from (
      select p.id,p.display_name,p.seat_no,count(m.id)::int accusations
      from public.mafia_room_players p
      left join public.mafia_room_messages m
       on m.room_id=p_room_id and m.round_no=v_room.round_no
       and m.body ilike '%'||p.display_name||'%'
       and m.body ~* '(أشك|شاكك|متهم|اتهام|مافيا|مشبوه|كذاب|عم يكذب|ما بضمنه|حاسس عليه)'
      where p.room_id=p_room_id and p.alive and p.left_at is null and p.id<>v_me
      group by p.id,p.display_name,p.seat_no
      order by count(m.id) desc,p.seat_no
      limit 1
    ) q where q.accusations>0
  ) else null end,
  'bot_speech_request',(select jsonb_build_object('bot_player_id',r.bot_player_id,'pass_no',r.pass_no,'status',r.status,
   'yes',(select count(*) from public.mafia_bot_speech_votes v where v.room_id=r.room_id and v.round_no=r.round_no and v.pass_no=r.pass_no and v.bot_player_id=r.bot_player_id and v.approve),
   'no',(select count(*) from public.mafia_bot_speech_votes v where v.room_id=r.room_id and v.round_no=r.round_no and v.pass_no=r.pass_no and v.bot_player_id=r.bot_player_id and not v.approve),
   'total',(select count(*) from public.mafia_room_players p where p.room_id=r.room_id and p.alive and not p.is_bot),
   'my_vote',(select v.approve from public.mafia_bot_speech_votes v where v.room_id=r.room_id and v.round_no=r.round_no and v.pass_no=r.pass_no and v.bot_player_id=r.bot_player_id and v.voter_player_id=v_me))
   from public.mafia_bot_speech_requests r where r.room_id=p_room_id and r.round_no=v_room.round_no and r.pass_no=v_pass
    and r.bot_player_id=(select p.id from public.mafia_room_players p where p.room_id=p_room_id and p.seat_no=v_room.current_turn_seat and p.is_bot and p.alive) limit 1),
  'players',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.display_name,'is_bot',p.is_bot,'alive',p.alive,'seat',p.seat_no,'left',p.left_at is not null,'revealed_role',case when v_reveal or not p.alive or p.id::text=v_room.settings->>'mayor_revealed_player' then pr.role_name else null end) order by p.seat_no),'[]'::jsonb) from public.mafia_room_players p left join public.mafia_private_roles pr on pr.player_id=p.id where p.room_id=p_room_id and p.left_at is null),
  'activity',(select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'round',e.round_no,'phase',e.phase,'type',e.event_type,'actor',ap.display_name,'target',tp.display_name,'body',e.body,'created_at',e.created_at) order by e.id),'[]'::jsonb) from (select * from public.mafia_game_events where room_id=p_room_id and (visibility='public' or (visibility='mafia' and v_team='mafia')) order by id desc limit 80) e left join public.mafia_room_players ap on ap.id=e.actor_player_id left join public.mafia_room_players tp on tp.id=e.target_player_id),
  'vote_counts',(select coalesce(jsonb_agg(jsonb_build_object('player_id',q.target_player_id,'count',q.weighted_count,'raw_count',q.raw_count)),'[]'::jsonb) from (select target_player_id,count(*)::int raw_count,sum(case when voter_player_id::text=coalesce(v_room.settings->>'mayor_revealed_player','') then 3 else 1 end)::int weighted_count from public.mafia_room_votes where room_id=p_room_id and round_no=v_room.round_no group by target_player_id) q)
 );
end
$function$
;
