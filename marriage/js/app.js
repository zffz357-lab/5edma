const SUPABASE_URL = 'https://mankbdsgolwabyjlhgbq.supabase.co';
const SUPABASE_KEY = 'sb_publishable_TyeZfdpFS0xTmZcZVrGTQ_gaVhF92q';

let marriageDB = null;
let marriageUser = null;
let marriageMember = null;
let authMode = 'register';

function phoneEmail(phone) {
  const digits = phone.replace(/\D/g, '');
  return 'u' + digits + '@members.5edma.app';
}

function authMessage(message, error = false) {
  let box = document.getElementById('marriageAuthMessage');
  if (!box) {
    box = document.createElement('div');
    box.id = 'marriageAuthMessage';
    box.className = 'notice';
    document.querySelector('#loginModal > form').appendChild(box);
  }
  box.textContent = message;
  box.style.display = 'block';
  box.style.borderColor = error ? '#d9534f' : '#2c9b70';
}

function setAuthMode(mode) {
  authMode = mode;
  const form = document.querySelector('#loginModal > form');
  const submit = form.querySelector('[type="submit"]');
  const radios = form.querySelectorAll('input[name="gender"]');
  const ageCheck = form.querySelector('input[type="checkbox"]');

  submit.textContent = mode === 'register' ? 'إنشاء الحساب' : 'تسجيل الدخول';

  radios.forEach(x => {
    x.required = mode === 'register';
    x.disabled = mode !== 'register';
  });
  ageCheck.required = mode === 'register';
  ageCheck.disabled = mode !== 'register';

  let toggle = document.getElementById('authModeToggle');
  if (!toggle) {
    toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.id = 'authModeToggle';
    toggle.className = 'ghost-btn';
    submit.after(toggle);
    toggle.addEventListener('click', () => {
      setAuthMode(authMode === 'register' ? 'login' : 'register');
    });
  }
  toggle.textContent = mode === 'register'
    ? 'لدي حساب سابق — تسجيل الدخول'
    : 'إنشاء حساب جديد';

  const notice = form.querySelector('.notice');
  if (notice) {
    notice.textContent = mode === 'register'
      ? 'اكتب رقم هاتفك الحقيقي وكلمة مرور خاصة بك. لن يصلك أي رمز تحقق. الحساب ينتظر موافقة الإدارة.'
      : 'ادخل رقم الهاتف وكلمة المرور اللذين سجلت بهما.';
  }

  const msg = document.getElementById('marriageAuthMessage');
  if (msg) msg.style.display = 'none';
}

async function submitAuth(event) {
  event.preventDefault();

  if (!marriageDB) {
    authMessage('تعذر الاتصال بخدمة الحسابات. حدّث الصفحة وحاول مجدداً.', true);
    return;
  }

  const phone = document.getElementById('phone').value.trim();
  const password = document.getElementById('password').value;
  const email = phoneEmail(phone);

  if (phone.replace(/\D/g, '').length < 8) {
    authMessage('يرجى إدخال رقم هاتف صحيح.', true);
    return;
  }
  if (password.length < 8) {
    authMessage('كلمة المرور يجب ألا تقل عن 8 أحرف أو أرقام.', true);
    return;
  }

  const submit = document.querySelector('#loginModal [type="submit"]');
  submit.disabled = true;

  try {
    if (authMode === 'register') {
      const gender = document.querySelector('input[name="gender"]:checked')?.value;
      const adult = document.querySelector('#loginModal input[type="checkbox"]').checked;

      if (!gender || !adult) {
        authMessage('حدد الجنس وأكد أن عمرك 18 عاماً أو أكثر.', true);
        return;
      }

      const { data, error } = await marriageDB.auth.signUp({
        email,
        password
      });
      if (error) throw error;

      if (!data.session) {
        authMessage('الحساب أُنشئ، لكن تأكيد البريد ما زال مطلوباً. عطّل Confirm email في إعدادات Supabase.', true);
        return;
      }

      const { error: memberError } = await marriageDB
        .from('marriage_members')
        .insert({
          user_id: data.user.id,
          phone,
          gender,
          status: 'pending'
        });

      if (memberError) throw memberError;

      marriageUser = data.user;
      marriageMember = { phone, gender, status: 'pending' };
      authMessage('تم إنشاء حسابك بنجاح. طلبك الآن بانتظار موافقة الإدارة.');
      return;
    }

    const { data, error } = await marriageDB.auth.signInWithPassword({
      email,
      password
    });
    if (error) throw error;

    marriageUser = data.user;

    const { data: member, error: memberError } = await marriageDB
      .from('marriage_members')
      .select('*')
      .eq('user_id', data.user.id)
      .maybeSingle();

    if (memberError) throw memberError;
    if (!member) {
      await marriageDB.auth.signOut();
      throw new Error('لم يتم العثور على ملف عضويتك. تواصل مع الإدارة.');
    }

    marriageMember = member;

    if (member.status === 'pending') {
      authMessage('طلبك قيد انتظار موافقة الإدارة. سيتم تفعيل حسابك بعد مراجعة طلبك.');
    } else if (member.status === 'rejected') {
      authMessage('لم تتم الموافقة على طلب العضوية. يرجى التواصل مع الإدارة.');
    } else if (member.status === 'suspended') {
      authMessage('تم إيقاف حسابك مؤقتاً. يرجى التواصل مع الإدارة.');
    } else {
      authMessage('أهلاً بك! تم تسجيل دخولك بنجاح.');
      setTimeout(() => closeModal('loginModal'), 1200);
      updateLoginButton();
    }
  } catch (error) {
    authMessage(error.message || 'حدث خطأ أثناء تنفيذ العملية.', true);
  } finally {
    submit.disabled = false;
  }
}

