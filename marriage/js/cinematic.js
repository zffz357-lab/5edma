(() => {
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const introSeen = sessionStorage.getItem('5edma-marriage-intro-session') === '1';
  const intro = document.createElement('section');
  intro.className = 'mx-intro';
  intro.setAttribute('aria-label','افتتاحية زواج بالحلال');
  intro.innerHTML = '<div class="mx-intro-stage"><div class="mx-intro-rings"><i class="mx-intro-ring left"></i><i class="mx-intro-ring right"></i><i class="mx-intro-flash"></i></div><div class="mx-intro-brand">زواج بالحلال</div><div class="mx-intro-tagline">حكاية تبدأ بالتوافق... وتكتمل بالمودة</div></div><button class="mx-intro-skip" type="button">تخطي المقدمة ←</button>';
  const transition = document.createElement('div');
  transition.className = 'mx-transition';
  document.body.append(intro, transition);
  for (let i=0;i<24;i++) {
    const spark=document.createElement('i'); spark.className='mx-intro-spark';
    spark.style.setProperty('--a',(i*15)+'deg'); spark.style.setProperty('--d',(90+(i%5)*28)+'px');
    intro.querySelector('.mx-intro-rings').append(spark);
  }
  let introTimer;
  const closeIntro=()=>{clearTimeout(introTimer);intro.classList.add('is-leaving');sessionStorage.setItem('5edma-marriage-intro-session','1');setTimeout(()=>intro.remove(),1100)};
  intro.querySelector('.mx-intro-skip').addEventListener('click',closeIntro);
  if(reduced||introSeen){intro.remove()} else {introTimer=setTimeout(closeIntro,5400)}

  // A real, navigable mini-presentation built into the experience.
  const slides=[
    ['حكاية تبدأ بنية صادقة','زواج بالحلال مساحة رقمية تجمع الباحثين عن شريك الحياة ضمن تجربة راقية، جادة ومحترمة.','💍','01'],
    ['خصوصيتك أولاً','ملفات منظمة، معلومات لا تظهر إلا وفق الصلاحيات، ومراجعة إدارية قبل نشر الطلبات.','✧','02'],
    ['تعارف قائم على التفاهم','مواصفات واضحة وتفضيلات تساعد على اكتشاف نقاط التقارب، مع احترام قرار كل طرف.','♡','03'],
    ['إشراف وثقة','إدارة تراجع الطلبات وتتابع البلاغات وطلبات التواصل، لتبقى التجربة أكثر أماناً ووضوحاً.','✦','04']
  ];
  const deck=document.createElement('section'); deck.className='mx-presentation'; deck.setAttribute('role','dialog'); deck.setAttribute('aria-modal','true'); deck.setAttribute('aria-label','اكتشف حكاية زواج بالحلال');
  deck.innerHTML='<div class="mx-deck"><button class="mx-deck-close" type="button" aria-label="إغلاق">×</button><div class="mx-deck-copy"><span class="mx-deck-kicker">5EDMA · زواج بالحلال</span><h2></h2><p></p><span class="mx-deck-count"></span><div class="mx-deck-controls"><button type="button" class="secondary prev">السابق</button><button type="button" class="next">التالي ←</button></div></div><div class="mx-deck-art"><div class="mx-deck-symbol"></div></div></div>';
  document.body.append(deck);
  let slideIndex=0;
  const renderSlide=()=>{const s=slides[slideIndex];deck.querySelector('h2').textContent=s[0];deck.querySelector('p').textContent=s[1];deck.querySelector('.mx-deck-symbol').textContent=s[2];deck.querySelector('.mx-deck-count').textContent='المشهد '+s[3]+' / 04';deck.querySelector('.prev').disabled=slideIndex===0;deck.querySelector('.next').textContent=slideIndex===slides.length-1?'إغلاق الحكاية':'التالي ←'};
  const openDeck=()=>{slideIndex=0;renderSlide();deck.classList.add('open');document.body.style.overflow='hidden'};
  const closeDeck=()=>{deck.classList.remove('open');document.body.style.overflow=''};
  deck.querySelector('.mx-deck-close').addEventListener('click',closeDeck);
  deck.querySelector('.prev').addEventListener('click',()=>{slideIndex=Math.max(0,slideIndex-1);renderSlide()});
  deck.querySelector('.next').addEventListener('click',()=>{if(slideIndex===slides.length-1)closeDeck();else{slideIndex++;renderSlide()}});
  deck.addEventListener('click',e=>{if(e.target===deck)closeDeck()});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeDeck();closeIntro()}});
  const heroContent=document.querySelector('.hero-content');
  if(heroContent){const b=document.createElement('button');b.type='button';b.className='mx-presentation-trigger';b.innerHTML='<span>✧</span> اكتشف حكاية الموقع';b.addEventListener('click',openDeck);heroContent.append(b)}
  // Scroll reveals for major sections.
  const revealTargets=document.querySelectorAll('.section,.category,.direct-marriage-contact,.vip-showcase-card,.trust-strip>div,.how .steps article');
  revealTargets.forEach(el=>el.classList.add('mx-reveal'));
  if('IntersectionObserver' in window){const io=new IntersectionObserver(entries=>entries.forEach(entry=>{if(entry.isIntersecting){entry.target.classList.add('mx-visible');io.unobserve(entry.target)}}),{threshold:.12});revealTargets.forEach(el=>io.observe(el))}else revealTargets.forEach(el=>el.classList.add('mx-visible'));
  // Touch feedback and short cinematic transition when opening an app section.
  document.addEventListener('click',e=>{
    const target=e.target.closest('button,.category,.login-btn,.primary-btn,a');
    if(!target)return;
    const rect=target.getBoundingClientRect();
    const ripple=document.createElement('i');ripple.className='mx-ripple';const size=Math.max(rect.width,rect.height)*.24;
    ripple.style.width=ripple.style.height=size+'px';ripple.style.left=(e.clientX-rect.left-size/2)+'px';ripple.style.top=(e.clientY-rect.top-size/2)+'px';
    if(getComputedStyle(target).position==='static')target.style.position='relative';target.style.overflow='hidden';target.append(ripple);setTimeout(()=>ripple.remove(),700);
    const navigates=target.matches('.category,.login-btn,.primary-btn')||target.matches('a[href^="#"]');
    if(navigates&&!target.classList.contains('mx-presentation-trigger')){transition.style.setProperty('--mx-x',((e.clientX/innerWidth)*100)+'%');transition.style.setProperty('--mx-y',((e.clientY/innerHeight)*100)+'%');transition.classList.remove('active');void transition.offsetWidth;transition.classList.add('active')}
  },{passive:true});
})();