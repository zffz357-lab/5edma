create or replace function public.mafia_finish_defense(p_room_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_uid uuid:=auth.uid(); v_room public.mafia_rooms; v_target uuid; v_name text; v_me uuid;
begin
 if v_uid is null then raise exception 'سجّل الدخول أولاً.'; end if;
 select * into v_room from public.mafia_rooms where id=p_room_id for update;
 if not found then raise exception 'الغرفة غير موجودة.'; end if;
 v_target:=nullif(v_room.settings->>'defense_player_id','')::uuid;
 select id into v_me from public.mafia_room_players where room_id=p_room_id and user_id=v_uid and alive and left_at is null;
 if v_room.host_user_id<>v_uid and v_me is distinct from v_target then raise exception 'إنهاء المرافعة متاح للمرشح أو مضيف الغرفة فقط.'; end if;
 if v_room.status<>'playing' or v_room.phase<>'voting' or coalesce(v_room.settings->>'ballot_stage','')<>'defense' then raise exception 'لا توجد مرافعة مفتوحة حالياً.'; end if;
 select display_name into v_name from public.mafia_room_players where id=v_target and room_id=p_room_id and alive;
 if v_name is null then raise exception 'اللاعب المرشح لم يعد موجوداً في المجلس.'; end if;
 delete from public.mafia_room_votes where room_id=p_room_id and round_no=v_room.round_no;
 update public.mafia_rooms set settings=(coalesce(settings,'{}'::jsonb)-'defense_started_at')||jsonb_build_object('ballot_stage','final','defended_player_id',v_target::text),updated_at=now() where id=p_room_id;
 return jsonb_build_object('ballot_stage','final','name',v_name,'message','انتهى الدفاع. بدأ التصويت النهائي من جديد.');
end $$;
revoke all on function public.mafia_finish_defense(uuid) from public,anon;
grant execute on function public.mafia_finish_defense(uuid) to authenticated;