function updateLoginButton() {
  const btn = document.querySelector('.login-btn');
  if (btn && marriageMember?.status === 'approved') {
    btn.textContent = 'حسابي';
  }
}

function openModal(id) {
  if (id === 'requestModal' &&
      (!marriageMember || marriageMember.status !== 'approved')) {
    document.getElementById('loginModal').classList.add('show');
    authMessage('لن تتمكن من إضافة طلب إلا بعد تسجيل الدخول وموافقة الإدارة.');
    return;
  }
  document.getElementById(id)?.classList.add('show');
}

function closeModal(id) {
  document.getElementById(id)?.classList.remove('show');
}

async function submitDemo(event, type) {
  event.preventDefault();

  if (type === 'login') {
    await submitAuth(event);
    return;
  }

  if (!marriageMember || marriageMember.status !== 'approved') {
    authMessage('يجب تسجيل الدخول والحصول على موافقة الإدارة أولاً.');
    openModal('loginModal');
    return;
  }

  alert('تم استلام النموذج في الواجهة. ربط إرسال الطلبات ولوحة نشرها سيكون في الخطوة التالية.');
}

function selectCategory(category) {
  if (!marriageMember || marriageMember.status !== 'approved') {
    openModal('loginModal');
    authMessage('سجّل حسابك أولاً وانتظر موافقة الإدارة لتصفح الطلبات.');
    return;
  }

  if (category === 'free') {
    document.getElementById('sectionTitle').textContent = 'طلبات الزواج العادية';
    document.getElementById('listSection').scrollIntoView({ behavior: 'smooth' });
  } else {
    document.getElementById('vipText').textContent =
      category === 'women'
        ? 'عروض النساء VIP مخصصة للرجال أصحاب الاشتراكات الفعالة.'
        : 'عروض الرجال VIP مخصصة للنساء صاحبات الاشتراكات الفعالة.';
    openModal('vipModal');
  }
}

function applyFilters() {
  const city = document.getElementById('cityFilter').value;
  const age = document.getElementById('ageFilter').value;
  const job = document.getElementById('jobFilter').value.trim().toLowerCase();
  let visible = 0;

  document.querySelectorAll('#offerCards .offer-card').forEach(card => {
    const a = Number(card.dataset.age);
    const range = age ? age.split('-').map(Number) : [0, 999];
    const ok = (!city || card.dataset.city === city) &&
      a >= range[0] && a <= range[1] &&
      (!job || card.dataset.job.toLowerCase().includes(job));
    card.hidden = !ok;
    if (ok) visible++;
  });

  document.getElementById('resultCount').textContent = visible + ' نتائج';
  document.getElementById('emptyMessage').hidden = visible > 0;
}

document.addEventListener('DOMContentLoaded', async () => {
  if (!window.supabase) {
    authMessage('مكتبة الاتصال غير محمّلة. تحقق من اتصال الإنترنت.');
    return;
  }

  marriageDB = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

  const form = document.querySelector('#loginModal > form');
  form.addEventListener('submit', submitAuth);
  setAuthMode('register');

  const { data } = await marriageDB.auth.getSession();
  if (data.session) {
    marriageUser = data.session.user;
    const { data: member } = await marriageDB
      .from('marriage_members')
      .select('*')
      .eq('user_id', marriageUser.id)
      .maybeSingle();
    marriageMember = member;
    updateLoginButton();
  }

  document.querySelectorAll('.modal-backdrop').forEach(modal => {
    modal.addEventListener('click', event => {
      if (event.target === modal) modal.classList.remove('show');
    });
  });
});
