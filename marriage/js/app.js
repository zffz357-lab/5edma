let selectedGender = null;

function openLogin(){
  document.getElementById('loginModal').classList.add('show');
}
function closeModal(id){
  document.getElementById(id).classList.remove('show');
}
function chooseGender(gender,button){
  selectedGender=gender;
  document.querySelectorAll('.gender-choice').forEach(x=>x.classList.remove('selected'));
  button.classList.add('selected');
}
function showDemoNotice(){
  const phone=document.getElementById('phone').value.trim();
  if(!phone || !selectedGender){
    alert('يرجى إدخال رقم الهاتف واختيار الجنس.');
    return;
  }
  alert('هذه معاينة تصميم فقط. سيتم لاحقاً ربط طلب التفعيل بلوحة الإدارة ونظام الرمز اليدوي.');
}
function selectCategory(category){
  if(category==='free'){
    document.getElementById('sectionTitle').textContent='طلبات الزواج العادية';
    document.getElementById('sectionEyebrow').textContent='القسم المجاني';
    document.getElementById('resultCount').textContent='نماذج توضيحية';
    document.getElementById('emptyMessage').textContent='ستظهر هنا طلبات الرجال العادية المعتمدة من الإدارة. البطاقات الحالية أمثلة تصميم وليست إعلانات حقيقية.';
    document.getElementById('offerCards').innerHTML=`
      <article class="offer-card"><div class="avatar purple-avatar">♂</div><div class="offer-info"><span class="sample">نموذج توضيحي</span><h3>طلب زواج عادي</h3><p>العمر: 29 سنة · المهنة: مهندس</p><p>المنطقة: دمشق</p></div><span class="free-tag">عادي</span></article>
      <article class="offer-card"><div class="avatar purple-avatar">♂</div><div class="offer-info"><span class="sample">نموذج توضيحي</span><h3>طلب زواج عادي</h3><p>العمر: 32 سنة · المهنة: موظف</p><p>المنطقة: ريف دمشق</p></div><span class="free-tag">عادي</span></article>`;
  }else{
    const isWomen=category==='women';
    document.getElementById('vipText').textContent=isWomen
      ?'عروض النساء VIP مخصصة للرجال أصحاب الاشتراكات الفعالة.'
      :'عروض الرجال VIP مخصصة للنساء صاحبات الاشتراكات الفعالة.';
    document.getElementById('vipModal').classList.add('show');
    return;
  }
  document.getElementById('listSection').scrollIntoView({behavior:'smooth'});
}
document.querySelectorAll('.modal-backdrop').forEach(backdrop=>{
  backdrop.addEventListener('click',e=>{
    if(e.target===backdrop)backdrop.classList.remove('show');
  });
});
