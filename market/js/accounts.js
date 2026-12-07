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

let accountHistoryOpen=false;

function closeAccountPanel() {
 area.classList.add("hidden");
 accountHistoryOpen=false;
 $("ads").scrollIntoView({behavior:"smooth",block:"start"});
}

window.addEventListener("popstate", () => {
 if(accountHistoryOpen) closeAccountPanel();
});

$("maBackToAds").onclick = () => {
 if(accountHistoryOpen) history.back();
 else closeAccountPanel();
};

$("showMine").onclick = async () => {
 $("addPanel").classList.add("hidden");
 if(area.classList.contains("hidden")) {
  history.pushState({marketPanel:"account"},"","#market-account");
  accountHistoryOpen=true;
  area.classList.remove("hidden");
  area.scrollIntoView({behavior:"smooth",block:"start"});
  await render();
 } else if(accountHistoryOpen) {
  history.back();
 } else {
  closeAccountPanel();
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
  const {data:memberRows,error:memberError}=await rpc("market_member_my_ads");
  const verifiedMember=!memberError &&
   Array.isArray(memberRows) &&
   memberRows.length>0 &&
   memberRows.every(row=>row.is_verified===true);

  if(verifiedMember) {
   $("showMine").hidden=false;
   $("showMine").textContent="حسابي";
   await renderMember(box,memberRows);
   return;
  }

  // لا تكفي جلسة دخول عامة لمنح عضوية أو شارة توثيق في السوق.
  await db.auth.signOut();
 }

 const {data:requestData,error}=await rpc("market_account_request_status",{p_key:key()});
 if(error) {
  box.innerHTML='<p class="notice">تعذر تحميل حالة الطلب: '+esc(error.message)+'</p>';
  return;
 }

 const request=requestData?.[0];

 if(request) {
  $("showMine").hidden=false;
  $("showMine").textContent="إعلاناتي ورسائلي";
 }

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
   ${request.status==="rejected"?`
    <p class="hint">يمكنك إعادة تقديم الطلب بعد مراجعة ملاحظة الإدارة.</p>
    <label>رقم الهاتف</label>
    <input id="maRequestPhone" type="tel" value="${esc(request.phone)}">
    <button id="maRetryRequest">إعادة تقديم طلب التوثيق</button>
   `:''}
   <hr><h3>لدي حساب دائم؟</h3>${loginForm()}
  `;
  $("maSend").onclick=sendRequestMessage;
  if(request.status==="rejected") $("maRetryRequest").onclick=requestAccount;
  $("maLogin").onclick=login;
  return;
 }

 const {data:guestAds,error:guestAdsError}=await rpc("market_my_ads",{p_key:key()});
 if(guestAdsError || !Array.isArray(guestAds) || guestAds.length===0) {
  $("showMine").hidden=true;
  box.innerHTML='<h2>تصفح السوق بحرية</h2><p class="hint">يمكنك مشاهدة جميع الإعلانات ونشر إعلان كزائر. بعد نشر إعلان واحد على الأقل سيظهر لك خيار طلب حساب موثّق.</p>';
  return;
 }

 $("showMine").hidden=false;
 $("showMine").textContent="إعلاناتي ورسائلي";
 box.innerHTML=`
  <h2>طلب حساب موثّق</h2>
  <p class="hint">طلب الحساب متاح بعد نشر إعلان واحد على الأقل. أدخل رقم هاتفك، وستراجع الإدارة طلبك. بعد الموافقة يمكنك إنشاء كلمة المرور والاسم المستعار.</p>
  <label>رقم الهاتف</label>
  <input id="maRequestPhone" type="tel" placeholder="رقم الهاتف">
  <button id="maRequest">إرسال طلب التوثيق للإدارة</button>
  <p id="maMessage" class="hint"></p>
  <hr><h3>لدي حساب موثّق؟</h3>${loginForm()}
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

async function renderMember(box,rows) {
 rows=rows||[];
 const nickname=rows[0]?.nickname||"عضو";
 box.innerHTML=`
  <h2>مرحباً ${esc(nickname)}</h2>
  <p class="ma-verified">✓ حساب موثّق</p>
  <p class="hint">إعلاناتك مرتبطة بحسابك ويمكنك الدخول إليها من أي جهاز.</p>
  <label>تغيير الاسم المستعار</label>
  <input id="maNewNickname" maxlength="30" value="${esc(nickname)}" placeholder="اسمك المستعار">
  <p class="hint">يمكن تغيير الاسم مرة واحدة كل 7 أيام.</p>
  <button id="maChangeNickname">حفظ الاسم الجديد</button>
  <p id="maNicknameMessage" class="hint"></p>
  <div id="maMemberAds">${rows.map(ad=>`
   <article class="mineitem">
    <b>${esc(ad.title)}</b>
    <p>الحالة: ${esc(statusText(ad.status))}</p>
    ${ad.admin_note?'<p class="notice">رسالة الإدارة: '+esc(ad.admin_note)+'</p>':''}
    <button class="maOpenMessages" data-id="${esc(ad.id)}">الرسائل الخاصة مع الإدارة</button>
    <div id="maMessages_${esc(ad.id)}"></div>
   </article>
  `).join("")}</div>
  <button id="maLogout">تسجيل الخروج من السوق</button>
 `;
 box.querySelectorAll(".maOpenMessages").forEach(b=>b.onclick=()=>memberMessages(b.dataset.id));
 $("maChangeNickname").onclick=changeNickname;
 $("maLogout").onclick=async()=>{await db.auth.signOut();$("showMine").textContent="إعلاناتي ورسائلي";await render();};
}

async function changeNickname() {
 const nickname=$("maNewNickname").value.trim();
 const msg=$("maNicknameMessage");
 msg.textContent="جاري حفظ الاسم...";
 const {error}=await rpc("market_member_update_nickname",{p_nickname:nickname});
 if(error){msg.textContent=error.message;return;}
 await render();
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
