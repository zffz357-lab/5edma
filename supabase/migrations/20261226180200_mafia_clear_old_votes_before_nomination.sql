-- Ensure the first nomination ballot always starts clean.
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
  delete from public.mafia_room_votes where room_id=p_room_id and round_no=v_room.round_no;
  update public.mafia_rooms set phase='voting',night_stage='day',settings=(coalesce(settings,'{}'::jsonb)-'defense_player_id'-'defense_started_at'-'defended_player_id')||jsonb_build_object('ballot_stage','nomination'),updated_at=now() where id=p_room_id;
 end if;
 return jsonb_build_object('phase',p_phase);
end
$function$
;
