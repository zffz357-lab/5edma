CREATE OR REPLACE FUNCTION public.mafia_progress_night(p_room_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r public.mafia_rooms; v_expected int; v_done int; v_target uuid; v_protected uuid; v_killed uuid; v_killed_name text; v_killed_role text; v_has_girl boolean; v_has_sheikh boolean; v_stage text;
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
          exists(select 1 from public.mafia_private_roles pr join public.mafia_room_players p on p.id=pr.player_id where p.room_id=p_room_id and p.alive and pr.role_name='الشيخ')
    into v_has_girl,v_has_sheikh;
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
   else
    v_stage:='reveal';
   end if;
  elsif v_stage='girl' then
   select count(*) into v_expected from public.mafia_room_players p join public.mafia_private_roles pr on pr.player_id=p.id where p.room_id=p_room_id and p.alive and not p.is_bot and pr.role_name='البنت';
   select count(*) into v_done from public.mafia_night_actions a join public.mafia_room_players p on p.id=a.player_id where a.room_id=p_room_id and a.round_no=r.round_no and a.action_type='protect' and not p.is_bot;
   exit when v_done<v_expected;
   select exists(select 1 from public.mafia_private_roles pr join public.mafia_room_players p on p.id=pr.player_id where p.room_id=p_room_id and p.alive and pr.role_name='الشيخ') into v_has_sheikh;
   if v_has_sheikh then update public.mafia_rooms set night_stage='sheikh',updated_at=now() where id=p_room_id; v_stage:='sheikh';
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
   update public.mafia_rooms set phase='day',night_stage='day',
    night_result=jsonb_build_object('round',r.round_no,'saved',v_target is not null and v_target=v_protected,
     'killed_player_id',v_killed,'killed_name',v_killed_name,'killed_role',v_killed_role),
    updated_at=now() where id=p_room_id;
   exit;
  end if;
  update public.mafia_rooms set night_stage=v_stage,updated_at=now() where id=p_room_id;
  select * into r from public.mafia_rooms where id=p_room_id;
 end loop;
end $function$
