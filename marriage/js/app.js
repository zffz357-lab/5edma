function openModal(id){document.getElementById(id).classList.add('show')}
function closeModal(id){document.getElementById(id).classList.remove('show')}

function submitDemo(event,type){
 event.preventDefault();

 if(type==='login'){
  alert('تسجيل الحساب والتفعيل سيُربطان لاحقاً. هذه المرحلة مخصصة لإرسال طلب الزواج عبر واتساب.');
  return;
 }

 const form=document.getElementById('marriageRequestForm');
 const data=new FormData(form);
 const fields=[
  ['الجنس','gender'],
  ['العمر','age'],
  ['المهنة','job'],
  ['المدينة والمنطقة','city'],
  ['الطائفة','religion'],
  ['الطائفة المطلوبة','preferred_religion'],
  ['العمر المطلوب من','age_from'],
  ['العمر المطلوب إلى','age_to'],
  ['نبذة عن صاحب الطلب','about'],
  ['مواصفات الشريك المطلوب','partner'],
  ['طريقة التواصل','contact'],
  ['مرجع تحويل شام كاش','payment_ref'],
  ['نوع الطلب','request_type']
 ];

 let message='مرحباً، أنا عضو في برنامج زواج بالحلال وأرغب بتثبيت طلب زواج.\n\n';
 fields.forEach(([label,key])=>{
  const value=(data.get(key)||'').toString().trim();
  message+=label+': '+(value||'لم يحدد')+'\n';
 });
 message+='\nأرجو مراجعة الطلب والتواصل معي لاستكمال إجراءات التثبيت.';

 const whatsapp='https://wa.me/963932054064?text='+encodeURIComponent(message);
 window.open(whatsapp,'_blank');
 closeModal('requestModal');
}

function selectCategory(category){
 if(category==='free'){
  document.getElementById('sectionTitle').textContent='طلبات الزواج العادية';
  document.getElementById('resultCount').textContent='نماذج توضيحية';
  document.getElementById('listSection').scrollIntoView({behavior:'smooth'});
 }else{
  document.getElementById('vipText').textContent=category==='women'?'عروض النساء VIP مخصصة للرجال أصحاب الاشتراكات الفعالة.':'عروض الرجال VIP مخصصة للنساء صاحبات الاشتراكات الفعالة.';
  openModal('vipModal');
 }
}

function applyFilters(){
 const city=document.getElementById('cityFilter').value;
 const age=document.getElementById('ageFilter').value;
 const job=document.getElementById('jobFilter').value.trim().toLowerCase();
 let visible=0;
 document.querySelectorAll('#offerCards .offer-card').forEach(card=>{
  const a=Number(card.dataset.age),range=age?age.split('-').map(Number):[0,999];
  const ok=(!city||card.dataset.city===city)&&a>=range[0]&&a<=range[1]&&(!job||card.dataset.job.toLowerCase().includes(job));
  card.hidden=!ok;if(ok)visible++;
 });
 document.getElementById('resultCount').textContent=visible+' نتائج';
 document.getElementById('emptyMessage').hidden=visible>0;
}

document.querySelectorAll('.modal-backdrop').forEach(m=>m.addEventListener('click',e=>{
 if(e.target===m)m.classList.remove('show');
}));
