import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json"
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: cors });

function keyFromEnv(name: string, legacy: string) {
  const direct = Deno.env.get(legacy);
  if (direct) return direct;
  try {
    const map = JSON.parse(Deno.env.get(name) || "{}");
    return map.default || Object.values(map)[0] || "";
  } catch { return ""; }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "POST only" }, 405);

  const auth = req.headers.get("Authorization") || "";
  const token = auth.replace(/^Bearer\s+/i, "");
  if (!token) return reply({ error: "يلزم تسجيل الدخول." }, 401);

  const url = Deno.env.get("SUPABASE_URL") || "";
  const publishable = keyFromEnv("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY");
  const secret = keyFromEnv("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !publishable || !secret) return reply({ error: "إعدادات الخادم غير مكتملة." }, 500);

  const userClient = createClient(url, publishable, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { data: userData, error: userError } = await userClient.auth.getUser(token);
  if (userError || !userData.user) return reply({ error: "جلسة الدخول غير صالحة." }, 401);

  const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
  let input: { room_id?: string; bot_player_id?: string; mode?: string };
  try { input = await req.json(); } catch { return reply({ error: "بيانات الطلب غير صحيحة." }, 400); }
  if (!input.room_id || !input.bot_player_id) return reply({ error: "بيانات الغرفة أو البوت ناقصة." }, 400);

  const { data: room, error: roomError } = await admin.from("mafia_rooms")
    .select("id,host_user_id,phase,round_no,status,settings").eq("id", input.room_id).maybeSingle();
  if (roomError || !room) return reply({ error: "الغرفة غير موجودة." }, 404);
  if (room.host_user_id !== userData.user.id) return reply({ error: "هذه الخطوة متاحة لمضيف الغرفة فقط." }, 403);
  const defenseMode = input.mode === "defense";
  const defenseTargetId = String(room.settings?.defense_player_id || "");
  if (room.status !== "playing" || (defenseMode ? room.phase !== "voting" || room.settings?.ballot_stage !== "defense" || defenseTargetId !== input.bot_player_id : room.phase !== "day")) return reply({ error: "هذه المداخلة غير متاحة في المرحلة الحالية." }, 409);

  const { data: bot, error: botError } = await admin.from("mafia_room_players")
    .select("id,display_name,seat_no,alive,is_bot").eq("id", input.bot_player_id)
    .eq("room_id", room.id).maybeSingle();
  if (botError || !bot || !bot.is_bot || !bot.alive) return reply({ error: "هذا اللاعب ليس بوتاً حياً في الغرفة." }, 400);

  const baseUrl = Deno.env.get("MAFIA_LLM_BASE_URL") || "";
  const apiKey = Deno.env.get("MAFIA_LLM_API_KEY") || "";
  const model = Deno.env.get("MAFIA_LLM_MODEL") || "";
  const { data: profile } = await admin.from("mafia_bot_learning").select("*").eq("bot_name", bot.display_name).maybeSingle();

  const { data: role } = await admin.from("mafia_private_roles")
    .select("role_name,team").eq("room_id", room.id).eq("player_id", bot.id).maybeSingle();
  const [{ data: events }, { data: memory }] = await Promise.all([
    admin.from("mafia_game_events").select("id,round_no,phase,actor_player_id,target_player_id,event_type,body,visibility,metadata,created_at")
      .eq("room_id", room.id).in("visibility", role?.team === "mafia" ? ["public", "mafia"] : ["public"])
      .order("id", { ascending: false }).limit(100),
    admin.from("mafia_bot_memories").select("memory,suspicion,strategy,last_event_id")
      .eq("room_id", room.id).eq("bot_player_id", bot.id).maybeSingle()
  ]);
  const { data: roster } = await admin.from("mafia_room_players")
    .select("id,display_name,seat_no,alive,is_bot,owner_user_id,user_id").eq("room_id", room.id).order("seat_no");
  const humanOwnerIds = [...new Set((roster || []).filter((p:any)=>!p.is_bot && (p.owner_user_id || p.user_id))
    .map((p:any)=>String(p.owner_user_id || p.user_id)))];
  let longTermPlayerProfiles:any[] = [];
  if (humanOwnerIds.length) {
    const { data: playerProfiles } = await admin.from("mafia_player_style_memory")
      .select("owner_user_id,display_name,games_seen,messages_seen,accusation_count,defense_count,votes_cast,role_claims,recent_public_messages,last_game_rounds")
      .in("owner_user_id",humanOwnerIds);
    longTermPlayerProfiles = playerProfiles || [];
  }
  const longTermByOwner = new Map(longTermPlayerProfiles.map((p:any)=>[String(p.owner_user_id),p]));
  const opponentStyleContext = (roster || []).filter((p:any)=>!p.is_bot && (p.owner_user_id || p.user_id))
    .map((p:any)=>{
      const profile:any = longTermByOwner.get(String(p.owner_user_id || p.user_id));
      return profile ? {
        player:p.display_name,games_seen:profile.games_seen,messages_seen:profile.messages_seen,
        accusation_rate:Number(profile.accusation_count||0)/Math.max(1,Number(profile.messages_seen||0)),
        defense_rate:Number(profile.defense_count||0)/Math.max(1,Number(profile.messages_seen||0)),
        role_claim_history:profile.role_claims,recent_public_messages:profile.recent_public_messages
      } : null;
    }).filter(Boolean);
  const names = new Map((roster || []).map((p: any) => [p.id, p.display_name]));
  let mafiaTeammates: string[] = [];
  if (role?.team === "mafia") {
    const { data: teamRows } = await admin.from("mafia_private_roles")
      .select("player_id").eq("room_id", room.id).eq("team", "mafia");
    mafiaTeammates = (teamRows || []).filter((x: any) => x.player_id !== bot.id)
      .map((x: any) => names.get(x.player_id)).filter(Boolean) as string[];
  }
  const chronologicalEvents = (events || []).slice().reverse();
  const history = chronologicalEvents.map((e: any) => ({
    id: e.id, round: e.round_no, phase: e.phase, type: e.event_type,
    actor: names.get(e.actor_player_id) || "النظام",
    target: names.get(e.target_player_id) || null, text: e.body || null,
    visibility: e.visibility
  }));
  // Offline evidence-based strategy brain: persistent per-bot memory, no external model.
  if (!baseUrl || !apiKey || !model) {
    const alive = (roster || []).filter((p: any) => p.alive && p.id !== bot.id);
    const teammateSet = new Set(mafiaTeammates);
    /* المافيا تستطيع اتهام شريكها علناً كخطة تضحية أو تمويه؛ معرفة الشريك لا تمنعها من اختياره هدفاً للنقاش. */
    const candidates = alive;
    const messages = history.filter((e: any) => e.type === "message" && e.text);
    const votes = history.filter((e: any) => e.type === "vote" && e.actor && e.target);
    const nameHits = new Map<string, number>();
    const accusationHits = new Map<string, number>();
    const defenseHits = new Map<string, number>();
    const statements: Record<string, Array<{target:string, stance:string, round:number, quote:string}>> = {};
    const claims: Array<{speaker:string, role:string, round:number}> = [];
    const roleWords = ["الشيخ","البنت","القناص","العمدة","الولد","مواطن","مافيا"];
    const accuseRx = /(أشك|شاكك|شاكّة|متهم|اتهام|مافيا|صوّت ضد|صوت ضد|لازم نطلع|مشبوه|كذاب|عم يكذب|ما بضمنه|مو واثق فيه|حاسس عليه|عليه شك|عليه علامة استفهام|بدي أطلعه)/i;
    const defendRx = /(بريء|بريئة|مو مافيا|مش مافيا|ما بظن|ما أظن|دافع عن|معه حق|اتهامه مو|ظلم|ضمنته صالح|بضمنه|واثق فيه|مو شاكك فيه|ما بشك فيه|مستبعده|أنا معه)/i;
    const negatedAccuseRx = /(مو مافيا|مش مافيا|ما أتهم|ما بتهم|ما بشك|ما أشك|مو متهم|مو شاكك فيه|ما بشك فيه)/i;
    for (const ev of messages) {
      const body = String(ev.text);
      for (const p of candidates) {
        if (!body.includes(p.display_name)) continue;
        nameHits.set(p.display_name,(nameHits.get(p.display_name)||0)+1);
        const around = body.slice(Math.max(0,body.indexOf(p.display_name)-65),Math.min(body.length,body.indexOf(p.display_name)+p.display_name.length+95));
        let stance = "mention";
        if (defendRx.test(around)) { stance = "defend"; defenseHits.set(p.display_name,(defenseHits.get(p.display_name)||0)+1); }
        else if (accuseRx.test(around) && !negatedAccuseRx.test(around)) { stance = "accuse"; accusationHits.set(p.display_name,(accusationHits.get(p.display_name)||0)+1); }
        const author = String(ev.actor || "لاعب");
        statements[author] ||= [];
        statements[author].push({target:p.display_name,stance,round:Number(ev.round||room.round_no),quote:around.slice(0,130)});
      }
      for (const rw of roleWords) {
        const claimRx = new RegExp("(أنا|انا|بصفتي|كـ|ك)\\s*"+rw);
        if (claimRx.test(body)) claims.push({speaker:String(ev.actor||"لاعب"),role:rw,round:Number(ev.round||room.round_no)});
      }
    }
    const contradictions: string[] = [];
    for (const [author, rows] of Object.entries(statements)) {
      const byTarget: Record<string,string> = {};
      for (const row of rows) {
        const old = byTarget[row.target];
        if (old && old !== row.stance && row.stance !== "mention" && old !== "mention") {
          contradictions.push(author+" غيّر موقفه تجاه "+row.target+" بين اتهام ودفاع.");
        }
        if (row.stance !== "mention") byTarget[row.target]=row.stance;
      }
    }
    const voteConflicts: string[] = [];
    for (const v of votes) {
      const prior = (statements[v.actor]||[]).filter(x=>x.target===v.target && x.stance!=="mention").slice(-1)[0];
      if (prior && prior.stance==="defend") voteConflicts.push(v.actor+" صوّت ضد "+v.target+" بعد أن دافع عنه.");
      if (prior && prior.stance==="accuse") nameHits.set(v.target,(nameHits.get(v.target)||0)+1.5);
    }
    const claimCounts = new Map<string,Set<string>>();
    const claimsBySpeaker = new Map<string,Set<string>>();
    for (const c of claims) {
      claimCounts.set(c.role,claimCounts.get(c.role)||new Set()); claimCounts.get(c.role)!.add(c.speaker);
      claimsBySpeaker.set(c.speaker,claimsBySpeaker.get(c.speaker)||new Set()); claimsBySpeaker.get(c.speaker)!.add(c.role);
    }
    const multipleClaims = [...claimCounts.entries()].filter(([,people])=>people.size>1).map(([r,people])=>r+" ادّعاه أكثر من لاعب: "+[...people].join(" و"));
    for (const [speaker,roles] of claimsBySpeaker) {
      if (roles.size>1) contradictions.push(speaker+" غيّر ادعاءه عن دوره من "+[...roles].join(" إلى ")+" بين المداخلات.");
    }
    const priorBeliefs = memory?.memory?.beliefs || {};
    const investigations = memory?.memory?.investigations || [];
    const latestInvestigation = investigations.slice(-1)[0];
    const recentTimeline = memory?.memory?.timeline || [];
    const recentTargets = new Set(recentTimeline.slice(-4).map((x:any)=>x.target).filter(Boolean));
    const traits = profile?.traits || {aggression:0.5,caution:0.5,deception:0.5,cooperation:0.5,memory:0.5};
    const aggression = Number(traits.aggression ?? 0.5);
    const caution = Number(traits.caution ?? 0.5);
    const deception = Number(traits.deception ?? 0.5);
    const cooperation = Number(traits.cooperation ?? 0.5);
    const sorted = candidates.map((p:any)=>{
      const old = Number(priorBeliefs[p.display_name]?.suspicion||0);
      const finding = investigations.filter((x:any)=>x.target===p.display_name).slice(-1)[0];
      const findingWeight = finding ? (finding.team==="mafia" ? 3.5 : finding.team==="town" ? -1.8 : 0) : 0;
      const score = (accusationHits.get(p.display_name)||0)*2.2
        - (defenseHits.get(p.display_name)||0)*0.9 + old*0.25 + findingWeight
        - (recentTargets.has(p.display_name)?1.15:0);
      return {...p,score};
    }).sort((a:any,b:any)=>b.score-a.score);
    const boyTopAccused = [...accusationHits.entries()]
      .filter(([name])=>candidates.some((p:any)=>p.display_name===name&&p.id!==bot.id))
      .sort((a,b)=>b[1]-a[1])[0] || null;
    const humanMessages = messages.filter((ev:any)=>{const author=(roster || []).find((p:any)=>p.display_name===ev.actor);return !!author && !author.is_bot && Number(ev.round)===Number(room.round_no);});
    const rememberedStyleFor = (name:string) => opponentStyleContext.find((x:any)=>x.player===name) || null;
    const rememberedTarget = target ? rememberedStyleFor(target.display_name) : null;
    const hasHumanEvidence = humanMessages.length > 0;
    const humanAccused = new Set<string>();
    for (const ev of humanMessages) {
      const body = String(ev.text || "");
      for (const p of candidates) {
        const at = body.indexOf(p.display_name);
        if (at < 0) continue;
        const around = body.slice(Math.max(0,at-65),Math.min(body.length,at+p.display_name.length+95));
        if (accuseRx.test(around) && !negatedAccuseRx.test(around)) humanAccused.add(p.display_name);
      }
    }
    const target = hasHumanEvidence ? (sorted.find((p:any)=>humanAccused.has(p.display_name)) || null) : null;
    const styleSeed = [...bot.display_name].reduce((n,ch)=>n+ch.charCodeAt(0),room.round_no*37+chronologicalEvents.length*11)+Number(profile?.observations||0);
    const styles = ["محلل يربط الأحداث","محقق هادئ","هجومي يفتح الاتهام","مدافع يختبر الأدلة","مراوغ اجتماعي","مراقب قليل الكلام"];
    const style = styles[Math.abs(styleSeed)%styles.length];
    const strongestContradiction = hasHumanEvidence ? (contradictions[0] || voteConflicts[0] || null) : null;
    const topName = target?.display_name || alive[0]?.display_name || "باقي اللاعبين";
    const roll = (Math.abs(styleSeed*13)%100)/100;
    let mode = "analysis";
    if (role?.team === "mafia") {
      if (roll < deception*0.55) mode = "misdirect";
      else if (roll < deception*0.55 + aggression*0.25) mode = "accuse";
      else if (roll < deception*0.55 + aggression*0.25 + caution*0.25) mode = "question";
      else mode = "pass";
    } else {
      if (roll < aggression*0.30) mode = "accuse";
      else if (roll < aggression*0.30 + caution*0.25) mode = "analysis";
      else if (roll < aggression*0.30 + caution*0.25 + cooperation*0.25) mode = "defend";
      else mode = "question";
    }
    const openers = ["خليني أربط اللي صار من أول الجولة.","في تفصيل صغير يمكن مرق علينا.","أنا مو مستعجل بالحكم، بس عندي ملاحظة.","خلونا نسمع بعض ونقارن الكلام بالفعل.","بدي افتح نقطة للنقاش قبل التصويت."];
    const opener = openers[Math.abs(styleSeed*7)%openers.length];
    if (!hasHumanEvidence) mode = "analysis";
    let speech = "";
    if (defenseMode) {
      const targetName = bot.display_name;
      const lastHuman = humanMessages[humanMessages.length - 1];
      const quote = lastHuman ? " وبدي رد على كلام "+lastHuman.actor+" تحديداً: "+String(lastHuman.text||"").slice(0,150)+"؛ هاد الكلام ما بيجاوب لحاله عن سبب ترشيحي." : "";
      const contradictionLine = strongestContradiction ? " وفي نقطة انحكت عني بدي وضحها: "+strongestContradiction+"، بس خلونا نفرّق بين اختلاف بالتذكر وبين دليل فعلي على المافيا." : " لحد الآن ما سمعت دليل مباشر يثبت عليّ فعل محدد؛ أغلب اللي وصلني هو تجميع شكوك وانطباعات، وهاد لازم نفحصه بهدوء.";
      const alternate = candidates.find((p:any)=>p.id!==bot.id&&p.alive);
      const longDefense = Math.abs(styleSeed*37)%100 < 58;
      const lines = [
       "أنا بعرف إن اسمي طلع فوق بالترشيح، وما رح أتهرب من الجواب ولا أطلب منكم تسكتوا عن الشك. بس بدي تعطوني فرصة أحكي الصورة كاملة قبل ما تحسموا.",
       "راجعوا تسلسل الجولة: مين فتح الاتهام أولاً، ومين تبنّى الكلام بعده، ومين غيّر موقفه لما صار في ضغط. أحياناً المجموعة بتكرر نفس الفكرة لحد ما تصير كأنها حقيقة، مع إنها ممكن تكون مبنية على استنتاج واحد ضعيف.",
       "إذا أنا فعلاً عم كذب، اسألوني سؤال محدد عن موقف سابق أو عن تصويت، وأنا جاوب عليه. أما إننا نطلع لاعب بس لأنه صار اسمه متداول، فهاد ممكن يخدم المافيا أكتر مما يخدم البلدة.",
       alternate ? "وبدي كمان ما نغفل عن "+alternate.display_name+"؛ مو عم اتهمه بشكل قاطع، بس بدي نفحص ليش كان موقفه هادئ أو ليش مشي مع اتجاه الاتهام من دون ما يضيف دليل مستقل." : "وبدي نرجع لكل لاعب شو قال وشو عمل، مو نكتفي باسم واحد وننسى باقي المجلس.",
       "أنا ما عم قول إني فوق الشك، كلنا لازم نكون قابلين للمراجعة. بس إذا طلعتوني هلأ من دون ما تربطوا كلامي بتصرف واضح، ممكن تخسروا لاعب كان قادر يساعدكم بالجولات الجاية.",
       "في فرق بين واحد انكشف تناقضه، وواحد انحشر لأن التصويت تجمع عليه. إذا عندكم تناقض محدد قولوه باسمه، وإذا ما عندكم خلونا نعيد وزن الأدلة بدل ما نخلط كثرة الأصوات مع صحة الاتهام.",
       "وبالنسبة للي عم يقول إن دفاعي طويل أو إني عم حاول أشتتكم، هاد لحاله مو إثبات. أحياناً اللاعب البريء بيكون عنده تفاصيل كتيرة لأنه عم يحاول يفهم كيف وصل اسمه لهون، والكذاب كمان ممكن يحكي بثقة؛ لذلك قارنوا الوقائع مو نبرة الصوت.",
       "أنا بطلب منكم شغلة واحدة: لا تعطوا المافيا هدية مجانية بقرار مستعجل. اسمعوا الردود، راقبوا مين عم يهرب من السؤال، ومين عم يبدل رأيه حسب اتجاه الأغلبية.",
       "إذا بدكم تغيّروا تصويتكم، غيّروه لأنكم اقتنعتوا بدليل أقوى، مو لأن صوتي ارتفع أو لأن حدا ضغط عليكم. وإذا بقي الشك عليّ بعد هالنقاش، القرار إلكن وأنا بتحمل نتيجته.",
       "وخلوني اسأل سؤال واضح للمجلس: مين عنده دليل من تصرفاتي أنا، مو من كلام شخص تاني عني؟ بدي أسمع الاسم والسبب حتى جاوب عليه مباشرة."
      ];
      const count = longDefense ? 9 + Math.abs(styleSeed*41)%2 : 4 + Math.abs(styleSeed*43)%2;
      speech = lines.slice(0,count).join(" ")+quote+contradictionLine;
      if (role?.team === "mafia" && longDefense) speech += " لا تخلوا حدا يحوّل النقاش من سؤال الدليل إلى سؤال مين صوته أعلى؛ خلونا نراجع كل واحد بنفس المعيار، حتى لو كان الاتهام مريح للبعض.";
    }
    const defenseSpeech = speech;
    const canRevealMafiaFinding = role?.role_name === "الشيخ"
      && latestInvestigation?.team === "mafia"
      && candidates.some((p:any)=>p.display_name===latestInvestigation.target)
      && (Math.abs(styleSeed*19)%100) < Math.round(35+caution*45);
    const canUseTownFinding = role?.role_name === "الشيخ"
      && latestInvestigation?.team === "town"
      && candidates.some((p:any)=>p.display_name===latestInvestigation.target)
      && (Math.abs(styleSeed*23)%100) < Math.round(20+caution*35);
    if (canRevealMafiaFinding) {
      speech = opener+" في نتيجة من تحرك الليل ما بدي أتجاهلها: عندي سبب قوي أرفع الشك حول "+latestInvestigation.target+". ما رح أطلب منكم تصدقوني بلا نقاش، بس بدي نراجع كلامه وتصويته ونسمع رده.";
    } else if (canUseTownFinding) {
      speech = opener+" بدي انتبهكم لشغلة: عندي سبب يخليني أستبعد "+latestInvestigation.target+" من دائرة الشك حالياً. مو معناته نوقف التفكير، بس خلونا نراجع مين عم يوجّه الاتهامات بعيداً عنه.";
    } else if (strongestContradiction && mode !== "misdirect") {
      speech = opener+" "+strongestContradiction+" هاي نقطة لازم نوقف عندها ونسمع التوضيح قبل التصويت.";
    } else if (hasHumanEvidence && multipleClaims.length) {
      speech = opener+" "+multipleClaims[0]+". ما فينا نصدق ادعاء الدور لحاله؛ بدي كل واحد يشرح شو اللي خلاه يكشف هالمعلومة وهل كلامه متناسق مع اللي قاله قبل.";
    } else if (mode==="defend" && target) {
      speech = opener+" أنا بدي خفف الشك عن "+topName+". لحد الآن ذكر اسمه مو دليل كافي، وما شفت تناقض واضح يثبت إنه مافيا. خلونا نسمع دفاعه ونقارن كلامه بتصويته.";
    } else if (mode==="question" && humanMessages.length) {
      const lastHuman = humanMessages[humanMessages.length-1];
      speech = opener+" سمعت مداخلة "+lastHuman.actor+"، وبدي أفهم قصده من آخر نقطة قبل ما كوّن رأيي. فيك توضح الدليل أو السبب اللي بنيت عليه كلامك؟";
    } else if (mode==="misdirect" && role?.team==="mafia") {
      const other = candidates.find((p:any)=>p.display_name!==topName);
      speech = opener+" حاسس إن النقاش عم يعلق باسم "+(other?.display_name||topName)+" من دون ما نفحص باقي التصرفات. خلونا نراجع مين عم يحرّك الاتهامات ومين عم يساير التصويت.";
    } else if (target) {
      const evidence = [];
      if ((accusationHits.get(topName)||0)>0) evidence.push("اسمه تكرر ضمن الاتهامات");
      
      if ((defenseHits.get(topName)||0)>0) evidence.push("وفي ناس دافعت عنه");
      speech = opener+" "+topName+" "+(evidence.length?evidence.join("، "):"صار محور الحديث")+"؛ مو عم قول إنه مافيا بشكل مؤكد، بس بدي منه يفسر موقفه ونشوف إذا كلامه متناسق مع تصويته.";
    } else {
      speech = opener+" لسه ما سمعت مداخلات كافية ولا عندي دليل حقيقي على أي لاعب. خلونا نسمع كلام بعض أول، وبعدها منربط المواقف والتصويت قبل ما نوجّه أي اتهام.";
    }
    if (defenseMode) speech = defenseSpeech;
    if (role?.team==="mafia" && teammateSet.size && !speech.includes("زميلي")) {
      speech += " وبالنسبة إلي الأفضل ما نستعجل، لأن توجيه الشك بشكل جماعي ممكن يخلينا نغفل عن التناقضات الحقيقية.";
    }
    if (role?.role_name==="الولد" && boyTopAccused && Math.abs(styleSeed*31)%100<55) {
      speech += " وعندي إشارة خاصة من دوري: "+boyTopAccused[0]+" هو الأكثر تعرضاً للاتهام بهالجولة، بس كثرة الاتهام مو إثبات إنه مافيا؛ ممكن يكون بريئاً والكل ماشي وراء بعضه.";
    }
    const learned = profile?.learned_patterns || {successful_moves:[],failed_moves:[],human_tactics:[],style_notes:[]};
    const recentPatterns = messages.slice(-12).map((e:any)=>String(e.text).slice(0,180));
    const nextPatterns = {...learned,human_tactics:[...(learned.human_tactics||[]),...recentPatterns].slice(-30),
      style_notes:[...(learned.style_notes||[]),style].slice(-20)};
    const nextBeliefs = Object.fromEntries(sorted.slice(0,8).map((p:any)=>[p.display_name,{suspicion:Number(p.score.toFixed(2)),reason:"تجميع ذكر الاسم والاتهام والدفاع والتصويت"}]));
    const oldTimeline = memory?.memory?.timeline || [];
    const duplicateRecent = recentTimeline.slice(-8).some((x:any)=>String(x.speech||"").trim()===speech.trim());
    if (duplicateRecent) speech = "خليني غيّر زاوية التحليل: " + (strongestContradiction || (messages.length ? "آخر مداخلة كانت من "+messages[messages.length-1].actor+"، وبدي أفهم سبب هالموقف قبل ما أحكم." : "ما بدي أعيد الاتهام السابق؛ خلونا نراجع التصويت والأدلة الجديدة."));
    if (rememberedTarget && Number(rememberedTarget.games_seen)>=2 && Math.abs(styleSeed*29)%5===0) {
      const accusationRate=Number(rememberedTarget.accusation_rate||0);
      const defenseRate=Number(rememberedTarget.defense_rate||0);
      const oldStyle=accusationRate>0.35?"يميل سابقاً لفتح الاتهام بسرعة":defenseRate>0.3?"يميل سابقاً للدفاع عن الآخرين": "كان أسلوبه السابق متوازناً";
      speech += " وبالمناسبة، بتذكر من مباريات سابقة إن "+target.display_name+" "+oldStyle+"؛ بس هاد وصف لأسلوبه مو دليل على كرتو الحالي، ولازم نحكم على تصرفه بهالجولة.";
    }
    const thread = messages.slice(-3);
    const latestMessage = thread[thread.length-1];
    if (!defenseMode && Math.abs(styleSeed*53)%100 < 28) {
      const older = thread.length>1 ? thread[thread.length-2] : null;
      const latestVote = votes[votes.length-1];
      const extended = [
        "خليني ما أختصر الموضوع باسم واحد، لأن اللعبة مو مين صوته أعلى؛ اللعبة مين روايته بتضل متماسكة لما نقارنها مع اللي صار قبل شوي ومع اللي صار بالجولة الماضية.",
        older && latestMessage ? "أنا عم قارن بين كلام "+older.actor+" لما قال: «"+String(older.text||"").slice(0,90)+"» وبين كلام "+latestMessage.actor+" بعده: «"+String(latestMessage.text||"").slice(0,90)+"». بدي أعرف إذا صار في جواب حقيقي أو بس انتقلنا لموضوع جديد." : "إذا ما عنا مداخلات كافية، ما لازم نخترع يقين. خلونا نسمع كل لاعب ونشوف إذا كلامه بيضيف معلومة جديدة أو بس يعيد نفس الاتهام.",
        latestVote ? "وفي التصويت، آخر اتجاه ظاهر كان نحو "+latestVote.target+". هاد بيعطينا سؤال مهم: هل الناس وصلت لنفس النتيجة من أدلة مستقلة، أو بعضنا مشي وراء بعض؟" : "وبالنسبة للتصويت، لازم ننتبه إذا أصواتنا مبنية على قناعة مستقلة أو على تكرار رأي أول شخص فتح الاتهام.",
        "أنا ممكن أكون غلطان، وما عندي مشكلة أغيّر رأيي إذا ظهر تناقض أقوى. بس كمان ما بدي نعتبر الدفاع اعتراف، ولا نعتبر الثقة بالنفس براءة، ولا نعتبر التردد دليل إدانة.",
        "خلونا نسأل كل واحد سؤال واضح ونطلب منه يجاوب على نفس السؤال، وبعدها نقارن الإجابات. اللي بيتهرب من نقطة محددة منرجعله، واللي بيقدم تفسير منطقي منسجل هالشي وما مننساه بالجولة الجاية.",
        "والأهم ما ننسى مين كان عم يوجّه النقاش ومين كان عم يراقب بصمت ومين غيّر موقفه بعد ما سمع اسم مرشح. هاي تفاصيل صغيرة بس لما نجمعها بتعطينا صورة أوسع من مجرد تصويت واحد."
      ].filter(Boolean);
      speech=(speech+" "+extended.join(" ")).slice(0,2400);
    }
    if (thread.length >= 2 && latestMessage && latestMessage.actor !== bot.display_name) {
      const previous = thread[thread.length-2];
      const linkModes = [
        "أنا بدي أربط كلام "+previous.actor+" مع مداخلة "+latestMessage.actor+". ",
        "في نقطة مشتركة بين اللي قاله "+previous.actor+" ورد "+latestMessage.actor+". ",
        "خلونا ما نفصل كلام "+latestMessage.actor+" عن الملاحظة اللي طرحها "+previous.actor+". "
      ];
      const linkSeed = Math.abs(styleSeed*17 + thread.length*31) % linkModes.length;
      const lastText = String(latestMessage.text || "").replace(/\\s+/g," ").slice(0,105);
      const priorText = String(previous.text || "").replace(/\\s+/g," ").slice(0,80);
      if (lastText && priorText && !speech.includes(latestMessage.actor)) {
        speech += " " + linkModes[linkSeed] + previous.actor+" قال: «"+priorText+"»، وبعدها "+latestMessage.actor+" قال: «"+lastText+"». بدي أفهم إذا الرد جاوب على النقطة فعلاً أو غيّر اتجاه الحديث.";
      } else if (mode==="question" && lastText) {
        speech += " وبدي اسأل "+latestMessage.actor+" عن آخر نقطة: "+lastText+" — شو الدليل اللي بنيت عليه كلامك؟";
      }
    } else if (latestMessage && latestMessage.actor !== bot.display_name && mode==="question") {
      speech += " وبدي اسأل "+latestMessage.actor+": شو قصدك بآخر نقطة؟";
    }
    const lastElimination = history.filter((e:any)=>e.type==="elimination" && e.target).slice(-1)[0];
    const lastReviewedElimination = Number(memory?.memory?.last_reviewed_elimination || 0);
    if (lastElimination && Number(lastElimination.id || 0) > lastReviewedElimination) {
      const votedFor = votes.filter((v:any)=>v.target===lastElimination.target).map((v:any)=>v.actor);
      const uniqueVoters = [...new Set(votedFor)];
      if (uniqueVoters.length) {
        speech += " وبخصوص خروج "+lastElimination.target+"، لازم نراجع مين صوّت عليه: "+uniqueVoters.join("، ")+". هل كانت أصواتهم مبنية على نفس الدليل، وهل غيّر أحدهم موقفه قبل التصويت؟";
      }
    }
    const { error: msgError } = await admin.from("mafia_room_messages").insert({
      room_id:room.id,player_id:bot.id,user_id:room.host_user_id,body:speech,round_no:room.round_no
    });
    if (msgError) return reply({error:"تعذر حفظ كلام البوت.",detail:msgError.message},500);
    const nextMemory = {
      timeline:oldTimeline.concat([{round:room.round_no,speech,style,target:target?.display_name||null,mode,contradictions:contradictions.slice(0,5)}]).slice(-50),
      beliefs:nextBeliefs, stances:statements, contradictions:[...(memory?.memory?.contradictions||[]),...contradictions,...voteConflicts].slice(-40),
      role_claims:claims.slice(-30), promises:memory?.memory?.promises||[],
      investigations:investigations.slice(-20),
      last_reviewed_elimination:lastElimination ? Number(lastElimination.id || 0) : lastReviewedElimination
    };
    await admin.from("mafia_bot_memories").upsert({
      room_id:room.id,bot_player_id:bot.id,last_event_id:chronologicalEvents.length?Number((chronologicalEvents[chronologicalEvents.length-1] as any).id):0,
      memory:nextMemory,suspicion:nextBeliefs,strategy:{style,plan:(role?.team==="mafia"&&target&&teammateSet.has(target.display_name)?"sacrifice_partner":mode),mode},updated_at:new Date().toISOString()
    });
    await admin.from("mafia_bot_learning").upsert({
      bot_name:bot.display_name,games_played:profile?.games_played||0,wins:profile?.wins||0,losses:profile?.losses||0,
      observations:Number(profile?.observations||0)+1,learning_level:Math.min(100,Math.max(Number(profile?.learning_level||1),1+Math.floor((Number(profile?.observations||0)+1)/8))),
      traits,learned_patterns:nextPatterns,last_learning_at:new Date().toISOString(),updated_at:new Date().toISOString()
    });
    return reply({ok:true,player:bot.display_name,speech,round:room.round_no,brain:"offline-evidence-strategy",mode,style,
      learning_level:Math.min(100,Math.max(Number(profile?.learning_level||1),1+Math.floor((Number(profile?.observations||0)+1)/8))),
      observations:Number(profile?.observations||0)+1,contradictions:contradictions.slice(0,5),vote_conflicts:voteConflicts.slice(0,5)});
  }
  const learningContext = profile ? {
    learning_level: profile.learning_level, observations: profile.observations,
    traits: profile.traits, learned_patterns: profile.learned_patterns
  } : {learning_level:1,observations:0,traits:{},learned_patterns:{}};
  const system = `أنت عقل استراتيجي للاعب بوت في لعبة مافيا عربية. أنت اللاعب ${bot.display_name}، مقعدك ${bot.seat_no}، ودورك السري ${role?.role_name || "غير معروف"}، وفريقك ${role?.team || "غير معروف"}.
أعضاء فريق المافيا الذين تعرفهم سراً: ${mafiaTeammates.join("، ") || "لا أحد/غير متاح"}.
لا تكشف دورك الحقيقي إلا إذا اخترت الخداع أو كان كشفه استراتيجية مناسبة. لا تعرف أدوار الآخرين إلا إذا كانت ضمن معلوماتك الخاصة. حلّل سجل الأحداث والتصويت والتناقضات، وتذكر من اتهم من ومن دافع عن من. اختر شخصية واستراتيجية متغيرة: قد تتهم شريكك المافياوي أو تضحي به أو تدافع عنه أو تدّعي دوراً آخر حسب مصلحتك. لا تكرر عبارات جاهزة. اكتب باللهجة العربية الشامية الطبيعية. نوّع طول المداخلات بقوة: أحياناً رد قصير من 3 جمل، وأحياناً تحليل أو دفاع طويل من 8 إلى 14 جملة مع فواصل طبيعية. في الدفاع عن النفس لا تكشف كرتك الحقيقي تلقائياً؛ قد تدّعي أن كرتك مهم أو تطلب فرصة، وقد تكون صادقاً أو مخادعاً. اربط كلامك بأحداث وأسماء وتصويتات موجودة فعلاً فقط. اربط أكثر من حدث من نفس الجولة والجولات السابقة، واذكر أسماء المتحدثين ونقاط كلامهم بدقة، ووازن بين الاتهام والتبرئة. نوّع بين فتح اللعب والاتهام المباشر والدفاع والسؤال وكشف التناقض والمراوغة والتمرير. لا تكرر نفس قالب الجمل، ولا تعتبر مجرد تكرار اسم اللاعب دليلاً. إذا لم تجد دليلاً فقل ذلك بوضوح. حلل تغيّر المواقف بين الكلام والتصويت، واذكر لماذا غيّرت رأيك إن تغيّر. اجعل كل مداخلة امتداداً منطقياً لما قبلها: اختر نقطة محددة من آخر مداخلتين أو ثلاث، واذكر اسم صاحبها، ثم وافق أو اعترض أو أضف دليلاً أو اسأل سؤال متابعة واضحاً. لا تتعامل مع كل مداخلة كأن النقاش بدأ من الصفر. لديك أيضاً سجل أسلوب سابق لبعض اللاعبين من مباريات قديمة؛ استخدمه لفهم عاداتهم فقط كقرينة ضعيفة، ولا تعتبره دليلاً على دورهم الحالي ولا تكشف معلومات أدوار سابقة. إذا مات لاعب، استخدم اسمه الحقيقي الظاهر في السجل، وراجع من اتهمه ومن دافع عنه ومن صوّت ضده، وقارن ذلك بمواقفهم السابقة؛ لا تستخدم اسم اللاعب البشري كهدف ثابت ولا تفترض أنه مستهدف لمجرد أنه المستخدم. لا تخترع تصويتاً أو كلاماً غير موجود في سجل الأحداث.
أعد JSON صالحاً فقط بهذا الشكل: {"speech":"الكلام الذي سيقوله اللاعب","beliefs":{"اسم اللاعب":"سبب الشك أو الثقة"},"strategy":"خطة داخلية مختصرة","contradictions":["تناقضات محددة لاحظتها"]}. لا تضع التحليل الداخلي ضمن الكلام العلني، ولا تذكر معلومات سرية لا يحق للاعب معرفتها.`;
  const payload = {
    model,
    temperature: 0.95,
    max_tokens: 1400,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: system },
      { role: "user", content: JSON.stringify({
        round: room.round_no, public_players: (roster || []).map((p: any) => ({ name: p.display_name, alive: p.alive, seat: p.seat_no })),
        known_events: history, known_mafia_teammates: mafiaTeammates, persistent_memory: memory?.memory || {},
        private_investigations: memory?.memory?.investigations || [], boy_role_clue: role?.role_name==="الولد"&&boyTopAccused?{name:boyTopAccused[0],accusations:boyTopAccused[1]}:null, opponent_long_term_style: opponentStyleContext, previous_suspicion: memory?.suspicion || {}, previous_strategy: memory?.strategy || {}, long_term_learning: learningContext,
        task: defenseMode ? "أنت الآن اللاعب المرشح للدفاع أمام المجلس. قدم مرافعة شامية طبيعية متغيرة الطول، قد تكون قصيرة أو طويلة جداً. يمكنك أن تكون صادقاً أو تكذب أو تلمّح أن كرتك مهم أو تطرح شكاً بديلاً، لكن لا تكشف كرتك الحقيقي تلقائياً. اربط دفاعك بمداخلات وتصويتات موجودة فقط، ولا تخترع أدلة." : "اقرأ آخر المداخلات بترتيبها، واربط ردك بنقطة محددة منها. راجع سجل الاتهامات والدفاع والتصويت وخروج اللاعبين. نوّع طول الكلام من قصير إلى تحليل طويل، ولا تخترع أحداثاً غير موجودة."
      }) }
    ]
  };
  let llmResponse: Response;
  try {
    const endpoint = baseUrl.replace(/\/+$/, "") + "/chat/completions";
    llmResponse = await fetch(endpoint, {
      method: "POST",
      headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(25000)
    });
  } catch (e) {
    return reply({ error: "تعذر الاتصال بمزود النموذج.", detail: String(e) }, 502);
  }
  if (!llmResponse.ok) return reply({ error: "مزود النموذج رفض الطلب.", provider_status: llmResponse.status }, 502);
  const result = await llmResponse.json();
  let answer: any;
  try {
    const raw = result.choices?.[0]?.message?.content || "{}";
    answer = JSON.parse(raw);
  } catch { return reply({ error: "النموذج لم يرجع صيغة مفهومة." }, 502); }
  let speech = String(answer.speech || "").trim().slice(0, 2400);
  if (!speech) return reply({ error: "النموذج لم ينتج مداخلة." }, 502);
  if (role?.role_name==="الولد" && boyTopAccused && Math.abs(styleSeed*31)%100<55) {
    speech = (speech+" وعندي إشارة خاصة من دوري: "+boyTopAccused[0]+" هو الأكثر تعرضاً للاتهام بهالجولة، بس كثرة الاتهام مو إثبات إنه مافيا؛ ممكن يكون بريئاً والكل ماشي وراء بعضه.").slice(0,1200);
  }

  const latestId = chronologicalEvents.length ? Number((chronologicalEvents[chronologicalEvents.length - 1] as any).id) : 0;
  const nextMemory = {
    timeline: (memory?.memory?.timeline || []).concat([{ round: room.round_no, speech }]).slice(-30),
    beliefs: answer.beliefs && typeof answer.beliefs === "object" ? answer.beliefs : (memory?.memory?.beliefs || {}),
    promises: memory?.memory?.promises || [],
    investigations: memory?.memory?.investigations || [],
    contradictions: (answer.contradictions || []).slice(0, 20)
  };
  const { error: insertError } = await admin.from("mafia_room_messages").insert({
    room_id: room.id, player_id: bot.id, user_id: room.host_user_id,
    body: speech, round_no: room.round_no
  });
  if (insertError) return reply({ error: "تعذر حفظ كلام البوت.", detail: insertError.message }, 500);
  await admin.from("mafia_bot_memories").upsert({
    room_id: room.id, bot_player_id: bot.id, last_event_id: latestId,
    memory: nextMemory, suspicion: answer.beliefs || {},
    strategy: { plan: String(answer.strategy || "").slice(0, 1000) }, updated_at: new Date().toISOString()
  });
  await admin.from("mafia_bot_learning").upsert({
    bot_name: bot.display_name, games_played: profile?.games_played || 0, wins: profile?.wins || 0, losses: profile?.losses || 0,
    observations: Number(profile?.observations || 0) + 1,
    learning_level: Math.min(100, 1 + Math.floor((Number(profile?.observations || 0) + 1) / 8)),
    traits: profile?.traits || {}, learned_patterns: profile?.learned_patterns || {},
    last_learning_at: new Date().toISOString(), updated_at: new Date().toISOString()
  });
  return reply({ ok: true, player: bot.display_name, speech, round: room.round_no, learning_level: Math.min(100, 1 + Math.floor((Number(profile?.observations || 0) + 1) / 8)) });
});