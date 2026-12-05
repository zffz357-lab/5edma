const gdList = document.getElementById('casesList');
let gdFilter = 'all';
let gdCases = [];

function gdEscape(v=''){
  return String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function gdVisitorKey(){
  let k=localStorage.getItem('gd_visitor_key');
  if(!k){k=crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random();localStorage.setItem('gd_visitor_key',k);}
  return k;
}
async function gdLoadFunds(){
  const {data,error}=await gdSupabase.from('gd_funds').select('*').eq('active',true);
  if(error){console.warn(error);return;}
  for(const f of data||[]){
    const box=f.fund_key==='help'?'helpFundDetails':'appFundDetails';
    const status=f.fund_key==='help'?'helpFundStatus':'appFundStatus';
    const details=document.getElementById(box);
    const state=document.getElementById(status);
    details.textContent=[f.description,f.payment_name,f.payment_details].filter(Boolean).join('\n')||'الصندوق مفعّل، تواصل مع الإدارة لمعرفة طريقة المساهمة.';
    if(f.qr_url){
      const img=document.createElement('img');img.src=f.qr_url;img.alt='رمز المساهمة';img.style='display:block;max-width:180px;max-height:180px;object-fit:contain;margin:12px auto;border-radius:10px';
      details.appendChild(img);
    }
    state.textContent='الصندوق مفعّل – يرجى التأكد من بيانات المساهمة قبل التحويل';
  }
}
function gdRenderCases(){
  const items=gdCases.filter(c=>gdFilter==='all'||c.category===gdFilter);
  if(!items.length){gdList.innerHTML='<div class="gd-empty">لا توجد حالات منشورة ضمن هذا التصنيف حالياً.</div>';return;}
  gdList.innerHTML=items.map(c=>{
    const img=c.image_url&&/^https?:\/\//i.test(c.image_url)?`<img loading="lazy" src="${gdEscape(c.image_url)}" alt="صورة الحالة">`:'';
    return `<article class="gd-case">${img}<div class="gd-case-body">
      <div class="gd-tags"><span class="gd-tag">${gdEscape(c.category)}</span>${c.field_verified?'<span class="gd-tag gd-verified">✓ موثّقة ميدانياً من إدارة خدمة</span>':'<span class="gd-tag">لم يتم التحقق الميداني</span>'}</div>
      <h3>${gdEscape(c.display_name)}</h3><p>📍 ${gdEscape(c.area)} ${c.age?` · العمر: ${Number(c.age)}`:''}</p>
      <p><b>المساعدة المطلوبة:</b> ${gdEscape(c.need)}</p><p>${gdEscape(c.summary)}</p>
      <p>حالة الطلب: ${c.case_status==='in_progress'?'المساعدة قيد المتابعة':c.case_status==='completed'?'اكتملت المساعدة':'مفتوحة'}</p>
      <div class="gd-case-actions"><button class="gd-contribute" onclick="gdContribute('${c.id}')">ساهمت في مساعدة الحالة</button><a class="gd-contact" target="_blank" rel="noopener" href="https://wa.me/963932054064?text=${encodeURIComponent('مرحباً، أريد الاستفسار عن حالة منشورة في قسم فاعلين الخير، رقم الحالة: '+c.id)}">التواصل عبر إدارة خدمة</a></div>
    </div></article>`;
  }).join('');
}
function gdPopulateVisitCases(){
  const select=document.getElementById('visitCaseSelect');
  if(!select)return;
  const current=select.value;
  select.innerHTML='<option value="">اختر الحالة التي تريد زيارتها</option>'+
    gdCases.map(c=>`<option value="${gdEscape(c.id)}">${gdEscape(c.display_name)} – ${gdEscape(c.area)} (${gdEscape(c.category)})</option>`).join('');
  if(current && gdCases.some(c=>c.id===current))select.value=current;
}

async function gdLoadCases(){
  gdList.innerHTML='<div class="gd-empty">جاري تحميل الحالات…</div>';
  const {data,error}=await gdSupabase.from('gd_cases').select('id,display_name,age,area,category,need,summary,image_url,field_verified,case_status,created_at').eq('status','approved').order('created_at',{ascending:false});
  if(error){gdList.innerHTML='<div class="gd-empty">تعذر تحميل الحالات حالياً. يرجى المحاولة لاحقاً.</div>';console.error(error);return;}
  gdCases=data||[];gdRenderCases();gdPopulateVisitCases();
}
async function gdContribute(id){
  if(!confirm('هل ساهمت فعلاً في مساعدة هذه الحالة؟ سيتم إرسال التأكيد للمراجعة، ولن يُحتسب قبل موافقة الإدارة.'))return;
  const {error}=await gdSupabase.rpc('gd_submit_contribution',{p_case_id:id,p_visitor_key:gdVisitorKey()});
  if(error){alert(error.code==='23505'?'سبق أن أرسلت تأكيداً لهذه الحالة من هذا المتصفح.':'تعذر إرسال التأكيد: '+error.message);return;}
  alert('وصل تأكيدك، وسيظهر ضمن المساهمات بعد مراجعة الإدارة. شكراً لفاعلي الخير.');
}
document.querySelectorAll('.gd-filters button').forEach(b=>b.addEventListener('click',()=>{
  document.querySelectorAll('.gd-filters button').forEach(x=>x.classList.remove('active'));
  b.classList.add('active');gdFilter=b.dataset.filter;gdRenderCases();
}));
document.getElementById('caseForm').addEventListener('submit',async e=>{
  e.preventDefault();
  const form=e.currentTarget,fd=new FormData(form),msg=document.getElementById('caseMessage');
  const row={
    display_name:String(fd.get('display_name')).trim(),
    age:fd.get('age')?Number(fd.get('age')):null,
    area:String(fd.get('area')).trim(),category:String(fd.get('category')),
    need:String(fd.get('need')).trim(),summary:String(fd.get('summary')).trim(),
    contact_name:String(fd.get('contact_name')).trim(),contact_phone:String(fd.get('contact_phone')).trim(),
    image_url:String(fd.get('image_url')||'').trim()||null,status:'pending'
  };
  if(row.image_url&&!/^https?:\/\//i.test(row.image_url)){msg.textContent='رابط الصورة غير صالح.';return;}
  msg.textContent='جاري إرسال الطلب…';
  const {error}=await gdSupabase.rpc('gd_submit_case',{
    p_display_name:row.display_name,
    p_age:row.age,
    p_area:row.area,
    p_category:row.category,
    p_need:row.need,
    p_summary:row.summary,
    p_contact_name:row.contact_name,
    p_contact_phone:row.contact_phone,
    p_image_url:row.image_url
  });
  if(error){msg.textContent='تعذر إرسال الطلب: '+error.message;return;}
  form.reset();msg.textContent='تم استلام طلبك بنجاح. سيبقى قيد المراجعة ولن يظهر قبل موافقة الإدارة.';
});

const gdVisitForm=document.getElementById('visitForm');
if(gdVisitForm)gdVisitForm.addEventListener('submit',async e=>{
  e.preventDefault();
  const form=e.currentTarget,fd=new FormData(form);
  const msg=document.getElementById('visitMessage');
  const submit=form.querySelector('button[type="submit"]');
  const row={
    case_id:String(fd.get('case_id')||''),
    visitor_name:String(fd.get('visitor_name')||'').trim(),
    visitor_phone:String(fd.get('visitor_phone')||'').trim(),
    message:String(fd.get('message')||'').trim(),
    status:'pending'
  };
  if(!gdCases.some(c=>c.id===row.case_id)){
    msg.textContent='يرجى اختيار حالة منشورة من القائمة.';
    return;
  }
  if(row.visitor_name.length<2||row.visitor_phone.length<5){
    msg.textContent='يرجى إدخال الاسم ورقم هاتف صحيح.';
    return;
  }
  submit.disabled=true;
  msg.textContent='جاري إرسال طلبك للمراجعة…';
  const {error}=await gdSupabase.from('gd_visit_requests').insert(row);
  submit.disabled=false;
  if(error){
    msg.textContent='تعذر إرسال الطلب: '+error.message;
    return;
  }
  form.reset();
  msg.textContent='وصل طلبك بنجاح، وستراجعه إدارة خدمة وتتواصل معك. شكراً لتطوعك.';
});

gdLoadFunds();gdLoadCases();
