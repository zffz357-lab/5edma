import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const clean = (v: unknown, max = 500) => String(v ?? "").trim().slice(0, max);
const sha256 = async (value: string) => {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
};
const randomCode = (length = 10) => {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return [...bytes].map((b) => alphabet[b % alphabet.length]).join("");
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "طريقة الطلب غير مدعومة." }, 405);

  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!url || !serviceKey) return json({ error: "إعدادات الخادم غير مكتملة." }, 500);
  const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  // Verify JWT with an explicit Authorization header on the Auth request.
  const verifyUser = async (jwt: string) => {
    const response = await fetch(url + "/auth/v1/user", {
      method: "GET",
      headers: { apikey: serviceKey, Authorization: "Bearer " + jwt },
    });
    const user = await response.json().catch(() => null);
    return response.ok && user?.id
      ? { data: { user }, error: null }
      : { data: { user: null }, error: new Error("Invalid member session") };
  };

  try {
    const body = await req.json();
    const action = clean(body.action, 40);


    if (action === "donation_submit") {
      const donorName = clean(body.donor_name, 80) || null;
      const amount = Number(body.amount), currency = clean(body.currency, 12);
      const paymentReference = clean(body.payment_reference, 100).replace(/\\s+/g, "");
      const proof = body.proof_file;
      if (!Number.isFinite(amount) || amount <= 0 || amount > 10000000) return json({ error: "أدخل مبلغاً صحيحاً أكبر من صفر." }, 400);
      if (!["SYP_NEW", "USD"].includes(currency)) return json({ error: "اختر عملة صحيحة." }, 400);
      if (!paymentReference && !proof?.data_base64) return json({ error: "أدخل رقم عملية التحويل أو أرفق صورة إثبات التحويل." }, 400);
      let proofPath: string | null = null;
      if (proof?.data_base64) {
        const mime = clean(proof.type, 60).toLowerCase();
        const ext = mime === "image/jpeg" ? "jpg" : mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "";
        if (!ext) return json({ error: "صيغة الصورة غير مدعومة. استخدم JPG أو PNG أو WEBP." }, 400);
        const raw = clean(proof.data_base64, 7100000);
        let binary: string; try { binary = atob(raw); } catch { return json({ error: "ملف الصورة غير صالح." }, 400); }
        if (binary.length > 5 * 1024 * 1024) return json({ error: "حجم الصورة يجب ألا يتجاوز 5 ميغابايت." }, 400);
        const bytes = new Uint8Array(binary.length); for (let n=0;n<binary.length;n++) bytes[n]=binary.charCodeAt(n);
        proofPath = crypto.randomUUID()+"/"+crypto.randomUUID()+"."+ext;
        const {error:uploadError}=await db.storage.from("portal-donation-proofs").upload(proofPath,bytes,{contentType:mime,upsert:false});
        if(uploadError)return json({error:"تعذر حفظ صورة التحويل. جرّب إدخال رقم العملية بدلاً منها."},500);
      }
      const {data,error}=await db.from("portal_donations").insert({donor_name:donorName,amount,currency,payment_reference:paymentReference||null,proof_path:proofPath}).select("id,created_at,status").single();
      if(error){if(proofPath)await db.storage.from("portal-donation-proofs").remove([proofPath]);if(error.code==="23505")return json({error:"رقم عملية التحويل مسجل مسبقاً ضمن بلاغ تبرع."},409);console.error("donation submit",error);return json({error:"تعذر حفظ بلاغ التبرع حالياً. حاول مجدداً."},500)}
      return json({success:true,donation_id:data.id,status:"pending",message:"وصل بلاغ التبرع إلى الإدارة. سيظهر كمبلغ قيد التحقق حتى تتم مطابقته مع تحويل شام كاش."});
    }

    if (action === "public_info") {
      const [{ data: posts }, { data: settings }] = await Promise.all([
        db.from("portal_featured_posts").select("slot,title,post_url,active").eq("active", true).order("slot"),
        db.from("portal_public_settings").select("setting_key,setting_value").in("setting_key", ["facebook_page_url","standard_intake_paused","vip_intake_paused"])
      ]);
      const settingMap = Object.fromEntries((settings ?? []).map((x: any) => [x.setting_key, x.setting_value]));
      return json({ success: true, featured_posts: posts ?? [], facebook_page_url: settingMap.facebook_page_url ?? "", standard_intake_paused: settingMap.standard_intake_paused === "true", vip_intake_paused: settingMap.vip_intake_paused === "true" });
    }

    if (action === "register") {
      const phone = clean(body.phone_e164, 24);
      const password = String(body.password ?? "");
      const age = Number(body.age);
      const gender = clean(body.gender, 10);
      const deviceId = clean(body.device_id, 160);
      if (!/^\+[1-9]\d{7,14}$/.test(phone)) return json({ error: "رقم الهاتف غير صالح. اختر رمز الدولة وأدخل الرقم بشكل صحيح." }, 400);
      if (!/^[A-Za-z0-9]{8,64}$/.test(password)) return json({ error: "كلمة المرور يجب أن تكون 8 خانات على الأقل، بأحرف إنكليزية أو أرقام فقط." }, 400);
      if (!Number.isInteger(age) || age < 18 || age > 100) return json({ error: "التسجيل متاح لمن بلغ 18 عاماً." }, 400);
      if (!["male", "female"].includes(gender)) return json({ error: "يرجى تحديد الجنس." }, 400);
      if (!/^[A-Za-z0-9-]{24,160}$/.test(deviceId)) return json({ error: "تعذر التحقق من هذا الجهاز. حدّث الصفحة وحاول مجدداً." }, 400);
      const deviceHash = await sha256(deviceId);
      const { data: phoneExists } = await db.from("portal_profiles").select("user_id").eq("phone_e164", phone).maybeSingle();
      if (phoneExists) return json({ error: "هذا الرقم مسجل مسبقاً. استخدم واجهة تسجيل الدخول." }, 409);
      const { data: deviceExists } = await db.from("portal_device_links").select("user_id").eq("device_hash", deviceHash).maybeSingle();
      if (deviceExists) return json({ error: "تم إنشاء حساب مسبقاً من هذا الجهاز. لا يمكن إنشاء أكثر من حساب واحد للجهاز نفسه." }, 409);
      const phoneHash = await sha256(phone);
      const syntheticEmail = "p-" + phoneHash + "@members.5edma.com";
      const { data: created, error: createError } = await db.auth.admin.createUser({ email: syntheticEmail, password, email_confirm: true, user_metadata: { portal_member: true } });
      if (createError || !created.user) {
        console.error("portal member create", createError);
        return json({ error: createError?.message?.includes("already") ? "هذا الرقم مسجل مسبقاً. استخدم تسجيل الدخول." : "تعذر إنشاء الحساب حالياً. تحقق من البيانات وحاول مجدداً." }, 400);
      }
      const { error: profileError } = await db.from("portal_profiles").insert({ user_id: created.user.id, phone_e164: phone, gender, age, device_hash: deviceHash });
      if (!profileError) { const { error: linkError } = await db.from("portal_device_links").insert({device_hash:deviceHash,user_id:created.user.id}); if(linkError) console.error("portal device link",linkError); }
      if (profileError) {
        /* account rollback omitted: profile uniqueness is enforced by database constraints */
        console.error("portal profile create", profileError);
        return json({ error: profileError.code === "23505" ? "هذا الرقم أو الجهاز مرتبط بحساب موجود مسبقاً." : "تعذر حفظ بيانات الحساب. لم يتم إنشاء الحساب." }, 409);
      }
      return json({ success: true, message: "تم إنشاء حسابك. يمكنك الآن تسجيل الدخول." });
    }

    if (action === "validate_session") {
      const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
      if (!token) return json({ error: "سجّل الدخول للمتابعة." }, 401);
      const { data: authData, error: authError } = await verifyUser(token);
      if (authError || !authData.user) return json({ error: "انتهت جلسة الدخول. سجّل الدخول مجدداً." }, 401);
      const deviceId = clean(body.device_id, 160);
      const { data: profile } = await db.from("portal_profiles").select("phone_e164,gender,age,device_hash").eq("user_id", authData.user.id).maybeSingle();
      if (!profile) return json({ error: "هذا الحساب غير مسجل في بوابة الطلبات." }, 403);
      if (!deviceId || !/^[A-Za-z0-9-]{24,160}$/.test(deviceId)) return json({error:"تعذر التحقق من هذا المتصفح. حدّث الصفحة وحاول مجدداً."},403);
      const currentDeviceHash = await sha256(deviceId);
      const {data:claimedDevice}=await db.from("portal_device_links").select("user_id").eq("device_hash",currentDeviceHash).maybeSingle();
      if(claimedDevice && claimedDevice.user_id!==authData.user.id) return json({error:"هذا المتصفح مرتبط بحساب آخر ولا يمكن استخدامه لحسابين."},403);
      const {error:linkError}=await db.from("portal_device_links").upsert({device_hash:currentDeviceHash,user_id:authData.user.id},{onConflict:"device_hash",ignoreDuplicates:true});
      if(linkError) return json({error:"تعذر ربط هذا المتصفح بحسابك. حاول مجدداً."},500);
      return json({ success: true, profile: { phone_e164: profile.phone_e164, gender: profile.gender, age: profile.age } });
    }

    if (action === "submit") {
      if (clean(body.website, 120)) return json({ error: "تعذر إرسال الطلب." }, 400);
      const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
      if (!token) return json({ error: "يجب تسجيل الدخول قبل إرسال أي طلب." }, 401);
      const { data: authData, error: authError } = await verifyUser(token);
      if (authError || !authData.user) return json({ error: "انتهت جلسة الدخول. سجّل الدخول مجدداً." }, 401);
      const deviceId = clean(body.device_id, 160);
      const { data: memberProfile } = await db.from("portal_profiles").select("user_id,phone_e164,gender,age,device_hash").eq("user_id", authData.user.id).maybeSingle();
      const {data:deviceLink}=deviceId?await db.from("portal_device_links").select("user_id").eq("device_hash",await sha256(deviceId)).maybeSingle():{data:null};
      if (!memberProfile || !deviceLink || deviceLink.user_id!==authData.user.id) return json({ error: "تعذر التحقق من حسابك على هذا المتصفح. سجّل الدخول مجدداً." }, 403);
      const member = memberProfile;
      const f = body.form_data ?? {};
      const kind = clean(f.request_kind, 20);
      if (kind === "women" && member.gender !== "female") return json({ error: "هذا القسم مخصص لحسابات الإناث فقط." }, 403);
      if (kind !== "women" && member.gender !== "male") return json({ error: "هذه الاستمارة مخصصة لحسابات الذكور فقط." }, 403);
      if (!["standard", "vip", "women"].includes(kind)) return json({ error: "نوع الطلب غير صحيح." }, 400);
      if (["standard", "vip"].includes(kind) && memberProfile.gender !== "male") return json({ error: "هذا القسم مخصص للرجال فقط. حسابك مسجل كأنثى." }, 403);
      if (kind === "women" && memberProfile.gender !== "female") return json({ error: "هذا القسم مخصص للفتيات فقط. حسابك مسجل كرجل." }, 403);
      if (kind === "standard" || kind === "vip") {
        const settingKey = kind === "standard" ? "standard_intake_paused" : "vip_intake_paused";
        const { data: intakeSetting } = await db.from("portal_public_settings").select("setting_value").eq("setting_key", settingKey).maybeSingle();
        if (intakeSetting?.setting_value === "true") return json({ error: kind === "vip" ? "استقبال طلبات VIP متوقف مؤقتاً بسبب ضغط الطلبات. حاول بوقت لاحق، وطلبات الفتيات مستمرة كالمعتاد." : "التسجيل العادي متوقف اليوم مؤقتاً بسبب ضغط الطلبات. حاول بوقت آخر حتى لا تضطر للانتظار طويلاً. طلبات الفتيات مستمرة كالمعتاد." }, 423);
      }

      const fullName = clean(f.full_name, 100);
      const nameVisibility = clean(f.name_visibility, 20);
      const displayName = nameVisibility === "named" ? clean(f.display_name, 100) : null;
      if (!["named", "anonymous"].includes(nameVisibility)) return json({ error: "اختر إظهار الاسم أو إرسال الطلب بلا اسم." }, 400);
      if (nameVisibility === "named" && !displayName) return json({ error: "اكتب الاسم الذي تريد إظهاره أو اختر بلا اسم." }, 400);
      const age = memberProfile.age;
      const governorate = clean(f.governorate, 60);
      const phone = clean(f.contact_phone, 40);
      const whatsapp = clean(f.contact_whatsapp, 40);
      const facebook = clean(f.contact_facebook, 300);
      const paymentReference = clean(f.payment_reference, 100);
      const womenType = kind === "women" ? clean(f.women_request_type, 30) : null;
      const paymentMethod = clean(f.payment_method, 60);
      if (kind !== "women" && (!fullName || !Number.isInteger(age) || age < 18 || age > 100 || !governorate)) return json({ error: "يرجى إدخال الاسم والعمر والمحافظة بشكل صحيح. يجب أن يكون العمر 18 عاماً أو أكثر." }, 400);
      if (kind === "women" && !["private_match", "public_post"].includes(womenType)) return json({ error: "اختاري نوع طلب الفتيات أولاً." }, 400);
      if (kind === "women" && age !== null && (!Number.isInteger(age) || age < 18 || age > 100)) return json({ error: "إذا أضفتِ العمر فيجب أن يكون 18 عاماً أو أكثر." }, 400);
      if (kind === "women" && !/^https?:\/\//i.test(facebook)) return json({ error: "رابط حساب فيسبوك الصحيح مطلوب حتى تتمكن الإدارة من التواصل معك." }, 400);
      if (kind !== "women" && !phone && !whatsapp) return json({ error: "أدخِل رقم هاتف أو واتساب واحداً على الأقل." }, 400);
      if (kind === "standard" && !["sham_cash_syp", "sham_cash_usd"].includes(paymentMethod)) return json({ error: "الطلب العادي يُدفع حصراً عبر شام كاش: 500 ليرة جديدة أو 4 دولارات." }, 400);
      if (kind === "vip" && !["sham_cash_syp", "sham_cash_usd", "شام كاش", "الدولار الأمريكي", "الليرة السورية الجديدة"].includes(paymentMethod)) return json({ error: "اختاري العملة الصحيحة لدفع طلب VIP عبر شام كاش." }, 400);
      if (kind === "vip" && clean(f.vip_refund_policy_ack, 10) !== "true") return json({ error: "يرجى قراءة سياسة الاسترداد الخاصة بطلب VIP والموافقة عليها قبل الإرسال." }, 400);

      const proof = body.proof_file;
      if (kind !== "women" && !paymentReference && !proof?.data_base64) {
        return json({ error: "أدخل رقم عملية التحويل أو أرفق صورة إثبات الدفع." }, 400);
      }

      const requestNumber = "KH-" + new Date().toISOString().slice(0, 10).replaceAll("-", "") + "-" + randomCode(5);
      let proofPath: string | null = null;

      if (kind !== "women" && proof?.data_base64) {
        const mime = clean(proof.type, 60).toLowerCase();
        const ext = mime === "image/jpeg" ? "jpg" : mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "";
        if (!ext) return json({ error: "صيغة الصورة غير مدعومة. استخدم JPG أو PNG أو WEBP." }, 400);
        const raw = clean(proof.data_base64, 7_100_000);
        const binary = atob(raw);
        if (binary.length > 5 * 1024 * 1024) return json({ error: "حجم صورة إثبات الدفع يجب ألا يتجاوز 5 ميغابايت." }, 400);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        proofPath = requestNumber + "/" + crypto.randomUUID() + "." + ext;
        const { error: uploadError } = await db.storage.from("portal-payment-proofs").upload(proofPath, bytes, { contentType: mime, upsert: false });
        if (uploadError) return json({ error: "تعذر حفظ صورة إثبات الدفع. جرّب رقم العملية بدلاً منها." }, 500);
      }

      const row = {
        user_id: authData.user.id,
        request_number: requestNumber,
        request_kind: kind,
        women_request_type: womenType,
        payment_amount: kind === "standard" ? (paymentMethod === "sham_cash_usd" ? 4 : 500) : kind === "vip" ? (paymentMethod === "sham_cash_usd" || paymentMethod === "الدولار الأمريكي" ? 40 : 5000) : null,
        payment_currency: kind === "standard" ? (paymentMethod === "sham_cash_usd" ? "USD" : "SYP_NEW") : kind === "vip" ? (paymentMethod === "sham_cash_usd" || paymentMethod === "الدولار الأمريكي" ? "USD" : "SYP_NEW") : null,
        status: kind === "women" ? "submitted" : "payment_review",
        full_name: fullName,
        name_visibility: nameVisibility,
        display_name: displayName,
        age,
        governorate,
        city: clean(f.city, 60) || null,
        marital_status: clean(f.marital_status, 40) || null,
        wife_count: clean(f.marital_status, 40) === "متزوج" && [1,2,3].includes(Number(f.wife_count)) ? Number(f.wife_count) : null,
        has_children: ["نعم","لا"].includes(clean(f.has_children, 10)) ? clean(f.has_children, 10) : null,
        children_count: clean(f.has_children, 10) === "نعم" && Number.isInteger(Number(f.children_count)) && Number(f.children_count) >= 1 && Number(f.children_count) <= 16 ? Number(f.children_count) : null,
        children_live_with_user: ["نعم","لا","بعضهم"].includes(clean(f.children_live_with_user, 10)) ? clean(f.children_live_with_user, 10) : null,
        education: clean(f.education, 80) || null,
        profession: clean(f.profession, 100) || null,
        height_cm: f.height_cm ? Math.min(230, Math.max(120, Number(f.height_cm))) : null,
        smoking: clean(f.smoking, 40) || null,
        about_self: clean(f.about_self, 1800) || null,
        preferred_age_min: f.preferred_age_min ? Number(f.preferred_age_min) : null,
        preferred_age_max: f.preferred_age_max ? Number(f.preferred_age_max) : null,
        preferred_governorates: Array.isArray(f.preferred_governorates) ? f.preferred_governorates.map((x: unknown) => clean(x, 60)).filter(Boolean).slice(0, 14) : [],
        preferred_marital_status: clean(f.preferred_marital_status, 40) || null,
        preferred_children: ["يقبل بوجود أولاد","يفضل بدون أولاد","لا مانع"].includes(clean(f.preferred_children, 40)) ? clean(f.preferred_children, 40) : null,
        preferred_education: clean(f.preferred_education, 80) || null,
        preferred_traits: clean(f.preferred_traits, 1200) || null,
        contact_phone: phone || null,
        contact_whatsapp: whatsapp || null,
        contact_facebook: facebook || null,
        payment_method: kind === "women" ? null : paymentMethod || null,
        payment_reference: paymentReference || null,
        proof_path: proofPath,
        payment_status: kind === "women" ? "not_required" : "pending",
      };

      const { data, error } = await db.from("portal_requests").insert(row).select("id,request_number,status,created_at").single();
      if (error) {
        if (proofPath) await db.storage.from("portal-payment-proofs").remove([proofPath]);
        console.error("portal submit insert", error);
        return json({ error: "تعذر حفظ الطلب حالياً. يرجى المحاولة بعد قليل." }, 500);
      }
      await db.from("portal_request_events").insert({
        request_id: data.id,
        event_type: "submitted",
        new_status: data.status,
        note: kind === "women" ? "طلب مجاني جديد" : "طلب جديد بانتظار مراجعة الدفع",
      });
      return json({
        success: true,
        request_number: data.request_number,
        status: data.status,
        message: kind === "women" ? (womenType === "private_match" ? "تم استلام طلب المطابقة الخاصة مجاناً. الطلب الآن تحت التدقيق، وقد تستغرق المراجعة من 15 إلى 45 دقيقة. تابعي حالته من قائمة طلباتي." : "تم استلام طلب النشر المجاني. الطلب الآن تحت التدقيق من 15 إلى 45 دقيقة، وبعدها تحدد الإدارة رقم طلبك يدوياً.") : "تم استلام طلبك وإرساله إلى الإدارة. الطلب تحت التدقيق، وقد تستغرق المراجعة من 15 إلى 45 دقيقة. بعد قبول الطلب وتأكيد الدفع عند الحاجة، تحدد الإدارة رقم طلبك يدوياً."
      });
    }

    if (action === "track") {
      const requestNumber = clean(body.request_number, 40);
      const trackingCode = clean(body.tracking_code, 30).toUpperCase();
      if (!requestNumber || !trackingCode) return json({ error: "أدخل رقم الطلب ورمز المتابعة." }, 400);
      const { data, error } = await db.from("portal_requests")
        .select("request_number,request_kind,women_request_type,public_request_number,status,payment_status,queue_number,queue_priority,approved_at,published_url,created_at,updated_at,tracking_hash")
        .eq("request_number", requestNumber).maybeSingle();
      if (error || !data) return json({ error: "لم يتم العثور على الطلب أو بيانات المتابعة غير صحيحة." }, 404);
      if (await sha256(trackingCode) !== data.tracking_hash) {
        return json({ error: "لم يتم العثور على الطلب أو بيانات المتابعة غير صحيحة." }, 404);
      }
      const { tracking_hash: _privateHash, ...safeRequest } = data;
      let queuePosition: number | null = null;
      if (data.request_kind === "standard" && data.queue_number !== null) {
        const { data: queueRows } = await db.from("portal_requests").select("queue_number,queue_priority").eq("request_kind", "standard").not("queue_number", "is", null).neq("status", "rejected").neq("status", "matched").neq("status", "completed");
        if (queueRows) {
          queueRows.sort((a: any, b: any) => (b.queue_priority - a.queue_priority) || (a.queue_number - b.queue_number));
          const position = queueRows.findIndex((row: any) => row.queue_number === data.queue_number);
          queuePosition = position >= 0 ? position + 1 : null;
        }
      }
      return json({ success: true, request: { ...safeRequest, queue_position: queuePosition } });
    }


    if (["member_conversations","member_requests","member_open_support","member_send_message","member_request_edit","member_edit_requests"].includes(action)) {
      const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\\s+/i, "");
      if (!token) return json({ error: "سجّل الدخول أولاً." }, 401);
      const { data: memberAuth, error: memberAuthError } = await verifyUser(token);
      if (memberAuthError || !memberAuth.user) return json({ error: "انتهت جلسة الدخول." }, 401);
      const memberId = memberAuth.user.id;
      const deviceId = clean(body.device_id, 160);
      const {data:deviceLink}=deviceId?await db.from("portal_device_links").select("user_id").eq("device_hash",await sha256(deviceId)).maybeSingle():{data:null};
      if (!deviceLink || deviceLink.user_id!==memberId) return json({ error: "تعذر التحقق من حسابك على هذا المتصفح." }, 403);
      if (action === "member_requests") {
        const { data, error } = await db.from("portal_requests").select("id,request_number,public_request_number,queue_number,request_kind,women_request_type,status,payment_status,approved_at,publish_at,published_url,created_at,updated_at,admin_notes").eq("user_id", memberId).order("created_at", { ascending: false }).limit(30);
        if (error) return json({ error: "تعذر تحميل طلباتك." }, 500);
        return json({ success: true, requests: data ?? [] });
      }
      if (action === "member_open_support") {
        const reason = clean(body.reason, 1500);
        if (reason.length < 5) return json({ error: "اكتب سبب طلب مراسلة الإدارة (5 أحرف على الأقل)." }, 400);
        let { data: conversation } = await db.from("portal_conversations").select("*").eq("user_id", memberId).eq("purpose", "support").eq("status", "open").maybeSingle();
        if (conversation) return json({ success: true, conversation });
        const { data: pending } = await db.from("portal_conversations").select("*").eq("user_id", memberId).eq("purpose", "support").eq("status", "pending").maybeSingle();
        if (pending) return json({ success: true, conversation: pending });
        const { data: created, error } = await db.from("portal_conversations").insert({ user_id: memberId, purpose: "support", status: "pending", request_reason: reason }).select("*").single();
        if (error) return json({ error: "تعذر إرسال طلب المراسلة حالياً." }, 500);
        return json({ success: true, conversation: created });
      }
      if (action === "member_conversations") {
        const { data: conversations, error } = await db.from("portal_conversations").select("id,request_id,purpose,status,request_reason,admin_note,updated_at,portal_requests(request_number,request_kind,full_name)").eq("user_id", memberId).order("updated_at", { ascending: false }).limit(30);
        if (error) return json({ error: "تعذر تحميل المحادثات." }, 500);
        const rows = await Promise.all((conversations ?? []).map(async (c: any) => {
          const { data: messages } = c.status === "open" ? await db.from("portal_messages").select("id,body,sender_role,created_at,read_at").eq("conversation_id", c.id).order("created_at", { ascending: false }).limit(80) : { data: [] };
          if (c.status === "open") await db.from("portal_messages").update({ read_at: new Date().toISOString() }).eq("conversation_id", c.id).eq("sender_role", "admin").is("read_at", null);
          return { ...c, messages: (messages ?? []).reverse() };
        }));
        return json({ success: true, conversations: rows });
      }
      if (action === "member_send_message") {
        const conversationId = clean(body.conversation_id, 60);
        const message = clean(body.message, 4000);
        if (!message) return json({ error: "اكتب رسالتك أولاً." }, 400);
        const { data: conversation } = await db.from("portal_conversations").select("id,status").eq("id", conversationId).eq("user_id", memberId).maybeSingle();
        if (!conversation || conversation.status !== "open") return json({ error: "المحادثة غير متاحة حالياً." }, 404);
        const { data: sent, error } = await db.from("portal_messages").insert({ conversation_id: conversationId, sender_user_id: memberId, sender_role: "member", body: message }).select("*").single();
        if (error) return json({ error: "تعذر إرسال الرسالة." }, 500);
        await db.from("portal_conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversationId);
        return json({ success: true, message: sent });
      }
      if (action === "member_request_edit") {
        const requestId = clean(body.request_id, 60);
        const requestedChanges = clean(body.requested_changes, 3000);
        const reason = clean(body.reason, 1500);
        if (requestedChanges.length < 3 || reason.length < 3) return json({ error: "اكتب التعديل المطلوب وسبب التعديل." }, 400);
        const { data: owned } = await db.from("portal_requests").select("id").eq("id", requestId).eq("user_id", memberId).maybeSingle();
        if (!owned) return json({ error: "الطلب غير موجود ضمن حسابك." }, 404);
        const { data: edit, error } = await db.from("portal_edit_requests").insert({ request_id: requestId, user_id: memberId, requested_changes: requestedChanges, reason }).select("*").single();
        if (error) return json({ error: "تعذر إرسال طلب التعديل." }, 500);
        return json({ success: true, edit_request: edit });
      }
      if (action === "member_edit_requests") {
        const { data, error } = await db.from("portal_edit_requests").select("id,request_id,requested_changes,reason,status,admin_note,created_at,reviewed_at,portal_requests(request_number,request_kind)").eq("user_id", memberId).order("created_at", { ascending: false }).limit(50);
        if (error) return json({ error: "تعذر تحميل طلبات التعديل." }, 500);
        return json({ success: true, edit_requests: data ?? [] });
      }
    }

    const authHeader = req.headers.get("Authorization") ?? "";
    const token = authHeader.replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "يلزم تسجيل دخول الإدارة." }, 401);
    const { data: authData, error: authError } = await verifyUser(token);
    if (authError || !authData.user) return json({ error: "جلسة الإدارة غير صالحة." }, 401);
    const { data: admin } = await db.from("portal_admins").select("role,active").eq("user_id", authData.user.id).maybeSingle();
    if (!admin?.active || admin.role !== "superadmin" || clean(authData.user.email, 255).toLowerCase() !== "zffz357@gmail.com") return json({ error: "هذا الحساب غير مخوّل لإدارة البوابة." }, 403);


    if (action === "admin_donations") {
      const {data,error}=await db.from("portal_donations").select("*").order("created_at",{ascending:false}).limit(200);
      if(error)return json({error:"تعذر تحميل بلاغات التبرع."},500);
      const rows=await Promise.all((data??[]).map(async(item:any)=>{if(!item.proof_path)return {...item,proof_url:null};const {data:signed}=await db.storage.from("portal-donation-proofs").createSignedUrl(item.proof_path,300);return {...item,proof_url:signed?.signedUrl??null}}));
      return json({success:true,donations:rows,pending_count:rows.filter((x:any)=>x.status==="pending").length});
    }
    if (action === "admin_review_donation") {
      const id=clean(body.id,60),status=clean(body.status,20),note=clean(body.admin_note,500);
      if(!id||!["received","rejected"].includes(status))return json({error:"بيانات مراجعة التبرع غير صحيحة."},400);
      const {data,error}=await db.from("portal_donations").update({status,admin_note:note||null,reviewed_at:new Date().toISOString()}).eq("id",id).eq("status","pending").select("*").maybeSingle();
      if(error)return json({error:"تعذر حفظ قرار مراجعة التبرع."},500);
      if(!data)return json({error:"هذا البلاغ غير موجود أو تمت مراجعته سابقاً."},404);
      return json({success:true,donation:data});
    }

    if (action === "admin_update_contact") {
      const requestId = clean(body.request_id, 60);
      const status = clean(body.contact_status, 30);
      const notes = clean(body.contact_notes, 2000);
      if (!requestId) return json({ error: "رقم الطلب غير صالح." }, 400);
      if (!["not_contacted", "contacted", "waiting_reply"].includes(status)) return json({ error: "اختر حالة تواصل صحيحة." }, 400);
      const now = new Date().toISOString();
      const { data: updated, error } = await db.from("portal_requests")
        .update({ admin_contact_status: status, admin_contact_notes: notes || null, admin_contact_updated_at: now })
        .eq("id", requestId)
        .select("id,admin_contact_status,admin_contact_notes,admin_contact_updated_at")
        .maybeSingle();
      if (error) {
        console.error("admin contact update", error);
        return json({ error: "تعذر حفظ متابعة التواصل الخاصة بهذا الطلب." }, 500);
      }
      if (!updated) return json({ error: "لم يتم العثور على الطلب." }, 404);
      return json({ success: true, contact: updated });
    }

    if (action === "admin_intake_settings") {
      const { data } = await db.from("portal_public_settings").select("setting_key,setting_value").in("setting_key", ["standard_intake_paused","vip_intake_paused"]);
      const values = Object.fromEntries((data ?? []).map((x: any) => [x.setting_key, x.setting_value]));
      return json({ success: true, standard_intake_paused: values.standard_intake_paused === "true", vip_intake_paused: values.vip_intake_paused === "true" });
    }
    if (action === "admin_set_intake_settings") {
      const standardPaused = !!body.standard_intake_paused, vipPaused = !!body.vip_intake_paused, now = new Date().toISOString();
      const { error } = await db.from("portal_public_settings").upsert([
        { setting_key: "standard_intake_paused", setting_value: String(standardPaused), updated_at: now },
        { setting_key: "vip_intake_paused", setting_value: String(vipPaused), updated_at: now }
      ], { onConflict: "setting_key" });
      if (error) return json({ error: "تعذر حفظ إعدادات استقبال الطلبات." }, 500);
      return json({ success: true, standard_intake_paused: standardPaused, vip_intake_paused: vipPaused });
    }

    if (action === "admin_open_conversation") {
      const requestId = clean(body.request_id, 60);
      const { data: request } = await db.from("portal_requests").select("id,user_id,request_number,request_kind,full_name").eq("id", requestId).maybeSingle();
      if (!request?.user_id) return json({ error: "هذا الطلب غير مرتبط بحساب عضو." }, 400);
      let { data: conversation } = await db.from("portal_conversations").select("*").eq("request_id", requestId).maybeSingle();
      if (!conversation) {
        const { data: created, error } = await db.from("portal_conversations").insert({ request_id: requestId, user_id: request.user_id, purpose: "request" }).select("*").single();
        if (error && error.code !== "23505") return json({ error: "تعذر فتح المحادثة." }, 500);
        conversation = created ?? (await db.from("portal_conversations").select("*").eq("request_id", requestId).maybeSingle()).data;
      }
      return json({ success: true, conversation, request });
    }
    if (action === "admin_conversations") {
      const { data: conversations, error } = await db.from("portal_conversations").select("id,request_id,user_id,purpose,status,request_reason,admin_note,updated_at,portal_requests(request_number,request_kind,full_name)").order("updated_at", { ascending: false }).limit(100);
      if (error) return json({ error: "تعذر تحميل المحادثات." }, 500);
      const rows = await Promise.all((conversations ?? []).map(async (c: any) => {
        const { data: latest } = c.status === "open" ? await db.from("portal_messages").select("body,sender_role,created_at,read_at").eq("conversation_id", c.id).order("created_at", { ascending: false }).limit(1).maybeSingle() : { data: null };
        return { ...c, latest_message: latest ?? null };
      }));
      return json({ success: true, conversations: rows });
    }
    if (action === "admin_review_support") {
      const conversationId = clean(body.conversation_id, 60);
      const decision = clean(body.decision, 20);
      const note = clean(body.admin_note, 1000);
      if (!["approved","rejected"].includes(decision)) return json({ error: "اختر الموافقة أو الرفض." }, 400);
      const nextStatus = decision === "approved" ? "open" : "closed";
      const { data: updated, error } = await db.from("portal_conversations").update({ status: nextStatus, admin_note: note || null, updated_at: new Date().toISOString() }).eq("id", conversationId).eq("purpose", "support").eq("status", "pending").select("*").maybeSingle();
      if (error || !updated) return json({ error: "طلب المراسلة غير موجود أو تمت مراجعته مسبقاً." }, 404);
      const bodyText = decision === "approved" ? "وافقت الإدارة على طلب مراسلتك. يمكنك الآن إرسال رسائلك هنا." : "نعتذر، لم تتم الموافقة على طلب المراسلة." + (note ? " ملاحظة الإدارة: " + note : "");
      await db.from("portal_messages").insert({ conversation_id: conversationId, sender_user_id: authData.user.id, sender_role: "admin", body: bodyText });
      return json({ success: true, conversation: updated });
    }
    if (action === "admin_conversation_messages") {
      const conversationId = clean(body.conversation_id, 60);
      const { data: conversation } = await db.from("portal_conversations").select("id").eq("id", conversationId).maybeSingle();
      if (!conversation) return json({ error: "المحادثة غير موجودة." }, 404);
      const { data: messages, error } = await db.from("portal_messages").select("*").eq("conversation_id", conversationId).order("created_at").limit(200);
      if (error) return json({ error: "تعذر تحميل الرسائل." }, 500);
      await db.from("portal_messages").update({ read_at: new Date().toISOString() }).eq("conversation_id", conversationId).eq("sender_role", "member").is("read_at", null);
      return json({ success: true, messages: messages ?? [] });
    }
    if (action === "admin_send_message") {
      const conversationId = clean(body.conversation_id, 60);
      const message = clean(body.message, 4000);
      if (!message) return json({ error: "اكتب الرسالة أولاً." }, 400);
      const { data: conversation } = await db.from("portal_conversations").select("id,status").eq("id", conversationId).maybeSingle();
      if (!conversation || conversation.status !== "open") return json({ error: "المحادثة غير متاحة." }, 404);
      const { data: sent, error } = await db.from("portal_messages").insert({ conversation_id: conversationId, sender_user_id: authData.user.id, sender_role: "admin", body: message }).select("*").single();
      if (error) return json({ error: "تعذر إرسال الرسالة." }, 500);
      await db.from("portal_conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversationId);
      return json({ success: true, message: sent });
    }
    if (action === "admin_edit_requests") {
      const { data, error } = await db.from("portal_edit_requests").select("*,portal_requests(request_number,request_kind,full_name)").order("created_at", { ascending: false }).limit(150);
      if (error) return json({ error: "تعذر تحميل طلبات التعديل." }, 500);
      return json({ success: true, edit_requests: data ?? [] });
    }
    if (action === "admin_review_edit") {
      const editId = clean(body.edit_id, 60);
      const decision = clean(body.decision, 20);
      const adminNote = clean(body.admin_note, 1000);
      if (!["approved","rejected"].includes(decision)) return json({ error: "اختر قبول أو رفض طلب التعديل." }, 400);
      const { data: updated, error } = await db.from("portal_edit_requests").update({ status: decision, admin_note: adminNote || null, reviewed_by: authData.user.id, reviewed_at: new Date().toISOString() }).eq("id", editId).eq("status", "pending").select("*").maybeSingle();
      if (error || !updated) return json({ error: "طلب التعديل غير موجود أو تمت مراجعته مسبقاً." }, 404);
      let { data: conversation } = await db.from("portal_conversations").select("id").eq("request_id", updated.request_id).maybeSingle();
      if (!conversation) {
        const { data: created } = await db.from("portal_conversations").insert({ request_id: updated.request_id, user_id: updated.user_id, purpose: "request" }).select("id").single();
        conversation = created ?? (await db.from("portal_conversations").select("id").eq("request_id", updated.request_id).maybeSingle()).data;
      }
      if (conversation?.id) {
        const decisionText = decision === "approved" ? "تمت الموافقة على طلب التعديل" : "تم رفض طلب التعديل";
        const messageText = decisionText + (adminNote ? ": " + adminNote : ". يمكنك مراسلة الإدارة إذا احتجت إلى توضيح.");
        await db.from("portal_messages").insert({ conversation_id: conversation.id, sender_user_id: authData.user.id, sender_role: "admin", body: messageText });
        await db.from("portal_conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversation.id);
      }
      return json({ success: true, edit_request: updated });
    }
    if (action === "admin_featured_list") {
      const [{ data: posts }, { data: setting }] = await Promise.all([
        db.from("portal_featured_posts").select("*").order("slot"),
        db.from("portal_public_settings").select("setting_value").eq("setting_key","facebook_page_url").maybeSingle()
      ]);
      return json({ success: true, featured_posts: posts ?? [], facebook_page_url: setting?.setting_value ?? "" });
    }
    if (action === "admin_featured_save") {
      const pageUrl = clean(body.facebook_page_url, 500);
      const validFb = (value: string) => { try { const u = new URL(value); return u.protocol === "https:" && ["facebook.com","www.facebook.com","fb.com","www.fb.com"].includes(u.hostname); } catch { return false; } };
      if (pageUrl && !validFb(pageUrl)) return json({ error: "رابط صفحة فيسبوك غير صحيح." }, 400);
      const posts = Array.isArray(body.posts) ? body.posts.slice(0,5) : [];
      for (let i=0;i<posts.length;i++) {
        const title = clean(posts[i]?.title, 100);
        const postUrl = clean(posts[i]?.post_url, 500);
        const active = !!posts[i]?.active;
        if (active && (!title || !validFb(postUrl))) return json({ error: "كل خانة مفعّلة تحتاج عنواناً ورابط منشور فيسبوك صحيحاً." }, 400);
        const { error } = await db.from("portal_featured_posts").upsert({ slot:i+1,title,post_url:postUrl,active,updated_at:new Date().toISOString() },{ onConflict:"slot" });
        if (error) return json({ error: "تعذر حفظ أبرز المنشورات." }, 500);
      }
      const { error: settingError } = await db.from("portal_public_settings").upsert({ setting_key:"facebook_page_url",setting_value:pageUrl,updated_at:new Date().toISOString() },{ onConflict:"setting_key" });
      if (settingError) return json({ error: "تعذر حفظ رابط صفحة فيسبوك." }, 500);
      return json({ success: true });
    }

    if (action === "admin_list") {
      const kind = clean(body.request_kind, 20);
      let query = db.from("portal_requests").select("*").order("created_at", { ascending: false }).limit(200);
      if (["standard", "vip", "women"].includes(kind)) query = query.eq("request_kind", kind);
      const womenType = clean(body.women_request_type, 30);
      if (kind === "women" && ["private_match", "public_post"].includes(womenType)) query = query.eq("women_request_type", womenType);
      const { data, error } = await query;
      if (error) return json({ error: "تعذر تحميل الطلبات." }, 500);
      const enriched = await Promise.all((data ?? []).map(async (item: any) => {
        if (!item.proof_path) return { ...item, proof_url: null };
        const { data: signed } = await db.storage.from("portal-payment-proofs").createSignedUrl(item.proof_path, 300);
        return { ...item, proof_url: signed?.signedUrl ?? null };
      }));
      return json({ success: true, requests: enriched });
    }

    if (action === "admin_update") {
      const id = clean(body.id, 60);
      const operation = clean(body.operation, 40);
      const note = clean(body.note, 1000);
      const { data: current } = await db.from("portal_requests").select("*").eq("id", id).maybeSingle();
      if (!current) return json({ error: "الطلب غير موجود." }, 404);
      if (operation === "create_match") {
        const partnerNumber = clean(body.partner_request_number, 40);
        const { data: partner } = await db.from("portal_requests").select("*").eq("request_number", partnerNumber).maybeSingle();
        if (!partner || partner.id === current.id) return json({ error: "رقم طلب الطرف الآخر غير صحيح." }, 404);
        const male = current.request_kind === "women" ? partner : current;
        const woman = current.request_kind === "women" ? current : partner;
        if (!["standard", "vip"].includes(male.request_kind) || woman.request_kind !== "women" || woman.women_request_type !== "private_match") return json({ error: "المطابقة الخاصة تربط طلب رجل بطلب فتاة من قسم المطابقة الخاصة فقط." }, 400);
        if (male.payment_status !== "verified") return json({ error: "لا يمكن المطابقة قبل تأكيد دفع طلب الرجل." }, 400);
        if (woman.status !== "matching") return json({ error: "يجب قبول طلب الفتاة وإدخاله إلى قائمة المطابقة أولاً." }, 400);
        const { data: existingMale } = await db.from("portal_matches").select("id").eq("male_request_id", male.id).eq("status", "confirmed").maybeSingle();
        const { data: existingWoman } = await db.from("portal_matches").select("id").eq("women_request_id", woman.id).eq("status", "confirmed").maybeSingle();
        if (existingMale || existingWoman) return json({ error: "أحد الطلبين مرتبط بمطابقة مؤكدة مسبقاً." }, 409);
        const matchNote = note || "تم تأكيد المطابقة من الإدارة بعد التواصل مع الطرفين.";
        const { data: match, error: matchError } = await db.from("portal_matches").insert({
          male_request_id: male.id,
          women_request_id: woman.id,
          status: "confirmed",
          admin_note: matchNote,
          created_by: authData.user.id
        }).select("*").single();
        if (matchError) return json({ error: "تعذر تسجيل المطابقة." }, 500);
        const maleNote = [male.admin_notes, "تمت المطابقة مع الطلب " + woman.request_number].filter(Boolean).join("\n").slice(-4000);
        const womanNote = [woman.admin_notes, "تمت المطابقة مع الطلب " + male.request_number].filter(Boolean).join("\n").slice(-4000);
        await db.from("portal_requests").update({ status: "matched", admin_notes: maleNote, updated_at: new Date().toISOString() }).eq("id", male.id);
        await db.from("portal_requests").update({ status: "matched", admin_notes: womanNote, updated_at: new Date().toISOString() }).eq("id", woman.id);
        await db.from("portal_request_events").insert([
          { request_id: male.id, event_type: "matched", old_status: male.status, new_status: "matched", note: matchNote, actor_user_id: authData.user.id },
          { request_id: woman.id, event_type: "matched", old_status: woman.status, new_status: "matched", note: matchNote, actor_user_id: authData.user.id }
        ]);
        return json({ success: true, match });
      }

      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      let eventType = operation;

      if (operation === "verify_payment") {
        if (current.request_kind === "women") return json({ error: "هذا الطلب مجاني ولا يحتاج إلى دفع." }, 400);
        if (current.payment_status === "verified") return json({ error: "تم تأكيد الدفع مسبقاً. يمكنك الآن تحديد رقم الطلب يدوياً." }, 409);
        patch.payment_status = "verified";
        patch.status = "accepted";
        patch.approved_at = new Date().toISOString();
      } else if (operation === "assign_number") {
        const supplied = clean(body.assigned_number, 30);
        if (!supplied) return json({ error: "أدخل رقم الطلب الذي تريد تخصيصه." }, 400);
        if (current.request_kind === "women") {
          if (current.women_request_type !== "public_post") return json({ error: "طلب المطابقة الخاصة لا يحتاج إلى رقم طلب عام." }, 400);
          const { data: duplicate } = await db.from("portal_requests").select("id").eq("public_request_number", supplied).neq("id", current.id).maybeSingle();
          if (duplicate) return json({ error: "هذا الرقم مستخدم لطلب آخر. اختر رقماً مختلفاً." }, 409);
          patch.public_request_number = supplied;
        } else {
          if (!/^\d{1,8}$/.test(supplied) || Number(supplied) < 1) return json({ error: "رقم الطلب يجب أن يكون رقماً صحيحاً موجباً." }, 400);
          const number = Number(supplied);
          const { data: duplicate } = await db.from("portal_requests").select("id").eq("queue_number", number).in("request_kind", ["standard","vip"]).neq("id", current.id).maybeSingle();
          if (duplicate) return json({ error: "هذا الرقم مستخدم لطلب رجل آخر. اختر رقماً مختلفاً." }, 409);
          if (current.request_kind === "standard" && current.payment_status !== "verified") return json({ error: "أكد الدفع أولاً قبل تخصيص رقم الطلب." }, 409);
          patch.queue_number = number;
        }
        patch.status = "accepted";
        patch.approved_at = current.approved_at || new Date().toISOString();
      } else if (operation === "accept_women") {
        if (current.request_kind !== "women" || current.women_request_type !== "private_match") return json({ error: "هذا الإجراء مخصص لطلبات المطابقة الخاصة للفتيات." }, 400);
        patch.status = "matching";
        patch.approved_at = new Date().toISOString();
      } else if (operation === "accept_women_publish") {
        if (current.request_kind !== "women" || current.women_request_type !== "public_post") return json({ error: "هذا الإجراء مخصص لطلبات نشر الفتيات." }, 400);
        const assigned = clean(body.public_request_number, 30);
        if (!assigned) return json({ error: "أدخل رقم طلب الفتاة الذي تحدده الإدارة يدوياً." }, 400);
        const { data: duplicate } = await db.from("portal_requests").select("id").eq("public_request_number", assigned).neq("id", current.id).maybeSingle();
        if (duplicate) return json({ error: "هذا الرقم مستخدم لطلب آخر. اختاري رقماً مختلفاً." }, 409);
        patch.public_request_number = assigned;
        patch.status = "accepted";
        patch.approved_at = new Date().toISOString();
      } else if (operation === "reject") {
        patch.status = "rejected";
        if (current.request_kind !== "women") patch.payment_status = "rejected";
      } else if (operation === "set_priority") {
        if (current.request_kind !== "standard") return json({ error: "الأولوية اليدوية متاحة للدور العادي فقط." }, 400);
        patch.queue_priority = Math.max(-100, Math.min(100, Number(body.priority) || 0));
      } else if (operation === "mark_published") {
        if (!(current.request_kind === "standard" || (current.request_kind === "women" && current.women_request_type === "public_post" && current.public_request_number))) return json({ error: "النشر متاح للطلبات العادية وطلبات الفتيات المعتمدة للنشر فقط." }, 400);
        const published = clean(body.published_url, 500);
        if (!/^https:\/\/(www\.)?(facebook\.com|fb\.com)\//i.test(published)) return json({ error: "أدخل رابط منشور فيسبوك صحيحاً." }, 400);
        patch.published_url = published;
        patch.status = "published";
      } else if (operation === "mark_matched") {
        if (current.request_kind !== "vip") return json({ error: "طلبات المطابقة الخاصة للفتيات يجب ربطها بطلب رجل، ولا يمكن إغلاقها دون تسجيل المطابقة." }, 400);
        patch.status = "matched";
      } else {
        return json({ error: "الإجراء غير معروف." }, 400);
      }

      if (note) patch.admin_notes = [current.admin_notes, note].filter(Boolean).join("\n").slice(-4000);
      const { data: updated, error } = await db.from("portal_requests").update(patch).eq("id", id).select("*").single();
      if (error) return json({ error: "تعذر تحديث الطلب." }, 500);
      await db.from("portal_request_events").insert({
        request_id: id,
        event_type: eventType,
        old_status: current.status,
        new_status: updated.status,
        note: note || null,
        actor_user_id: authData.user.id,
      });
      return json({ success: true, request: updated });
    }

    return json({ error: "الإجراء غير معروف." }, 400);
  } catch (error) {
    console.error("khitba portal function error", error);
    return json({ error: "حدث خطأ غير متوقع. يرجى المحاولة لاحقاً." }, 500);
  }
});