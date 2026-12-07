(() => {
"use strict";

const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({
 "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
}[c]));
const rpc=(name,args={})=>supabaseClient.rpc(name,args);

function statusText(s) {
 return ({pending:"بانتظار المراجعة",approved:"تمت الموافقة",rejected:"مرفوض",claimed:"تم إنشاء الحساب"})[s]||s;
}

function init() {
 const list=document.getElementById("marketAdminList");
 if(!list||document.getElementById("marketAccountsAdmin"))return;

 list.insertAdjacentHTML("afterend",`
  <section id="marketAccountsAdmin" style="margin-top:20px;padding:15px;border:1px solid #dbe3ec;border-radius:14px;background:#fff">
   <h2>طلبات الحسابات الدائمة</h2>
   <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
    <b id="marketAccountCount">—</b>
    <button type="button" id="marketAccountsRefresh">تحديث الطلبات</button>
   </div>
   <div id="marketAccountRequests" style="margin-top:12px">اضغط تحديث الطلبات.</div>
  </section>
 `);
 document.getElementById("marketAccountsRefresh").onclick=load;
 load();

 if(typeof window.openMarketAdmin==="function"&&!window.openMarketAdmin.__accountsWrapped) {
  const original=window.openMarketAdmin;
  const wrapped=async function(...args) {
   const result=await original.apply(this,args);
   await load();
   return result;
  };
  wrapped.__accountsWrapped=true;
  window.openMarketAdmin=wrapped;
 }
}

async function load() {
 const box=document.getElementById("marketAccountRequests");
 if(!box)return;
 box.textContent="جاري تحميل الطلبات...";
 const {data,error}=await rpc("market_admin_account_requests");
 if(error){box.textContent="تعذر تحميل الطلبات: "+error.message;return;}
 const rows=data||[];
 document.getElementById("marketAccountCount").textContent="عدد الطلبات: "+rows.length;
 if(!rows.length){box.textContent="لا توجد طلبات حسابات حالياً.";return;}

 box.innerHTML=rows.map(r=>`
  <article style="border:1px solid #dbe3ec;border-radius:12px;padding:13px;margin:10px 0;background:#f8fafc">
   <h3 style="margin:0 0 7px">طلب حساب · ${esc(statusText(r.status))}</h3>
   <p>الهاتف: <b>${esc(r.phone)}</b></p>
   <p>عدد الإعلانات: ${Number(r.ad_count||0)} · الاسم المستعار: ${esc(r.nickname||"لم يُنشأ بعد")}</p>
   <small>${esc(new Date(r.created_at).toLocaleString("ar"))}</small>
   <p>${r.admin_note?'ملاحظة الإدارة: '+esc(r.admin_note):''}</p>
   <textarea id="maAdminNote_${r.id}" placeholder="ملاحظة أو سبب القرار" style="width:100%;min-height:55px;margin-top:8px">${esc(r.admin_note||"")}</textarea>
   <div style="display:flex;gap:7px;flex-wrap:wrap;margin-top:8px">
    ${r.status!=="claimed"?`
     <button type="button" onclick="marketAccountDecision('${r.id}','approve')">موافقة</button>
     <button type="button" style="background:#a52a2a" onclick="marketAccountDecision('${r.id}','reject')">رفض</button>
    `:''}
    <button type="button" onclick="marketAccountMessages('${r.id}')">فتح المحادثة</button>
   </div>
   <div id="maAdminChat_${r.id}" style="margin-top:10px"></div>
  </article>
 `).join("");
}

window.marketAccountDecision=async(id,decision)=>{
 const note=document.getElementById("maAdminNote_"+id)?.value||"";
 if(!confirm(decision==="approve"?"الموافقة على طلب الحساب؟":"رفض طلب الحساب؟"))return;
 const {error}=await rpc("market_admin_account_decide",{
  p_request_id:id,p_decision:decision,p_note:note
 });
 if(error){alert(error.message);return;}
 await load();
};

window.marketAccountMessages=async(id)=>{
 const box=document.getElementById("maAdminChat_"+id);
 box.textContent="جاري تحميل المحادثة...";
 const {data,error}=await rpc("market_admin_account_get_messages",{p_request_id:id});
 if(error){box.textContent=error.message;return;}
 box.innerHTML=`
  <div style="background:#fff;border:1px solid #ddd;border-radius:9px;padding:10px;max-height:230px;overflow:auto">
   ${(data||[]).map(m=>`
    <div style="padding:7px;border-bottom:1px solid #eee">
     <b>${m.sender==="admin"?"الإدارة":"صاحب الطلب"}</b>
     <p style="white-space:pre-wrap;margin:5px 0">${esc(m.body)}</p>
     <small>${esc(new Date(m.created_at).toLocaleString("ar"))}</small>
    </div>
   `).join("")||"لا توجد رسائل بعد."}
  </div>
  <textarea id="maAdminReply_${id}" placeholder="اكتب رسالة لصاحب الطلب" style="width:100%;min-height:65px;margin-top:8px"></textarea>
  <button type="button" id="maAdminSend_${id}">إرسال الرسالة</button>
 `;
 document.getElementById("maAdminSend_"+id).onclick=async()=>{
  const body=document.getElementById("maAdminReply_"+id).value.trim();
  if(!body)return;
  const {error}=await rpc("market_admin_account_send_message",{
   p_request_id:id,p_body:body
  });
  if(error){alert(error.message);return;}
  await window.marketAccountMessages(id);
 };
};

if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);
else init();
})();
