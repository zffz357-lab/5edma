-- Two-step Mafia ballot: nomination, defense, and a fresh final ballot.
CREATE OR REPLACE FUNCTION public.mafia_submit_vote(p_room_id uuid, p_target_player_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_uid uuid:=auth.uid(); v_room public.mafia_rooms; v_me public.mafia_room_players; v_target public.mafia_room_players;
begin
 select * into v_room from public.mafia_rooms where id=p_room_id;
 select * into v_me from public.mafia_room_players where room_id=p_room_id and user_id=v_uid and alive=true;
 select * into v_target from public.mafia_room_players where id=p_target_player_id and room_id=p_room_id and alive=true;
 if v_uid is null or v_me.id is null or v_target.id is null or v_me.id=v_target.id or v_room.phase not in ('day','voting') or coalesce(v_room.settings->>'ballot_stage','nomination')='defense' then raise exception 'التصويت غير متاح.'; end if;
 insert into public.mafia_room_votes(room_id,voter_player_id,target_player_id,round_no)
 values(p_room_id,v_me.id,v_target.id,v_room.round_no)
 on conflict(room_id,voter_player_id,round_no) do update set target_player_id=excluded.target_player_id,created_at=now();
end $function$
;
CREATE OR REPLACE FUNCTION public.mafia_host_set_phase(p_room_id uuid, p_phase text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_uid uuid:=auth.uid(); v_room public.mafia_rooms;
begin
 if v_uid is null then raise exception 'سجّل الدخول أولاً.'; end if;
 if p_phase not in('night','day','voting') then raise exception 'مرحلة غير صالحة.'; end if;
 select * into v_room from public.mafia_rooms where id=p_room_id for update;
 if not found or v_room.host_user_id<>v_uid then raise exception 'فقط منشئ الغرفة يستطيع تغيير المرحلة.'; end if;
 if v_room.status<>'playing' then raise exception 'اللعبة لم تبدأ بعد.'; end if;
 if p_phase='day' then raise exception 'يبدأ النهار تلقائياً بعد انتهاء أدوار الليل.'; end if;
 if p_phase='night' then
  if v_room.phase<>'voting' then raise exception 'يمكن بدء ليلة جديدة بعد انتهاء التصويت.'; end if;
  update public.mafia_rooms set phase='night',night_stage='ready',night_result=null,round_no=round_no+1,current_turn_seat=2,
   settings=settings-'mayor_revealed_player'-'discussion_pass'-'discussion_complete',updated_at=now() where id=p_room_id;
 elsif p_phase='voting' then
  if v_room.phase<>'day' then raise exception 'التصويت متاح بعد انتهاء النقاش النهاري.'; end if;
  if not coalesce((v_room.settings->>'discussion_complete')::boolean,false) then
   raise exception 'يجب إكمال جولة الحديث بالكامل قبل فتح التصويت.';
  end if;
  update public.mafia_rooms set phase='voting',night_stage='day',settings=(coalesce(settings,'{}'::jsonb)-'defense_player_id'-'defense_started_at'-'defended_player_id')||jsonb_build_object('ballot_stage','nomination'),updated_at=now() where id=p_room_id;
 end if;
 return jsonb_build_object('phase',p_phase);
end
$function$
;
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
 v_total_weight int; v_seat int;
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
 if coalesce(v_room.settings->>'ballot_stage','nomination')='nomination' then
  select max(weighted),count(*) into v_votes,v_ties from (
   select sum(case when v.voter_player_id::text=coalesce(v_room.settings->>'mayor_revealed_player','') then 3 else 1 end)::int weighted
   from public.mafia_room_votes v where v.room_id=p_room_id and v.round_no=v_room.round_no group by v.target_player_id
  ) q;
  if v_votes is null then raise exception 'لم يصوّت أحد بعد.'; end if;
  if v_ties<>1 then
   delete from public.mafia_room_votes where room_id=p_room_id and round_no=v_room.round_no;
   return jsonb_build_object('defense_pending',false,'reason','تعادل في ترشيح الدفاع — أعيدوا التصويت لاختيار شخص واحد.','tie',true);
  end if;
  select v.target_player_id into v_target from public.mafia_room_votes v
   where v.room_id=p_room_id and v.round_no=v_room.round_no
   group by v.target_player_id
   having sum(case when v.voter_player_id::text=coalesce(v_room.settings->>'mayor_revealed_player','') then 3 else 1 end)=v_votes limit 1;
  select display_name,seat_no into v_name,v_seat from public.mafia_room_players where id=v_target and room_id=p_room_id;
  update public.mafia_rooms set current_turn_seat=v_seat,
   settings=jsonb_set(jsonb_set(coalesce(settings,'{}'::jsonb),'{ballot_stage}','"defense"'::jsonb,true),'{defense_player_id}',to_jsonb(v_target::text),true)||jsonb_build_object('defense_started_at',now()),
   updated_at=now() where id=p_room_id;
  return jsonb_build_object('defense_pending',true,'nominee_id',v_target,'name',v_name,'votes',v_votes);
 end if;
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
create or replace function public.mafia_finish_defense(p_room_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_uid uuid:=auth.uid(); v_room public.mafia_rooms; v_target uuid; v_name text;
begin
 if v_uid is null then raise exception 'سجّل الدخول أولاً.'; end if;
 select * into v_room from public.mafia_rooms where id=p_room_id for update;
 if not found or v_room.host_user_id<>v_uid then raise exception 'مضيف الغرفة فقط يستطيع إنهاء مرحلة الدفاع.'; end if;
 if v_room.status<>'playing' or v_room.phase<>'voting' or coalesce(v_room.settings->>'ballot_stage','')<>'defense' then raise exception 'لا توجد مرافعة مفتوحة حالياً.'; end if;
 v_target:=nullif(v_room.settings->>'defense_player_id','')::uuid;
 select display_name into v_name from public.mafia_room_players where id=v_target and room_id=p_room_id and alive;
 if v_name is null then raise exception 'اللاعب المرشح لم يعد موجوداً في المجلس.'; end if;
 delete from public.mafia_room_votes where room_id=p_room_id and round_no=v_room.round_no;
 update public.mafia_rooms set settings=(coalesce(settings,'{}'::jsonb)-'defense_started_at')||jsonb_build_object('ballot_stage','final','defended_player_id',v_target::text),updated_at=now() where id=p_room_id;
 return jsonb_build_object('ballot_stage','final','name',v_name,'message','انتهى الدفاع. بدأ التصويت النهائي من جديد.');
end $$;
revoke all on function public.mafia_finish_defense(uuid) from public,anon;
grant execute on function public.mafia_finish_defense(uuid) to authenticated;
