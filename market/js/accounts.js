(() => {
"use strict";

const db = window.marketDB;
const key = () => localStorage.getItem("market_visitor_key") || "";
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g,c=>({
 "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
}[c]));
const rpc = (name,args={}) => db.rpc(name,args);
const emailForPhone = phone => "u"+String(phone).replace(/\D/g,"")+"@example.com";

const oldPanel = $("minePanel");
const area = document.createElement("section");
area.id = "marketAccountArea";
area.className = "panel hidden";
area.innerHTML = `
 <button type="button" id="maBackToAds" class="ma-back">‹ العودة إلى الإعلانات</button>
 <div id="marketAccountContent">جاري التحميل...</div>
`;
oldPanel.insertAdjacentElement("afterend",area);
oldPanel.classList.add("hidden");

$("maBackToAds").onclick = () => {
 area.classList.add("hidden");
 $("ads").scrollIntoView({behavior:"smooth",block:"start"});
};

$("showMine").onclick = async () => {
 $("addPanel").classList.add("hidden");
 area.classList.toggle("hidden");
 if (!area.classList.contains("hidden")) {
  area.scrollIntoView({behavior:"smooth",block:"start"});
  await render();
 }
};

function statusText(s) {
 return ({
  pending:"طلبك قيد المراجعة لدى الإدارة",
  approved:"تمت الموافقة على طلبك",
  rejected:"لم تتم الموافقة على الطلب",
  claimed:"تم تفعيل حسابك ونقل إعلاناتك"
 })[s] || s || "غير محدد";
}

async function render() {
 const box=$("marketAccountContent");
 box.innerHTML='<p class="hint">جاري تحميل بيانات الحساب...</p>';

 const {data:sessionData}=await db.auth.getSession();
 const user=sessionData?.session?.user;

 if(user) {
  await renderMember(box);
  return;
 }

 const {data:requestData,error}=await rpc("market_account_request_status",{p_key:key()});
 if(error) {
  box.innerHTML='<p class="notice">تعذر تحميل حالة الطلب: '+esc(error.message)+'</p>';
  return;
 }

 const request=requestData?.[0];

 if(request?.status==="approved") {
  box.innerHTML=`
   <h2>تمت الموافقة على طلبك</h2>
   <p class="hint">أنشئ حسابك الدائم الآن. استخدم رقم الهاتف نفسه الذي قدمته للإدارة.</p>
   <label>رقم الهاتف</label>
   <input id="maPhone" value="${esc(request.phone)}" readonly>
   <label>الاسم المستعار</label>
   <input id="maNickname" maxlength="30" placeholder="الاسم الذي سيظهر على إعلاناتك">
   <label>الجنس</label>
   <select id="maGender">
    <option value="">اختر</option>
    <option value="male">ذكر</option>
    <option value="female">أنثى</option>
   </select>
   <label>كلمة المرور</label>
   <input id="maPassword" type="password" minlength="8" placeholder="8 أحرف على الأقل">
   <button id="maCreate">إنشاء الحساب ونقل إعلاناتي</button>
   <p id="maMessage" class="hint"></p>
   <hr>
   <h3>لدي حساب سابق؟</h3>
   ${loginForm()}
  `;
  $("maCreate").onclick=createAccount;
  $("maLogin").onclick=login;
  return;
 }

 if(request) {
  const {data:messages}=await rpc("market_account_get_messages",{p_key:key()});
  box.innerHTML=`
   <h2>طلب الحساب الدائم</h2>
   <p class="notice">${esc(statusText(request.status))}</p>
   <p class="hint">رقم الهاتف: ${esc(request.phone)}</p>
   ${request.admin_note?'<p class="notice">ملاحظة الإدارة: '+esc(request.admin_note)+'</p>':''}
   <div class="ma-chat" id="maChat">${(messages||[]).map(messageHTML).join("") || '<p class="hint">لا توجد رسائل بعد.</p>'}</div>
   <textarea id="maReply" placeholder="اكتب رسالتك للإدارة"></textarea>
   <button id="maSend">إرسال الرسالة</button>
   <p id="maMessage" class="hint"></p>
   ${request.status==="rejected"?'<p class="hint">يمكنك تقديم طلب جديد بعد مراجعة الملاحظة.</p>':''}
   <hr><h3>لدي حساب دائم؟</h3>${loginForm()}
  `;
  $("maSend").onclick=sendRequestMessage;
  $("maLogin").onclick=login;
  return;
 }

 box.innerHTML=`
  <h2>إعلاناتي وحسابي</h2>
  <p class="hint">يمكنك نشر الإعلانات كزائر دون إنشاء حساب. وبعد نشر إعلان واحد على الأقل، تستطيع طلب حساب دائم من الإدارة.</p>
  <label>رقم الهاتف</label>
  <input id="maRequestPhone" type="tel" placeholder="رقم الهاتف">
  <button id="maRequest">طلب حساب دائم من الإدارة</button>
  <p id="maMessage" class="hint"></p>
  <hr><h3>لدي حساب دائم؟</h3>${loginForm()}
 `;
 $("maRequest").onclick=requestAccount;
 $("maLogin").onclick=login;
}

function loginForm() {
 return `
  <label>رقم الهاتف</label>
  <input id="maLoginPhone" type="tel" placeholder="رقم الهاتف">
  <label>كلمة المرور</label>
  <input id="maLoginPassword" type="password" placeholder="كلمة المرور">
  <button id="maLogin">تسجيل الدخول</button>
  <p id="maLoginMessage" class="hint"></p>
 `;
}

function messageHTML(m) {
 return '<div class="ma-message"><b>'+
  (m.sender==="admin"?"الإدارة":"أنت")+
  '</b><p>'+esc(m.body)+'</p><small>'+
  esc(new Date(m.created_at).toLocaleString("ar"))+
  '</small></div>';
}

async function requestAccount() {
 const phone=$("maRequestPhone").value.trim();
 const msg=$("maMessage");
 msg.textContent="جاري إرسال الطلب...";
 const {error}=await rpc("market_request_account",{p_key:key(),p_phone:phone});
 if(error){msg.textContent=error.message;return;}
 await render();
}

async function sendRequestMessage() {
 const body=$("maReply").value.trim();
 if(!body)return;
 const {error}=await rpc("market_account_send_message",{p_key:key(),p_body:body});
 if(error){$("maMessage").textContent=error.message;return;}
 await render();
}

async function createAccount() {
 const phone=$("maPhone").value;
 const nickname=$("maNickname").value.trim();
 const gender=$("maGender").value;
 const password=$("maPassword").value;
 const msg=$("maMessage");

 if(nickname.length<2){msg.textContent="اكتب اسماً مستعاراً من حرفين على الأقل.";return;}
 if(!gender){msg.textContent="اختر الجنس.";return;}
 if(password.length<8){msg.textContent="كلمة المرور يجب ألا تقل عن 8 أحرف.";return;}

 const email=emailForPhone(phone);
 msg.textContent="جاري إنشاء الحساب...";
 let result=await db.auth.signUp({email,password});
 let user=result.data?.user;
 let session=result.data?.session;

 if(result.error) {
  const signIn=await db.auth.signInWithPassword({email,password});
  if(signIn.error){msg.textContent="تعذر إنشاء الحساب أو الدخول: "+result.error.message;return;}
  user=signIn.data.user;
  session=signIn.data.session;
 }

 if(!user){msg.textContent="لم يتم إنشاء الحساب. حاول مجدداً.";return;}
 if(!session) {
  msg.textContent="الحساب أُنشئ، لكن Supabase يطلب تأكيد البريد الإلكتروني. يجب تعطيل تأكيد البريد في إعدادات Auth حتى يستطيع المستخدم إكمال التفعيل دون رسالة تحقق.";
  return;
 }

 const {error}=await rpc("market_claim_account",{
  p_guest_key:key(),
  p_phone:phone,
  p_nickname:nickname,
  p_gender:gender
 });
 if(error){msg.textContent="تم تسجيل الدخول لكن تعذر نقل الإعلانات: "+error.message;return;}
 await render();
}

async function login() {
 const phone=$("maLoginPhone").value.trim();
 const password=$("maLoginPassword").value;
 const msg=$("maLoginMessage");
 if(!phone||!password){msg.textContent="أدخل رقم الهاتف وكلمة المرور.";return;}
 msg.textContent="جاري تسجيل الدخول...";
 const {error}=await db.auth.signInWithPassword({
  email:emailForPhone(phone),password
 });
 if(error){msg.textContent="تعذر تسجيل الدخول: "+error.message;return;}
 await render();
}

async function renderMember(box) {
 const {data,error}=await rpc("market_member_my_ads");
 if(error) {
  box.innerHTML='<p class="notice">تعذر تحميل حسابك: '+esc(error.message)+'</p><button id="maLogout">تسجيل الخروج</button>';
  $("maLogout").onclick=async()=>{await db.auth.signOut();await render();};
  return;
 }

 const rows=data||[];
 const nickname=rows[0]?.nickname||"عضو";
 box.innerHTML=`
  <h2>مرحباً ${esc(nickname)}</h2>
  <p class="ma-verified">✓ حساب موثّق</p>
  <p class="hint">إعلاناتك مرتبطة بحسابك ويمكنك الدخول إليها من أي جهاز.</p>
  <div id="maMemberAds">${rows.length?rows.map(ad=>`
   <article class="mineitem">
    <b>${esc(ad.title)}</b>
    <p>الحالة: ${esc(statusText(ad.status))}</p>
    ${ad.admin_note?'<p class="notice">رسالة الإدارة: '+esc(ad.admin_note)+'</p>':''}
    <button class="maOpenMessages" data-id="${esc(ad.id)}">الرسائل الخاصة مع الإدارة</button>
    <div id="maMessages_${esc(ad.id)}"></div>
   </article>
  `).join(""):'<p class="hint">لا توجد إعلانات مرتبطة بحسابك حتى الآن.</p>'}</div>
  <button id="maLogout">تسجيل الخروج</button>
 `;
 box.querySelectorAll(".maOpenMessages").forEach(b=>b.onclick=()=>memberMessages(b.dataset.id));
 $("maLogout").onclick=async()=>{await db.auth.signOut();await render();};
}

async function memberMessages(id) {
 const target=$("maMessages_"+id);
 const {data,error}=await rpc("market_member_get_messages",{p_id:id});
 if(error){target.textContent=error.message;return;}
 target.innerHTML=`
  <div class="ma-chat">${(data||[]).map(messageHTML).join("")||'<p class="hint">لا توجد رسائل.</p>'}</div>
  <textarea id="maMemberReply_${id}" placeholder="اكتب ردك للإدارة"></textarea>
  <button id="maMemberSend_${id}">إرسال</button>
 `;
 $("maMemberSend_"+id).onclick=async()=>{
  const body=$("maMemberReply_"+id).value.trim();
  if(!body)return;
  const {error}=await rpc("market_member_send_message",{p_id:id,p_body:body});
  if(error){alert(error.message);return;}
  await memberMessages(id);
 };
}

render();
})();
