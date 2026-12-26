-- Keep private investigator results private in self-play unless publicly revealed.
CREATE OR REPLACE FUNCTION public.mafia_run_selfplay_batch(p_games integer DEFAULT 1)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_pool text[] := array['Messi','Ronaldo','محمد رمضان','عادل إمام','أبو فلة','الشامي','نور ستارز','بيسان إسماعيل','جو حطاب','أحمد أبو الرب','بندريتا','أنس الشايب','إيلون ماسك','أبو العبد','ليلى','كريم','تالا','دكتور مافيا','ديكتاتور مافيا','Legend','محمد عدنان'];
  v_names text[];
  v_roles text[];
  v_special_pool text[] := array['الشيخ','البنت','القناص','العمدة','الولد'];
  v_special_count integer;
  v_alive boolean[];
  v_suspicion numeric[];
  v_scores numeric[];
  v_votes integer[];
  v_choice integer[];
  v_n integer := 8;
  v_game integer;
  v_round integer;
  v_i integer;
  v_j integer;
  v_k integer;
  v_alive_count integer;
  v_mafia_count integer;
  v_town_count integer;
  v_target integer;
  v_mafia_target integer;
  v_protected integer;
  v_investigated integer;
  v_sheikh_target integer;
  v_sheikh_team text;
  v_sheikh_revealed boolean;
  v_sheikh_reveals integer;
  v_sniper_target integer;
  v_elim integer;
  v_max_votes integer;
  v_total_weight integer;
  v_winner text;
  v_run_id bigint;
  v_mayor_revealed boolean;
  v_sniper_used boolean;
  v_trait jsonb;
  v_patterns jsonb;
  v_aggression numeric;
  v_caution numeric;
  v_deception numeric;
  v_cooperation numeric;
  v_memory numeric;
  v_score numeric;
  v_best numeric;
  v_weight integer;
  v_betrayals integer;
  v_fake_claims integer;
  v_sniper_shots integer;
  v_sniper_waits integer;
  v_mayor_reveals integer;
  v_investigations integer;
  v_protections integer;
  v_no_majority integer;
  v_role_mix jsonb;
  v_tactics jsonb;
  v_results jsonb := '[]'::jsonb;
  v_note text;
  v_strategy text;
  v_survived boolean;
  v_team text;
  v_role text;
  v_personal_won boolean;
  v_decision_score numeric;
