function openModal(id){document.getElementById(id).classList.add('show')}
function closeModal(id){document.getElementById(id).classList.remove('show')}
function submitDemo(event,type){
 event.preventDefault();
 if(type==='login') alert('واجهة الحساب جاهزة شكلياً. سيتم ربط التسجيل الآمن والتفعيل اليدوي في الخطوة التالية. لا تستخدم كلمة مرور حقيقية الآن.');
 else alert('تم اختبار النموذج شكلياً فقط. لم يتم إرسال أو حفظ أي بيانات؛ سنربطه بلوحة الإدارة بعد تجهيز قاعدة البيانات.');
 closeModal(type==='login'?'loginModal':'requestModal');
}
function selectCategory(category){
 if(category==='free'){
  document.getElementById('sectionTitle').textContent='طلبات الزواج العادية';
  document.getElementById('resultCount').textContent='مثالان توضيحيان';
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
document.querySelectorAll('.modal-backdrop').forEach(m=>m.addEventListener('click',e=>{if(e.target===m)m.classList.remove('show')}));
