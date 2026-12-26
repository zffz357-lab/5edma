CREATE OR REPLACE FUNCTION public.mafia_create_bot_speech_request()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_bot public.mafia_room_players;
  v_pass smallint;
begin
  if new.status <> 'playing' or new.phase <> 'day' then
    return new;
  end if;

  if tg_op = 'UPDATE'
     and old.phase = new.phase
     and old.current_turn_seat = new.current_turn_seat then
    return new;
  end if;

  select *
    into v_bot
    from public.mafia_room_players
   where room_id = new.id
     and seat_no = new.current_turn_seat
     and alive
     and is_bot
     and left_at is null;

  if found then
    v_pass := case
      when new.round_no = 1
        then coalesce((new.settings->>'discussion_pass')::smallint, 0) + 1
      else 1
    end;

    insert into public.mafia_bot_speech_requests(
      room_id, round_no, pass_no, bot_player_id, status
    )
    values (new.id, new.round_no, v_pass, v_bot.id, 'approved')
    on conflict (room_id, round_no, pass_no, bot_player_id) do nothing;
  end if;

  return new;
end
$function$