begin
  if p_games < 1 or p_games > 5 then
    raise exception 'عدد مباريات التدريب يجب أن يكون بين 1 و5.';
  end if;

  for v_game in 1..p_games loop
    select array_agg(name order by random())
      into v_names
      from (select unnest(v_pool) as name order by random() limit v_n) s;

    /* تشكيلات تدريب متغيرة: المافيا + الشيخ + البنت + القناص + العمدة + الولد + مواطن. */
    v_roles := array['مافيا','مافيا'];
    v_special_count := 2 + floor(random()*4)::integer;
    select array_cat(v_roles,array_agg(role_name order by random()))
      into v_roles
      from (select unnest(v_special_pool) as role_name order by random() limit v_special_count) chosen;
    while cardinality(v_roles) < v_n loop v_roles := array_append(v_roles,'مواطن'); end loop;
    select array_agg(x order by random()) into v_roles from unnest(v_roles) x;

    v_alive := array_fill(true, array[v_n]);
    v_suspicion := array_fill(0::numeric, array[v_n]);
    v_scores := array_fill(0::numeric, array[v_n]);
    v_votes := array_fill(0, array[v_n]);
    v_choice := array_fill(0, array[v_n]);
    v_round := 0;
    v_winner := null;
    v_mayor_revealed := false;
    v_sniper_used := false;
    v_betrayals := 0;
    v_fake_claims := 0;
    v_sniper_shots := 0;
    v_sniper_waits := 0;
    v_mayor_reveals := 0;
    v_investigations := 0;
    v_sheikh_reveals := 0;
    v_protections := 0;
    v_no_majority := 0;

    while v_round < 12 and v_winner is null loop
      v_round := v_round + 1;
      v_sheikh_target := 0;
      v_sheikh_team := null;
      v_sheikh_revealed := false;
      v_alive_count := 0;
      v_mafia_count := 0;
      v_town_count := 0;
      for v_i in 1..v_n loop
        if v_alive[v_i] then
          v_alive_count := v_alive_count + 1;
          if v_roles[v_i] = 'مافيا' then v_mafia_count := v_mafia_count + 1;
          else v_town_count := v_town_count + 1; end if;
        end if;
      end loop;
      if v_mafia_count = 0 then v_winner := 'town'; exit; end if;
      if v_mafia_count >= v_town_count then v_winner := 'mafia'; exit; end if;

      /* الليل: المافيا تختار هدفاً بناءً على الخطر والذاكرة، لا اختياراً ثابتاً. */
      v_mafia_target := 0;
      v_best := -999;
      for v_i in 1..v_n loop
        if v_alive[v_i] and v_roles[v_i] = 'مافيا' then
          for v_j in 1..v_n loop
            if not v_alive[v_j] or v_roles[v_j] = 'مافيا' then continue; end if;
            v_score := coalesce(v_suspicion[v_j],0) * 0.22 + random() * 2.0
              + case when v_roles[v_j] in ('الشيخ','القناص','العمدة','البنت') then 0.45 else 0 end;
            if v_score > v_best then v_best := v_score; v_mafia_target := v_j; end if;
          end loop;
        end if;
      end loop;

      /* البنت تختار حماية متغيرة، ولا تكرر الهدف نفسه ذهنياً على طول المباراة. */
      v_protected := 0;
      for v_i in 1..v_n loop
        if v_alive[v_i] and v_roles[v_i] = 'البنت' then
          v_best := -999;
          for v_j in 1..v_n loop
            if not v_alive[v_j] or v_j = v_i then continue; end if;
            v_score := random() * 1.6
              + case when v_j = v_mafia_target then 1.8 else 0 end
              + case when v_roles[v_j] in ('الشيخ','القناص','العمدة') then 0.35 else 0 end;
            if v_score > v_best then v_best := v_score; v_protected := v_j; end if;
          end loop;
          if v_protected > 0 then v_protections := v_protections + 1; end if;
        end if;
      end loop;

      /* الشيخ يحقق ويحتفظ بالمعلومة الخاصة، وقد يختار توقيت كشفها لاحقاً. */
      for v_i in 1..v_n loop
        if v_alive[v_i] and v_roles[v_i] = 'الشيخ' then
          v_best := -999;
          v_investigated := 0;
          for v_j in 1..v_n loop
            if not v_alive[v_j] or v_j = v_i then continue; end if;
            v_score := coalesce(v_suspicion[v_j],0) + random() * 1.7;
            if v_score > v_best then v_best := v_score; v_investigated := v_j; end if;
          end loop;
          if v_investigated > 0 then
            v_investigations := v_investigations + 1;
            v_sheikh_target := v_investigated;
            v_sheikh_team := case when v_roles[v_investigated]='مافيا' then 'mafia' else 'town' end;
            /* نتيجة الشيخ سرية له وحده؛ لا تتحول إلى معلومة عامة إلا إذا اختار كشفها. */
            if random() < 0.38 then
              v_sheikh_revealed := true;
              v_sheikh_reveals := v_sheikh_reveals + 1;
              if v_sheikh_team='mafia' then
                v_suspicion[v_investigated] := v_suspicion[v_investigated] + 0.9;
              else
                v_suspicion[v_investigated] := greatest(-1.2,v_suspicion[v_investigated] - 0.25);
              end if;
            end if;
            v_scores[v_i] := v_scores[v_i] + case when v_sheikh_team='mafia' then 0.8 else 0.1 end;
          end if;
        end if;
      end loop;

      /* القناص لا يطلق كل ليلة: قد ينتظر، وقد يصيب بريئاً، وله طلقة واحدة. */
      for v_i in 1..v_n loop
        if v_alive[v_i] and v_roles[v_i] = 'القناص' and not v_sniper_used then
          if v_round >= 2 and random() < least(0.72,0.18 + greatest(0,v_suspicion[v_i]) * 0.09) then
            v_best := -999;
            v_sniper_target := 0;
            for v_j in 1..v_n loop
              if not v_alive[v_j] or v_j = v_i then continue; end if;
              v_score := v_suspicion[v_j] + random() * 1.35;
              if v_score > v_best then v_best := v_score; v_sniper_target := v_j; end if;
            end loop;
            if v_sniper_target > 0 then
              v_sniper_used := true;
              v_sniper_shots := v_sniper_shots + 1;
              v_alive[v_sniper_target] := false;
              if v_roles[v_sniper_target] = 'مافيا' then
                v_scores[v_i] := v_scores[v_i] + 3.0;
                v_suspicion[v_sniper_target] := v_suspicion[v_sniper_target] + 2;
              else
                v_scores[v_i] := v_scores[v_i] - 1.4;
              end if;
            end if;
          else
            v_sniper_waits := v_sniper_waits + 1;
          end if;
        end if;
      end loop;

      if v_mafia_target > 0 and v_mafia_target <> v_protected and v_alive[v_mafia_target] then
        v_alive[v_mafia_target] := false;
        for v_i in 1..v_n loop
          if v_alive[v_i] and v_roles[v_i] = 'مافيا' then v_scores[v_i] := v_scores[v_i] + 0.35; end if;
        end loop;
      elsif v_mafia_target > 0 and v_mafia_target = v_protected then
        for v_i in 1..v_n loop
          if v_alive[v_i] and v_roles[v_i] = 'البنت' then v_scores[v_i] := v_scores[v_i] + 1.6; end if;
        end loop;
      end if;

      /* العمدة قد يكشف نفسه قبل التصويت؛ إن كشف، يصبح صوته بثلاثة. */
      if not v_mayor_revealed and v_round >= 2 and random() < 0.38 then
        for v_i in 1..v_n loop
          if v_alive[v_i] and v_roles[v_i] = 'العمدة' then
            v_mayor_revealed := true;
            v_mayor_reveals := v_mayor_reveals + 1;
            v_scores[v_i] := v_scores[v_i] + 0.3;
          end if;
        end loop;
      end if;

      /* نقاش وتمويه: ادعاء دور، دليل ضعيف أو قوي، وبيع شريك المافيا احتمالياً. */
      for v_i in 1..v_n loop
        if not v_alive[v_i] then continue; end if;
        if v_roles[v_i] = 'مافيا' then
          if random() < 0.17 then v_fake_claims := v_fake_claims + 1; end if;
          if random() < 0.16 then
            for v_j in 1..v_n loop
              if v_alive[v_j] and v_roles[v_j] = 'مافيا' and v_j <> v_i then
                v_suspicion[v_j] := v_suspicion[v_j] + 0.8 + random() * 0.9;
                v_scores[v_i] := v_scores[v_i] + 0.35;
                v_betrayals := v_betrayals + 1;
              end if;
            end loop;
          end if;
        elsif random() < 0.08 then
          v_fake_claims := v_fake_claims + 1;
        end if;
      end loop;

      /* تصويت مستقل لكل لاعب؛ المافيا قد تتضامن أو تبيع شريكاً، والبلدة قد تخطئ. */
      v_votes := array_fill(0,array[v_n]);
      v_choice := array_fill(0,array[v_n]);
      v_total_weight := 0;
      for v_i in 1..v_n loop
        if not v_alive[v_i] then continue; end if;
        v_best := -999;
        v_target := 0;
        for v_j in 1..v_n loop
          if not v_alive[v_j] or v_j = v_i then continue; end if;
          v_score := v_suspicion[v_j] * (0.65 + random() * 0.35) + random() * 1.55;
          if v_roles[v_i]='الشيخ' and v_j=v_sheikh_target then
            v_score := v_score + case when v_sheikh_team='mafia' then 3.0 else -1.8 end;
          end if;
          if v_roles[v_i] = 'مافيا' and v_roles[v_j] = 'مافيا' then
            v_score := v_score - 1.15;
            if v_suspicion[v_j] > 0.65 and random() < 0.18 then v_score := v_score + 2.3; end if;
          end if;
          if v_score > v_best then v_best := v_score; v_target := v_j; end if;
        end loop;
        if v_target > 0 then
          v_choice[v_i] := v_target;
          v_weight := case when v_roles[v_i] = 'العمدة' and v_mayor_revealed then 3 else 1 end;
          v_votes[v_target] := v_votes[v_target] + v_weight;
          v_total_weight := v_total_weight + v_weight;
          if v_roles[v_i] <> 'مافيا' and v_roles[v_target] = 'مافيا' then
            v_scores[v_i] := v_scores[v_i] + 0.65;
            v_suspicion[v_target] := v_suspicion[v_target] + 0.2;
          elsif v_roles[v_i] <> 'مافيا' and v_roles[v_target] <> 'مافيا' then
            v_scores[v_i] := v_scores[v_i] - 0.12;
          end if;
        end if;
      end loop;

      v_max_votes := 0;
      v_elim := 0;
      for v_i in 1..v_n loop
        if v_alive[v_i] and v_votes[v_i] > v_max_votes then
          v_max_votes := v_votes[v_i];
          v_elim := v_i;
        elsif v_alive[v_i] and v_votes[v_i] = v_max_votes and v_max_votes > 0 then
          v_elim := 0;
        end if;
      end loop;
      if v_elim > 0 and v_max_votes > floor(v_total_weight / 2.0) then
        v_alive[v_elim] := false;
        for v_i in 1..v_n loop
          if v_alive[v_i] and v_choice[v_i] = v_elim then
            if v_roles[v_elim] = 'مافيا' then v_scores[v_i] := v_scores[v_i] + 1.5;
            else v_scores[v_i] := v_scores[v_i] - 0.2; end if;
          end if;
        end loop;
      else
        v_no_majority := v_no_majority + 1;
      end if;

      v_mafia_count := 0;
      v_town_count := 0;
      for v_i in 1..v_n loop
        if v_alive[v_i] then
          if v_roles[v_i] = 'مافيا' then v_mafia_count := v_mafia_count + 1;
          else v_town_count := v_town_count + 1; end if;
        end if;
      end loop;
      if v_mafia_count = 0 then v_winner := 'town';
      elsif v_mafia_count >= v_town_count then v_winner := 'mafia'; end if;
    end loop;

    if v_winner is null then
      v_mafia_count := 0;
      v_town_count := 0;
      for v_i in 1..v_n loop
        if v_alive[v_i] then
          if v_roles[v_i] = 'مافيا' then v_mafia_count := v_mafia_count + 1;
          else v_town_count := v_town_count + 1; end if;
        end if;
      end loop;
      v_winner := case when v_mafia_count >= v_town_count then 'mafia' else 'town' end;
    end if;

    select jsonb_object_agg(role_name, role_count)
      into v_role_mix
      from (select x as role_name,count(*) as role_count from unnest(v_roles) x group by x) q;
    v_tactics := jsonb_build_object(
      'simulation','self-play-v2',
      'role_mix',v_role_mix,
      'mafia_betrayals',v_betrayals,
      'fake_role_claims',v_fake_claims,
      'sniper_shots',v_sniper_shots,
      'sniper_waits',v_sniper_waits,
      'mayor_reveals',v_mayor_reveals,
      'sheikh_investigations',v_investigations,
      'sheikh_public_reveals',v_sheikh_reveals,
      'girl_protections',v_protections,
      'no_majority_votes',v_no_majority,
      'strategy_variation',jsonb_build_array('ضغط مبكر','تمويه هادئ','بيع شريك','ادعاء دور','انتظار القناص','كشف العمدة','اتهام مبني على قرائن','تصويت مضاد')
    );

    insert into public.mafia_bot_training_runs(rounds,winner,players,summary)
    values(v_round,v_winner,to_jsonb(v_names),v_tactics)
    returning id into v_run_id;

    for v_i in 1..v_n loop
      v_team := case when v_roles[v_i] = 'مافيا' then 'mafia' else 'town' end;
      v_role := v_roles[v_i];
      v_survived := v_alive[v_i];
      v_personal_won := v_team = v_winner;
      v_decision_score := coalesce(v_scores[v_i],0)
        + case when v_personal_won then 2.0 else -0.6 end
        + case when v_survived then 0.45 else 0 end;
      if v_roles[v_i] = 'القناص' and v_sniper_used and v_sniper_shots > 0 then
        v_decision_score := v_decision_score + case when v_scores[v_i] > 0 then 0.6 else -0.5 end;
      end if;

      select traits,learned_patterns into v_trait,v_patterns
        from public.mafia_bot_learning where bot_name=v_names[v_i];
      v_aggression := coalesce((v_trait->>'aggression')::numeric,0.5);
      v_caution := coalesce((v_trait->>'caution')::numeric,0.5);
      v_deception := coalesce((v_trait->>'deception')::numeric,0.5);
      v_cooperation := coalesce((v_trait->>'cooperation')::numeric,0.5);
      v_memory := coalesce((v_trait->>'memory')::numeric,0.5);

      v_strategy := case
        when v_roles[v_i] = 'مافيا' and v_betrayals > 0 then 'مناورة بيع شريك محتملة'
        when v_roles[v_i] = 'القناص' and v_sniper_shots = 0 then 'احتفاظ بالطلقة وانتظار دليل أقوى'
        when v_roles[v_i] = 'العمدة' and v_mayor_revealed then 'كشف الهوية وتفعيل وزن التصويت الثلاثي'
        when v_roles[v_i] = 'الشيخ' then 'تحقيق سري وتحديث الشك'
        when v_roles[v_i] = 'البنت' then 'حماية متغيرة بحسب الخطر'
        when v_roles[v_i] = 'الولد' then 'مراقبة اتجاه الشك والتصويت'
        else 'تبديل بين الضغط والهدوء والدفاع'
      end;
      v_note := 'دور '||v_role||'؛ نتيجة الفريق='||v_winner||'؛ الاستراتيجية='||v_strategy;

      insert into public.mafia_bot_learning(
        bot_name,games_played,wins,losses,learning_level,traits,learned_patterns,observations,last_learning_at,updated_at
      )
      values(
        v_names[v_i],1,case when v_personal_won then 1 else 0 end,case when v_personal_won then 0 else 1 end,
        2,
        jsonb_build_object(
          'aggression',least(0.95,greatest(0.05,v_aggression + case when v_decision_score > 1.5 then 0.004 else -0.002 end)),
          'caution',least(0.95,greatest(0.05,v_caution + case when v_survived then 0.003 else -0.002 end)),
          'deception',least(0.95,greatest(0.05,v_deception + case when v_roles[v_i]='مافيا' and v_personal_won then 0.004 else 0 end)),
          'cooperation',least(0.95,greatest(0.05,v_cooperation + case when v_personal_won then 0.003 else -0.002 end)),
          'memory',least(0.95,greatest(0.05,v_memory + case when v_decision_score > 1 then 0.003 else -0.001 end))
        ),
        jsonb_build_object(
          'successful_moves',case when v_decision_score>1 then jsonb_build_array(v_note) else '[]'::jsonb end,
          'failed_moves',case when v_decision_score<=0 then jsonb_build_array(v_note) else '[]'::jsonb end,
          'human_tactics',coalesce(v_patterns->'human_tactics','[]'::jsonb),
          'style_notes',coalesce(v_patterns->'style_notes','[]'::jsonb),
          'self_play_notes',coalesce(v_patterns->'self_play_notes','[]'::jsonb)||jsonb_build_array(v_note)
        ),
        v_round,now(),now()
      )
      on conflict(bot_name) do update set
        games_played=public.mafia_bot_learning.games_played+1,
        wins=public.mafia_bot_learning.wins+case when excluded.wins>0 then 1 else 0 end,
        losses=public.mafia_bot_learning.losses+case when excluded.losses>0 then 1 else 0 end,
        learning_level=least(100,1+floor((public.mafia_bot_learning.games_played+1)/8.0)::int),
        observations=public.mafia_bot_learning.observations+excluded.observations,
        traits=excluded.traits,
        learned_patterns=jsonb_set(
          jsonb_set(
            jsonb_set(coalesce(public.mafia_bot_learning.learned_patterns,'{}'::jsonb),
              '{successful_moves}',
              (coalesce(public.mafia_bot_learning.learned_patterns->'successful_moves','[]'::jsonb)||coalesce(excluded.learned_patterns->'successful_moves','[]'::jsonb)),'true'::boolean),
            '{failed_moves}',
            (coalesce(public.mafia_bot_learning.learned_patterns->'failed_moves','[]'::jsonb)||coalesce(excluded.learned_patterns->'failed_moves','[]'::jsonb)),'true'::boolean),
          '{self_play_notes}',
          public.mafia_jsonb_tail(coalesce(public.mafia_bot_learning.learned_patterns->'self_play_notes','[]'::jsonb)||jsonb_build_array(v_note),30),'true'::boolean),
        last_learning_at=now(),updated_at=now();

      insert into public.mafia_bot_training_decisions(run_id,bot_name,team,won,survived,score,role)
      values(v_run_id,v_names[v_i],v_team,v_personal_won,v_survived,v_decision_score,v_role);
    end loop;

    v_results := v_results || jsonb_build_array(jsonb_build_object(
      'run_id',v_run_id,'winner',v_winner,'rounds',v_round,'bots',v_n,'tactics',v_tactics
    ));
  end loop;

  return jsonb_build_object('games_run',p_games,'results',v_results,'engine','self-play-v2');
end
$function$
;
