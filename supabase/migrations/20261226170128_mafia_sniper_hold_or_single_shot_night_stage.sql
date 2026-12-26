-- Add a dedicated sniper night stage with one lifetime shot and an optional hold.
alter table public.mafia_night_actions drop constraint if exists mafia_night_actions_action_type_check;
alter table public.mafia_night_actions add constraint mafia_night_actions_action_type_check
 check(action_type=any(array['kill','protect','inspect','shoot','hold']::text[]));
CREATE OR REPLACE FUNCTION public.mafia_submit_night_action(p_room_id uuid, p_action text, p_target_player_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_uid uuid:=auth.uid(); r public.mafia_rooms; me public.mafia_room_players; target public.mafia_room_players; role text; v_is_mafia boolean;
begin
 if v_uid is null then raise exception 'سجّل الدخول أولاً.'; end if;
 select * into r from public.mafia_rooms where id=p_room_id for update;
 select * into me from public.mafia_room_players where room_id=p_room_id and user_id=v_uid and alive and left_at is null;
 if r.status<>'playing' or r.phase<>'night' or me.id is null then raise exception 'اختيار اللاعب غير صالح.'; end if;
 select role_name into role from public.mafia_private_roles where player_id=me.id;
 if p_action not in ('kill','protect','inspect','shoot','hold') then raise exception 'نوع الإجراء غير صالح.'; end if;
 if p_action='hold' then
  if r.night_stage<>'sniper' or role<>'القناص' or p_target_player_id is not null then raise exception 'تأجيل الطلقة متاح للقناص أثناء مرحلته فقط.'; end if;
 else
  select * into target from public.mafia_room_players where room_id=p_room_id and id=p_target_player_id and alive and left_at is null;
  if target.id is null or target.id=me.id then raise exception 'اختيار اللاعب غير صالح.'; end if;
 end if;
 if (p_action='kill' and (r.night_stage<>'mafia' or role<>'مافيا'))
 or (p_action='protect' and (r.night_stage<>'girl' or role<>'البنت'))
 or (p_action='inspect' and (r.night_stage<>'sheikh' or role<>'الشيخ'))
 or (p_action in ('shoot','hold') and (r.night_stage<>'sniper' or role<>'القناص')) then raise exception 'هذا الإجراء غير متاح لدورك الآن.'; end if;
 if p_action='inspect' and coalesce(r.settings->>'sheikh_mode','كل جولة')='مرة واحدة باللعبة'
 and exists(select 1 from public.mafia_night_actions where room_id=p_room_id and player_id=me.id and action_type='inspect') then raise exception 'استخدم الشيخ سؤاله الوحيد في هذه اللعبة.'; end if;
 if p_action='shoot' and exists(select 1 from public.mafia_night_actions where room_id=p_room_id and player_id=me.id and action_type='shoot') then raise exception 'لقد استخدمت طلقة القناص الوحيدة في هذه اللعبة.'; end if;
 if p_action='kill' and exists(select 1 from public.mafia_private_roles where player_id=target.id and team='mafia') then raise exception 'لا يمكن اختيار لاعب من فريقك.'; end if;
 if p_action in ('kill','protect') and exists(
  select 1 from public.mafia_night_actions a where a.room_id=p_room_id and a.player_id=me.id and a.action_type=p_action and a.round_no=r.round_no-1 and a.target_player_id=p_target_player_id
 ) then
  if p_action='protect' then raise exception 'لا يمكنك حماية نفس اللاعب ليلتين متتاليتين. اختر لاعباً آخر.';
  else raise exception 'لا يمكنك اختيار نفس الضحية ليلتين متتاليتين. اختر هدفاً آخر.'; end if;
 end if;
 insert into public.mafia_night_actions(room_id,round_no,player_id,action_type,target_player_id)
 values(p_room_id,r.round_no,me.id,p_action,p_target_player_id)
 on conflict(room_id,round_no,player_id,action_type) do update set target_player_id=excluded.target_player_id,created_at=now();
 if p_action='inspect' then select team='mafia' into v_is_mafia from public.mafia_private_roles where player_id=target.id; end if;
 perform public.mafia_progress_night(p_room_id);
 return jsonb_build_object('saved',true,'inspection_mafia',v_is_mafia,'shot_held',p_action='hold');
end $function$
;
CREATE OR REPLACE FUNCTION public.mafia_progress_night(p_room_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r public.mafia_rooms; v_expected int; v_done int; v_target uuid; v_protected uuid; v_killed uuid; v_killed_name text; v_killed_role text; v_has_girl boolean; v_has_sheikh boolean; v_has_sniper boolean; v_stage text; v_shot record; v_sniper_kills jsonb:='[]'::jsonb;
begin
 select * into r from public.mafia_rooms where id=p_room_id for update;
 if not found or r.phase<>'night' then return; end if;
 v_stage:=r.night_stage;
 loop
  if v_stage='mafia' then
   select count(*) into v_expected from public.mafia_room_players p join public.mafia_private_roles pr on pr.player_id=p.id where p.room_id=p_room_id and p.alive and not p.is_bot and pr.role_name='مافيا';
   select count(*) into v_done from public.mafia_night_actions a join public.mafia_room_players p on p.id=a.player_id where a.room_id=p_room_id and a.round_no=r.round_no and a.action_type='kill' and not p.is_bot;
   exit when v_done<v_expected;
   select exists(select 1 from public.mafia_private_roles pr join public.mafia_room_players p on p.id=pr.player_id where p.room_id=p_room_id and p.alive and pr.role_name='البنت'),
          exists(select 1 from public.mafia_private_roles pr join public.mafia_room_players p on p.id=pr.player_id where p.room_id=p_room_id and p.alive and pr.role_name='الشيخ'),
          exists(select 1 from public.mafia_private_roles pr join public.mafia_room_players p on p.id=pr.player_id where p.room_id=p_room_id and p.alive and pr.role_name='القناص')
    into v_has_girl,v_has_sheikh,v_has_sniper;
   if v_has_girl then
    update public.mafia_rooms set night_stage='girl',updated_at=now() where id=p_room_id returning * into r;
    insert into public.mafia_night_actions(room_id,round_no,player_id,action_type,target_player_id)
    select p_room_id,r.round_no,p.id,'protect',(
      select x.id from public.mafia_room_players x where x.room_id=p_room_id and x.alive and x.id<>p.id and not exists (select 1 from public.mafia_night_actions prev where prev.room_id=p_room_id and prev.player_id=p.id and prev.action_type='protect' and prev.round_no=r.round_no-1 and prev.target_player_id=x.id) order by random() limit 1
    ) from public.mafia_room_players p join public.mafia_private_roles pr on pr.player_id=p.id
    where p.room_id=p_room_id and p.alive and p.is_bot and pr.role_name='البنت'
    on conflict do nothing;
    v_stage:='girl';
   elsif v_has_sheikh then
    update public.mafia_rooms set night_stage='sheikh',updated_at=now() where id=p_room_id;
    v_stage:='sheikh';
   elsif v_has_sniper then
    update public.mafia_rooms set night_stage='sniper',updated_at=now() where id=p_room_id;
    v_stage:='sniper';
   else
    v_stage:='reveal';
   end if;
  elsif v_stage='girl' then
   select count(*) into v_expected from public.mafia_room_players p join public.mafia_private_roles pr on pr.player_id=p.id where p.room_id=p_room_id and p.alive and not p.is_bot and pr.role_name='البنت';
   select count(*) into v_done from public.mafia_night_actions a join public.mafia_room_players p on p.id=a.player_id where a.room_id=p_room_id and a.round_no=r.round_no and a.action_type='protect' and not p.is_bot;
   exit when v_done<v_expected;
   select exists(select 1 from public.mafia_private_roles pr join public.mafia_room_players p on p.id=pr.player_id where p.room_id=p_room_id and p.alive and pr.role_name='الشيخ'),
          exists(select 1 from public.mafia_private_roles pr join public.mafia_room_players p on p.id=pr.player_id where p.room_id=p_room_id and p.alive and pr.role_name='القناص')
    into v_has_sheikh,v_has_sniper;
   if v_has_sheikh then update public.mafia_rooms set night_stage='sheikh',updated_at=now() where id=p_room_id; v_stage:='sheikh';
   elsif v_has_sniper then update public.mafia_rooms set night_stage='sniper',updated_at=now() where id=p_room_id; v_stage:='sniper';
   else v_stage:='reveal'; end if;
  elsif v_stage='sheikh' then
   /* بوت الشيخ ينفذ تحقيقه تلقائياً، ويحتفظ بالنتيجة في ذاكرته السرية للجولات التالية. */
   insert into public.mafia_night_actions(room_id,round_no,player_id,action_type,target_player_id)
   select p_room_id,r.round_no,p.id,'inspect',t.id
   from public.mafia_room_players p
   join public.mafia_private_roles pr on pr.player_id=p.id
   cross join lateral (
     select x.id
     from public.mafia_room_players x
     left join public.mafia_bot_memories bm on bm.room_id=p_room_id and bm.bot_player_id=p.id
     where x.room_id=p_room_id and x.alive and x.left_at is null and x.id<>p.id
     order by
       case when jsonb_typeof(bm.suspicion->x.display_name->'suspicion')='number'
         then (bm.suspicion->x.display_name->>'suspicion')::numeric else 0 end desc,
       random()
     limit 1
   ) t
   where p.room_id=p_room_id and p.alive and p.is_bot and p.left_at is null and pr.role_name='الشيخ'
     and (coalesce(r.settings->>'sheikh_mode','كل جولة') <> 'مرة واحدة باللعبة'
       or not exists (
         select 1 from public.mafia_night_actions used
         where used.room_id=p_room_id and used.player_id=p.id and used.action_type='inspect'
       ))
   on conflict do nothing;

   insert into public.mafia_bot_memories(room_id,bot_player_id,last_event_id,memory,suspicion,strategy,updated_at)
   select p_room_id,p.id,0,
     jsonb_build_object(
       'beliefs','{}'::jsonb,'timeline','[]'::jsonb,'contradictions','[]'::jsonb,'promises','[]'::jsonb,
       'investigations',jsonb_build_array(jsonb_build_object('round',r.round_no,'target',x.display_name,'team',xr.team))
     ),'{}'::jsonb,'{}'::jsonb,now()
   from public.mafia_room_players p
   join public.mafia_private_roles pr on pr.player_id=p.id and pr.role_name='الشيخ'
   join public.mafia_night_actions a on a.room_id=p_room_id and a.round_no=r.round_no and a.player_id=p.id and a.action_type='inspect'
   join public.mafia_room_players x on x.id=a.target_player_id
   join public.mafia_private_roles xr on xr.player_id=x.id
   where p.room_id=p_room_id and p.is_bot and p.alive
     and not exists (
       select 1
       from public.mafia_bot_memories bm2
       cross join lateral jsonb_array_elements(coalesce(bm2.memory->'investigations','[]'::jsonb)) inv
       where bm2.room_id=p_room_id and bm2.bot_player_id=p.id
         and coalesce(inv->>'round','0')::int=r.round_no
     )
   on conflict(room_id,bot_player_id) do update
   set memory=coalesce(public.mafia_bot_memories.memory,'{}'::jsonb) ||
     jsonb_build_object('investigations',
       coalesce(public.mafia_bot_memories.memory->'investigations','[]'::jsonb) || excluded.memory->'investigations'),
       updated_at=now();

   select count(*) into v_expected from public.mafia_room_players p join public.mafia_private_roles pr on pr.player_id=p.id where p.room_id=p_room_id and p.alive and not p.is_bot and pr.role_name='الشيخ';
   select count(*) into v_done from public.mafia_night_actions a join public.mafia_room_players p on p.id=a.player_id where a.room_id=p_room_id and a.round_no=r.round_no and a.action_type='inspect' and not p.is_bot;
   exit when v_done<v_expected;
   select exists(select 1 from public.mafia_private_roles pr join public.mafia_room_players p on p.id=pr.player_id where p.room_id=p_room_id and p.alive and pr.role_name='القناص') into v_has_sniper;
   if v_has_sniper then update public.mafia_rooms set night_stage='sniper',updated_at=now() where id=p_room_id; v_stage:='sniper';
   else v_stage:='reveal'; end if;
  elsif v_stage='sniper' then
   insert into public.mafia_night_actions(room_id,round_no,player_id,action_type,target_player_id)
   select p_room_id,r.round_no,p.id,
     case when choice.fire and target.id is not null then 'shoot' else 'hold' end,
     case when choice.fire and target.id is not null then target.id else null end
   from public.mafia_room_players p
   join public.mafia_private_roles pr on pr.player_id=p.id and pr.role_name='القناص'
   left join public.mafia_bot_memories bm on bm.room_id=p_room_id and bm.bot_player_id=p.id
   cross join lateral (select random()<0.24 as fire) choice
   cross join lateral (
     select x.id
     from public.mafia_room_players x
     where x.room_id=p_room_id and x.alive and x.left_at is null and x.id<>p.id
     order by case when jsonb_typeof(bm.suspicion->x.display_name->'suspicion')='number'
       then (bm.suspicion->x.display_name->>'suspicion')::numeric else 0 end desc,random()
     limit 1
   ) target
   where p.room_id=p_room_id and p.alive and p.is_bot and p.left_at is null
     and not exists(select 1 from public.mafia_night_actions old where old.room_id=p_room_id and old.player_id=p.id and old.action_type='shoot')
   on conflict do nothing;

   /* إذا استهلك القنّاص البشري طلقته سابقاً، يسجّل النظام تخطيه تلقائياً حتى لا تتوقف الجولة. */
   insert into public.mafia_night_actions(room_id,round_no,player_id,action_type,target_player_id)
   select p_room_id,r.round_no,p.id,'hold',null
   from public.mafia_room_players p
   join public.mafia_private_roles pr on pr.player_id=p.id and pr.role_name='القناص'
   where p.room_id=p_room_id and p.alive and not p.is_bot and p.left_at is null
     and exists(select 1 from public.mafia_night_actions used where used.room_id=p_room_id and used.player_id=p.id and used.action_type='shoot')
     and not exists(select 1 from public.mafia_night_actions current_action where current_action.room_id=p_room_id and current_action.round_no=r.round_no and current_action.player_id=p.id and current_action.action_type in ('shoot','hold'))
   on conflict do nothing;

   select count(*) into v_expected
   from public.mafia_room_players p join public.mafia_private_roles pr on pr.player_id=p.id
   where p.room_id=p_room_id and p.alive and not p.is_bot and pr.role_name='القناص';
   select count(*) into v_done
   from public.mafia_night_actions a join public.mafia_room_players p on p.id=a.player_id
   where a.room_id=p_room_id and a.round_no=r.round_no and a.action_type in ('shoot','hold') and not p.is_bot;
   exit when v_done<v_expected;

   for v_shot in
     select a.target_player_id,p.display_name,pr.role_name
     from public.mafia_night_actions a
     join public.mafia_room_players p on p.id=a.target_player_id
     join public.mafia_private_roles pr on pr.player_id=p.id
     where a.room_id=p_room_id and a.round_no=r.round_no and a.action_type='shoot'
       and p.alive and p.left_at is null
     order by a.created_at
   loop
     update public.mafia_room_players set alive=false
     where id=v_shot.target_player_id and room_id=p_room_id and alive=true;
     if found then
       v_sniper_kills:=v_sniper_kills||jsonb_build_array(jsonb_build_object(
         'player_id',v_shot.target_player_id,'name',v_shot.display_name,'role',v_shot.role_name));
       if exists(select 1 from public.mafia_rooms where id=p_room_id and status='finished') then return; end if;
     end if;
   end loop;
   v_stage:='reveal';
  else
   exit;
  end if;

  if v_stage='reveal' then
   select a.target_player_id into v_target from public.mafia_night_actions a
   where a.room_id=p_room_id and a.round_no=r.round_no and a.action_type='kill'
   group by a.target_player_id order by count(*) desc,random() limit 1;
   select a.target_player_id into v_protected from public.mafia_night_actions a
   where a.room_id=p_room_id and a.round_no=r.round_no and a.action_type='protect'
   order by a.created_at desc limit 1;
   if v_target is not null and v_target is distinct from v_protected then
    update public.mafia_room_players set alive=false where id=v_target and room_id=p_room_id returning id into v_killed;
    select p.display_name,pr.role_name into v_killed_name,v_killed_role
    from public.mafia_room_players p join public.mafia_private_roles pr on pr.player_id=p.id where p.id=v_killed;
   end if;
   if exists(select 1 from public.mafia_rooms where id=p_room_id and status='finished') then return; end if;
   update public.mafia_rooms set phase='day',night_stage='day',
    night_result=jsonb_build_object('round',r.round_no,'saved',v_target is not null and v_target=v_protected,
     'killed_player_id',v_killed,'killed_name',v_killed_name,'killed_role',v_killed_role,
     'sniper_kills',v_sniper_kills),
    updated_at=now() where id=p_room_id;
   exit;
  end if;
  update public.mafia_rooms set night_stage=v_stage,updated_at=now() where id=p_room_id;
  select * into r from public.mafia_rooms where id=p_room_id;
 end loop;
end $function$
;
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
revoke all on function public.mafia_submit_night_action(uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.mafia_submit_night_action(uuid,text,uuid) to authenticated;
revoke all on function public.mafia_progress_night(uuid) from public,anon,authenticated;
revoke all on function public.mafia_room_snapshot(uuid) from public,anon,authenticated;
grant execute on function public.mafia_room_snapshot(uuid) to authenticated;
