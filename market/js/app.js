const SB_URL="https://mankbdsgolwabyjlhgbq.supabase.co";
const SB_KEY="sb_publishable_TyeZfdpFSx0dTmZcZVrGTQ_gaVhF92q";
localStorage.removeItem("5edma-market-auth-v1");
const db=window.supabase.createClient(SB_URL,SB_KEY,{
 auth:{storageKey:"5edma-market-auth-v2"}
});
window.marketDB=db;
const $=id=>document.getElementById(id);
let visitorKey=localStorage.getItem("market_visitor_key");
if(!visitorKey){visitorKey=crypto.randomUUID()+crypto.randomUUID();localStorage.setItem("market_visitor_key",visitorKey);}
const hashKey=visitorKey;
window.marketGuestKey=visitorKey;
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const rpc=(name,args)=>db.rpc(name,args);
$("showAdd").onclick=()=>{$("addPanel").classList.toggle("hidden");$("minePanel").classList.add("hidden");window.scrollTo({top:$("addPanel").offsetTop-10,behavior:"smooth"});};
$("showMine").onclick=()=>{$("minePanel").classList.toggle("hidden");$("addPanel").classList.add("hidden");};
$("loadMine").onclick=()=>loadMine($("recoveryInput").value.trim());
async function compress(file){
 return new Promise((resolve,reject)=>{
  const img=new Image(),url=URL.createObjectURL(file);
  img.onload=async()=>{
   try{
    let scale=Math.min(1,1400/Math.max(img.width,img.height));
    let blob=null;
    for(let attempt=0;attempt<9;attempt++){
     const c=document.createElement("canvas");
     c.width=Math.max(1,Math.round(img.width*scale));
     c.height=Math.max(1,Math.round(img.height*scale));
     c.getContext("2d").drawImage(img,0,0,c.width,c.height);
     const quality=[.78,.68,.58,.48,.38,.32,.28,.24,.20][attempt];
     blob=await new Promise(r=>c.toBlob(r,"image/jpeg",quality));
     if(blob && blob.size<=1024*1024)break;
     scale*=.82;
    }
    URL.revokeObjectURL(url);
    if(!blob || blob.size>1024*1024)throw Error("تعذر ضغط الصورة إلى أقل من 1MB");
    resolve(blob);
   }catch(e){URL.revokeObjectURL(url);reject(e);}
  };
  img.onerror=()=>{URL.revokeObjectURL(url);reject(Error("تعذر قراءة الصورة"));};
  img.src=url;
 });
}
async function uploadImages(){
 const selected=[...$("images").files];
 if(selected.length>8)throw Error("الحد الأقصى ثماني صور للإعلان الواحد");
 const files=selected,urls=[];
 for(const f of files){
  if(!/^image\/(jpeg|png|webp)$/i.test(f.type))throw Error("صيغة الصورة غير مدعومة: "+f.name);
  const blob=await compress(f),path=crypto.randomUUID()+".jpg";
  const {error}=await db.storage.from("marketplace-images").upload(path,blob,{contentType:"image/jpeg"});
  if(error)throw error;
  const {data}=db.storage.from("marketplace-images").getPublicUrl(path);urls.push(data.publicUrl);
 }
 return urls;
}
$("adForm").onsubmit=async e=>{
 e.preventDefault();const btn=$("submitAd"),msg=$("formMessage");btn.disabled=true;msg.textContent="جاري تجهيز الصور وإرسال الإعلان...";
 try{
  const images=await uploadImages();
  const args={p_key:visitorKey,p_title:$("title").value,p_description:$("description").value,
   p_condition:$("condition").value,p_price:Number($("price").value),p_currency:$("currency").value,
   p_location:$("location").value,p_type:$("type").value,p_business:$("business").value,
   p_phone:$("phone").value,p_images:images};
  const {data,error}=await rpc("market_submit_ad",args);if(error)throw error;
  localStorage.setItem("market_visitor_key",visitorKey);
  msg.textContent="تم استلام إعلانك وهو الآن بانتظار موافقة الإدارة. أصبح بإمكانك طلب حساب موثّق من زر إعلاناتي ورسائلي.";
  $("showMine").hidden=false;
  $("adForm").reset();
 }catch(err){msg.textContent="تعذر الإرسال: "+err.message;}
 finally{btn.disabled=false;}
};
async function loadAds(){
 const {data,error}=await db.from("marketplace_ads").select("id,title,description,condition,price,currency,location,advertiser_type,business_name,images,created_at,status,owner_verified,owner_nickname").in("status",["approved","sold"]).gt("expires_at",new Date().toISOString()).order("created_at",{ascending:false});
 if(error){$("ads").innerHTML='<p class="empty">تعذر تحميل الإعلانات حالياً.</p>';return;}
 renderAds(data||[]);
}
function renderAds(rows){
 const q=$("search").value.trim().toLowerCase(),condition=$("filterCondition").value;
 rows=rows.filter(a=>(!condition||a.condition===condition)&&(!q||(a.title+" "+a.description+" "+a.location).toLowerCase().includes(q)));
 if(!rows.length){$("ads").innerHTML='<p class="empty">لا توجد إعلانات مطابقة حالياً.</p>';return;}
 $("ads").innerHTML=rows.map(a=>`<article class="ad">
 ${a.images?.[0]?`<img src="${esc(a.images[0])}" alt="${esc(a.title)}" loading="lazy">`:'<div style="height:175px;display:grid;place-items:center;background:#e8edf2;font-size:45px">📦</div>'}
 <div class="adbody"><span class="tag ${a.condition==='used'?'used':''}">${a.condition==='new'?'جديد':'مستعمل'}</span>
 <h3>${esc(a.title)} ${a.owner_verified?'<span class="market-verified-badge">✓ حساب موثّق</span>':''}</h3><div class="price">${Number(a.price).toLocaleString("en-US")} ${esc(a.currency)}</div>
 <div class="meta">📍 ${esc(a.location)} ${a.business_name?' · '+esc(a.business_name):''}</div>
 ${a.owner_verified&&a.owner_nickname?`<div class="meta">بواسطة: <b>${esc(a.owner_nickname)}</b></div>`:'' }
 <p class="meta">${esc(a.description.slice(0,110))}${a.description.length>110?'…':''}</p>
 <div class="adbuttons"><button onclick="contactSeller('${a.id}')">تواصل مع البائع</button><button class="secondary" onclick="likeAd('${a.id}')">♡ إعجاب</button></div>
 </div></article>`).join("");
}
window.contactSeller=async id=>{
 const {data,error}=await rpc("market_get_contact",{p_id:id});if(error){alert(error.message);return;}
 const number=String(data).replace(/[^\d+]/g,"");
 if(confirm("سيتم فتح واتساب للتواصل مع صاحب الإعلان. متابعة؟"))window.open("https://wa.me/"+number.replace(/^\+/,""),"_blank");
};
window.likeAd=async id=>{
 const {data,error}=await rpc("market_toggle_like",{p_id:id,p_key:visitorKey});
 if(error){alert(error.message);return;}alert("عدد الإعجابات: "+data);
};
async function loadMine(key){
 if(!key||key.length<20){alert("أدخل رمز الاسترجاع الصحيح");return;}
 const {data,error}=await rpc("market_my_ads",{p_key:key});
 if(error){alert(error.message);return;}
 $("mineList").innerHTML=(data||[]).length?(data||[]).map(a=>`<div class="mineitem"><b>${esc(a.title)}</b><br>الحالة: ${esc(({pending:"بانتظار الموافقة",needs_edit:"يحتاج تعديلاً",approved:"منشور",rejected:"مرفوض",sold:"تم البيع"})[a.status]||a.status)}${a.admin_note?'<p class="notice">رسالة الإدارة: '+esc(a.admin_note)+'</p>':''}<button onclick="openMessages('${a.id}','${esc(key)}')">الرسائل الخاصة مع الإدارة</button></div>`).join(""):'<p class="empty">لا توجد إعلانات مرتبطة بهذا الرمز.</p>';
}
window.openMessages=async(id,key)=>{
 const {data,error}=await rpc("market_get_messages",{p_key:key,p_id:id});if(error){alert(error.message);return;}
 let msg=(data||[]).map(m=>(m.sender==="admin"?"الإدارة: ":"أنت: ")+m.body).join("\n\n");
 const body=prompt("محادثتك الخاصة مع الإدارة:\n\n"+(msg||"لا توجد رسائل بعد")+"\n\nاكتب ردك هنا:");
 if(body?.trim()){const r=await rpc("market_send_message",{p_key:key,p_id:id,p_sender:"owner",p_body:body});if(r.error)alert(r.error.message);else alert("تم إرسال رسالتك للإدارة.");}
};
$("search").oninput=loadAds;$("filterCondition").onchange=loadAds;
loadAds();
