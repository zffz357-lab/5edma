from pathlib import Path
import re

root = Path("/public")
(root / "delivery").mkdir(parents=True, exist_ok=True)
(root / "supabase/migrations").mkdir(parents=True, exist_ok=True)

# 1) صفحة خدمات التوصيل
page = r'''<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#102b46">
<title>خدمات التوصيل | 5EDMA</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:#f1f5f9;color:#15283b;font-family:Arial,sans-serif}
header{background:linear-gradient(135deg,#102b46,#176b62);color:white;padding:28px 16px 25px;text-align:center;border-radius:0 0 25px 25px}
header h1{margin:8px 0;font-size:26px}
header p{margin:8px 0;color:#dce8ef}
.wrap{max-width:850px;margin:auto;padding:16px}
.notice{background:#fff7df;color:#76520b;padding:12px;border-radius:12px;text-align:center;font-size:13px;margin:14px 0}
.tabs{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:18px 0}
.tabs button{border:0;border-radius:12px;padding:13px 5px;background:#dce5ed;color:#18334b;font-weight:bold;font-size:14px}
.tabs button.active{background:#176b62;color:white}
.actions{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:15px}
.actions a,.actions button{flex:1;text-align:center;text-decoration:none;border:0;border-radius:10px;padding:12px;background:#102b46;color:white;font-weight:bold}
.search{width:100%;padding:13px;border:1px solid #d5dee7;border-radius:12px;font-size:15px;margin-bottom:14px}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:13px}
.person{background:white;border:1px solid #e0e7ef;border-radius:17px;padding:16px;box-shadow:0 5px 18px #102b4610}
.person h3{margin:0 0 8px;font-size:19px}
.tag{display:inline-block;background:#e8f4f1;color:#176b62;border-radius:20px;padding:5px 10px;font-size:12px;margin-bottom:9px}
.info{font-size:14px;line-height:1.9;color:#536273}
.call{display:block;text-align:center;text-decoration:none;background:#176b62;color:white;padding:12px;border-radius:10px;margin-top:12px;font-weight:bold}
.rate{border-top:1px solid #edf0f3;margin-top:13px;padding-top:12px}
.stars{display:flex;gap:5px;margin:7px 0}
.stars button{border:0;background:#f1f5f9;border-radius:7px;padding:7px;color:#9a6b00;font-size:18px}
.vote-actions{display:flex;gap:8px}
.vote-actions button{flex:1;border:0;border-radius:8px;padding:9px;background:#edf2f7}
.vote-actions button.chosen{background:#d8f2e4;color:#12613c}
.small{font-size:12px;color:#748293}
.empty{text-align:center;background:white;padding:30px;border-radius:14px;color:#667}
.back{display:block;text-align:center;color:#176b62;margin:25px 0;text-decoration:none}
@media(max-width:430px){.tabs button{font-size:12px;padding:11px 3px}}
</style>
</head>
<body>
<header>
<div style="font-size:34px">🚚 🚕 🛵</div>
<h1>خدمات التوصيل</h1>
<p>اختر الخدمة المناسبة وتواصل مباشرة مع مقدمها</p>
</header>
<div class="wrap">
<div class="notice">الخدمة مجانية حالياً بمناسبة الافتتاح، وقد تصبح مأجورة مستقبلاً.</div>
<div class="tabs">
<button class="active" data-cat="delivery" onclick="chooseCategory('delivery',this)">📦 توصيل الطلبات</button>
<button data-cat="taxi" onclick="chooseCategory('taxi',this)">🚕 تاكسي</button>
<button data-cat="suzuki" onclick="chooseCategory('suzuki',this)">🛵 سوزوكي</button>
</div>
<div class="actions">
<a id="joinLink" href="#">تقديم طلب انضمام</a>
<a href="../">العودة للرئيسية</a>
</div>
<input class="search" id="search" placeholder="ابحث بالاسم أو المنطقة..." oninput="render()">
<div id="cards" class="cards">جاري تحميل البطاقات...</div>
<a class="back" href="../">← العودة إلى تطبيق شركة خدمة</a>
</div>
<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>
<script>
const SB_URL="https://mankbdsgolwabyjlhgbq.supabase.co";
const SB_KEY="sb_publishable_TyeZfdpFSx0dTmZcZVrGTQ_gaVhF92q";
const db=window.supabase.createClient(SB_URL,SB_KEY);
const WA="963932054064";
let category="delivery",people=[];
const visitorKey=(()=>{let k=localStorage.getItem("delivery_visitor_key");if(!k){k=(crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random());localStorage.setItem("delivery_visitor_key",k)}return k})();
function chooseCategory(cat,btn){
 category=cat;
 document.querySelectorAll(".tabs button").forEach(x=>x.classList.toggle("active",x===btn));
 document.getElementById("search").value="";
 updateJoin();render();
}
function updateJoin(){
 const names={delivery:"توصيل الطلبات",taxi:"التاكسي",suzuki:"السوزوكي"};
 const msg="مرحباً، أرغب بتقديم طلب انضمام إلى قسم "+names[category]+" في تطبيق شركة خدمة 5EDMA. أرجو التواصل معي لمعرفة التفاصيل.";
 document.getElementById("joinLink").href="https://wa.me/"+WA+"?text="+encodeURIComponent(msg);
}
function esc(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function detailsText(p){
 let d=p.details||{};
 if(typeof d==="string"){try{d=JSON.parse(d)}catch(e){d={}}}
 if(category==="delivery")return "المهنة: "+(p.job||"—")+"<br>الآلية: "+(d.vehicle||"—");
 if(category==="taxi")return "نوع السيارة: "+(d.car||"—")+"<br>التكييف: "+(d.ac||"—")+"<br>نوع العمل: "+(d.taxi_type||"—");
 return "حجم السوزوكي: "+(d.size||"—")+"<br>الحمولة: "+(d.load||"—");
}
async function summary(id){
 const {data}=await db.rpc("delivery_vote_summary",{p_person_id:id});
 return data||{average:0,count:0,likes:0,dislikes:0};
}
async function render(){
 const box=document.getElementById("cards"),q=document.getElementById("search").value.trim().toLowerCase();
 const list=people.filter(p=>p.category===category&&(!q||(p.name+" "+(p.area||"")+" "+(p.job||"")).toLowerCase().includes(q)));
 if(!list.length){box.innerHTML='<div class="empty">لا توجد بطاقات منشورة في هذا القسم حالياً.<br><br>يمكنك تقديم طلب انضمام من الزر أعلاه.</div>';return}
 box.innerHTML="";
 for(const p of list){
  const s=await summary(p.id);
  const el=document.createElement("article");el.className="person";
  el.innerHTML=`<span class="tag">${category==="delivery"?"توصيل طلبات":category==="taxi"?"تاكسي":"سوزوكي"}</span>
  <h3>${esc(p.name)}</h3>
  <div class="info">${detailsText(p)}<br>المنطقة: ${esc(p.area||"غير محددة")}<br>العمر: ${esc(p.age||"غير محدد")}<br>${p.description?"معلومات إضافية: "+esc(p.description):""}</div>
  <a class="call" href="tel:${encodeURIComponent(p.phone)}">اتصال مباشر 📞</a>
  <div class="rate"><b>تقييم المستخدمين</b><div class="small">⭐ ${Number(s.average||0).toFixed(1)} من 5 · ${s.count||0} تقييم · 👍 ${s.likes||0} · 👎 ${s.dislikes||0}</div>
  <div class="stars">${[1,2,3,4,5].map(n=>`<button onclick="vote('${p.id}',${n},null)">★ ${n}</button>`).join("")}</div>
  <div class="vote-actions"><button onclick="vote('${p.id}',null,'like')">👍 أعجبني</button><button onclick="vote('${p.id}',null,'dislike')">👎 لم تعجبني</button></div>
  </div>`;
  box.appendChild(el);
 }
}
async function vote(id,stars,reaction){
 const {error}=await db.rpc("delivery_cast_vote",{p_person_id:id,p_visitor_key:visitorKey,p_stars:stars,p_reaction:reaction});
 if(error){alert("تعذر تسجيل التقييم: "+error.message);return}
 alert("تم تسجيل تقييمك. شكراً لمشاركتك!");
 render();
}
async function load(){
 updateJoin();
 const {data,error}=await db.from("delivery_people").select("*").eq("active",true).order("created_at",{ascending:false});
 if(error){document.getElementById("cards").textContent="تعذر تحميل البطاقات حالياً. تأكد من تطبيق تحديث قاعدة البيانات.";return}
 people=data||[];render();
}
load();
</script>
</body>
</html>
'''
(root / "delivery/index.html").write_text(page, encoding="utf-8")

# 2) ترحيل قاعدة البيانات
migration = r'''create table if not exists public.delivery_people (
 id uuid primary key default gen_random_uuid(),
 category text not null check (category in ('delivery','taxi','suzuki')),
 name text not null,
 job text,
 area text,
 age integer,
 phone text not null,
 description text,
 details jsonb not null default '{}'::jsonb,
 active boolean not null default true,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);

create table if not exists public.delivery_votes (
 id bigint generated always as identity primary key,
 person_id uuid not null references public.delivery_people(id) on delete cascade,
 visitor_hash text not null,
 stars integer check (stars between 1 and 5),
 reaction text check (reaction in ('like','dislike')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(person_id, visitor_hash)
);

alter table public.delivery_people enable row level security;
alter table public.delivery_votes enable row level security;

drop policy if exists "delivery public active read" on public.delivery_people;
create policy "delivery public active read" on public.delivery_people
 for select to anon, authenticated using (active = true or public.is_5edma_admin());

drop policy if exists "delivery admin all" on public.delivery_people;
create policy "delivery admin all" on public.delivery_people
 for all to authenticated using (public.is_5edma_admin()) with check (public.is_5edma_admin());

drop policy if exists "delivery votes admin read" on public.delivery_votes;
create policy "delivery votes admin read" on public.delivery_votes
 for select to authenticated using (public.is_5edma_admin());

create or replace function public.delivery_cast_vote(
 p_person_id uuid, p_visitor_key text, p_stars integer default null, p_reaction text default null
) returns void language plpgsql security definer set search_path=public as $$
begin
 if p_visitor_key is null or length(p_visitor_key)<10 then
   raise exception 'معرّف الزائر غير صالح';
 end if;
 if p_stars is not null and (p_stars<1 or p_stars>5) then
   raise exception 'التقييم يجب أن يكون من 1 إلى 5';
 end if;
 if p_reaction is not null and p_reaction not in ('like','dislike') then
   raise exception 'نوع الإعجاب غير صالح';
 end if;
 if p_stars is null and p_reaction is null then
   raise exception 'اختر تقييماً أو إعجاباً';
 end if;
 if not exists(select 1 from public.delivery_people where id=p_person_id and active=true) then
   raise exception 'البطاقة غير متاحة';
 end if;
 insert into public.delivery_votes(person_id,visitor_hash,stars,reaction)
 values(p_person_id,md5(p_visitor_key),p_stars,p_reaction)
 on conflict(person_id,visitor_hash) do update set
 stars=coalesce(excluded.stars,delivery_votes.stars),
 reaction=coalesce(excluded.reaction,delivery_votes.reaction),
 updated_at=now();
end $$;

create or replace function public.delivery_vote_summary(p_person_id uuid)
returns jsonb language sql security definer set search_path=public as $$
 select jsonb_build_object(
  'average',coalesce(round(avg(stars)::numeric,1),0),
  'count',count(stars),
  'likes',count(*) filter(where reaction='like'),
  'dislikes',count(*) filter(where reaction='dislike')
 )
 from public.delivery_votes where person_id=p_person_id
$$;

grant execute on function public.delivery_cast_vote(uuid,text,integer,text) to anon,authenticated;
grant execute on function public.delivery_vote_summary(uuid) to anon,authenticated;
grant select on public.delivery_people to anon,authenticated;
grant select,insert,update,delete on public.delivery_people to authenticated;
grant select on public.delivery_votes to authenticated;
'''
(root / "supabase/migrations/20261207100000_delivery_services.sql").write_text(migration, encoding="utf-8")

# 3) ربط الصفحة الرئيسية
home_path = root / "index.html"
home = home_path.read_text(encoding="utf-8")
old_services = '<div id="services"></div>'
new_services = '''<a href="./delivery/" style="text-decoration:none;color:inherit;">
    <div class="card">
        <div class="icon" style="background:#dff5ee;">🚚</div>
        <div class="details">
            <h3>خدمات التوصيل</h3>
            <p>توصيل طلبات وتاكسي وسوزوكي مع التواصل المباشر</p>
        </div>
        <div class="arrow">‹</div>
    </div>
</a>'''
if old_services in home:
    home = home.replace(old_services, new_services, 1)
    home = re.sub(r'<script>\s*// إعدادات الشركة.*?</script>', '', home, count=1, flags=re.S)
elif './delivery/' not in home:
    raise SystemExit("لم أجد مكان خدمات التوصيل في index.html؛ أوقفت التعديل لحماية الصفحة.")
home_path.write_text(home, encoding="utf-8")

# 4) دمج إدارة البطاقات في لوحة إدارة خدمة الحالية
admin_path = root / "admin/index.html"
admin = admin_path.read_text(encoding="utf-8")

old_tile = re.compile(
 r'<div class="section">\s*<div class="icon">🚚</div>\s*<h3>التوصيل</h3>\s*<p>إدارة أنواع التوصيل والخدمات المتاحة\.</p>\s*<button>إدارة التوصيل</button>\s*</div>',
 re.S
)
new_tile = '''<div class="section">
 <div class="icon">🚚</div><h3>خدمات التوصيل</h3>
 <p>إضافة وتعديل بطاقات سائقي التوصيل والتاكسي والسوزوكي.</p>
 <button onclick="deliveryAdminToggle()">إدارة خدمات التوصيل</button>
</div>'''
if old_tile.search(admin):
    admin = old_tile.sub(new_tile, admin, count=1)
elif "deliveryAdminSection" not in admin:
    raise SystemExit("لم أجد بطاقة التوصيل القديمة في لوحة الإدارة؛ أوقفت التعديل لحمايتها.")

section = r'''
<section id="deliveryAdminSection" class="section" style="display:none;margin-top:18px">
 <h2>إدارة بطاقات خدمات التوصيل</h2>
 <p>أضف مقدم الخدمة بعد التواصل معه والموافقة على بياناته.</p>
 <div style="display:grid;gap:9px">
  <input id="d_id" type="hidden">
  <label>القسم</label>
  <select id="d_category" onchange="deliveryFields()">
   <option value="delivery">توصيل الطلبات</option><option value="taxi">تاكسي</option><option value="suzuki">سوزوكي</option>
  </select>
  <input id="d_name" placeholder="اسم مقدم الخدمة">
  <input id="d_job" placeholder="المهنة (اختياري)">
  <input id="d_area" placeholder="المنطقة التي يعمل بها">
  <input id="d_age" type="number" min="18" placeholder="العمر">
  <input id="d_phone" placeholder="رقم الاتصال">
  <input id="d_description" placeholder="معلومات إضافية (اختياري)">
  <div id="d_extra"></div>
  <label><input id="d_active" type="checkbox" checked> نشر البطاقة للزوار</label>
  <button onclick="deliverySave()">حفظ البطاقة</button>
  <button onclick="deliveryClear()" style="background:#64748b">تفريغ النموذج</button>
 </div>
 <h3 style="margin-top:22px">البطاقات الحالية</h3>
 <div id="deliveryAdminList">جاري التحميل...</div>
</section>
'''
if "id=\"deliveryAdminSection\"" not in admin:
    admin = admin.replace("</main>", section + "\n</main>", 1)

admin_js = r'''
<script>
function deliveryAdminToggle(){
 const s=document.getElementById('deliveryAdminSection');
 s.style.display=s.style.display==='none'?'block':'none';
 if(s.style.display==='block'){deliveryFields();deliveryLoad();}
}
function deliveryFields(){
 const c=document.getElementById('d_category').value,x=document.getElementById('d_extra');
 if(c==='delivery')x.innerHTML='<label>نوع الآلية</label><select id="d_vehicle"><option>دراجة نارية</option><option>دراجة كهربائية</option><option>سيارة</option></select>';
 else if(c==='taxi')x.innerHTML='<label>نوع السيارة</label><input id="d_car" placeholder="مثال: كيا ريو"><label>التكييف</label><select id="d_ac"><option>مكيف</option><option>غير مكيف</option></select><label>نوع التاكسي</label><select id="d_taxi_type"><option>عمومي</option><option>خصوصي</option></select>';
 else x.innerHTML='<label>حجم السوزوكي</label><select id="d_size"><option>صغيرة</option><option>كبيرة</option><option>ضخمة</option></select><label>الحمولة التي تتحملها</label><input id="d_load" placeholder="مثال: حتى 1 طن">';
}
function deliveryClear(){
 ['d_id','d_name','d_job','d_area','d_age','d_phone','d_description'].forEach(id=>document.getElementById(id).value='');
 document.getElementById('d_active').checked=true;
 deliveryFields();
}
async function deliveryLoad(){
 const box=document.getElementById('deliveryAdminList');box.textContent='جاري التحميل...';
 const {data,error}=await supabaseClient.from('delivery_people').select('*').order('created_at',{ascending:false});
 if(error){box.textContent='خطأ: '+error.message;return}
 if(!data.length){box.textContent='لا توجد بطاقات بعد.';return}
 box.innerHTML=data.map(p=>`<article style="background:#f8fafc;border:1px solid #ddd;padding:12px;border-radius:10px;margin:9px 0">
 <b>${marketEsc(p.name)}</b> · ${p.category==='delivery'?'توصيل':p.category==='taxi'?'تاكسي':'سوزوكي'}
 <p>${marketEsc(p.area||'')} · ${marketEsc(p.phone)} · ${p.active?'منشور':'مخفي'}</p>
 <button onclick="deliveryEdit('${p.id}')">تعديل</button>
 <button style="background:#475569" onclick="deliveryToggle('${p.id}',${!p.active})">${p.active?'إخفاء':'نشر'}</button>
 <button style="background:#b42318" onclick="deliveryDelete('${p.id}')">حذف</button>
 </article>`).join('');
}
async function deliveryEdit(id){
 const {data,error}=await supabaseClient.from('delivery_people').select('*').eq('id',id).single();
 if(error){alert(error.message);return}
 document.getElementById('d_id').value=data.id;
 document.getElementById('d_category').value=data.category;deliveryFields();
 document.getElementById('d_name').value=data.name||'';
 document.getElementById('d_job').value=data.job||'';
 document.getElementById('d_area').value=data.area||'';
 document.getElementById('d_age').value=data.age||'';
 document.getElementById('d_phone').value=data.phone||'';
 document.getElementById('d_description').value=data.description||'';
 document.getElementById('d_active').checked=!!data.active;
 const d=data.details||{};
 if(data.category==='delivery')document.getElementById('d_vehicle').value=d.vehicle||'دراجة نارية';
 if(data.category==='taxi'){document.getElementById('d_car').value=d.car||'';document.getElementById('d_ac').value=d.ac||'مكيف';document.getElementById('d_taxi_type').value=d.taxi_type||'عمومي'}
 if(data.category==='suzuki'){document.getElementById('d_size').value=d.size||'صغيرة';document.getElementById('d_load').value=d.load||''}
 document.getElementById('deliveryAdminSection').scrollIntoView({behavior:'smooth'});
}
async function deliverySave(){
 const c=document.getElementById('d_category').value;
 let details={};
 if(c==='delivery')details={vehicle:document.getElementById('d_vehicle').value};
 if(c==='taxi')details={car:document.getElementById('d_car').value,ac:document.getElementById('d_ac').value,taxi_type:document.getElementById('d_taxi_type').value};
 if(c==='suzuki')details={size:document.getElementById('d_size').value,load:document.getElementById('d_load').value};
 const row={category:c,name:document.getElementById('d_name').value.trim(),job:document.getElementById('d_job').value.trim(),area:document.getElementById('d_area').value.trim(),age:Number(document.getElementById('d_age').value)||null,phone:document.getElementById('d_phone').value.trim(),description:document.getElementById('d_description').value.trim(),details,active:document.getElementById('d_active').checked,updated_at:new Date().toISOString()};
 if(!row.name||!row.phone||!row.area){alert('يرجى إدخال الاسم ورقم الهاتف والمنطقة.');return}
 const id=document.getElementById('d_id').value;
 const result=id?await supabaseClient.from('delivery_people').update(row).eq('id',id):await supabaseClient.from('delivery_people').insert(row);
 if(result.error){alert('تعذر الحفظ: '+result.error.message);return}
 alert('تم حفظ البطاقة.');deliveryClear();deliveryLoad();
}
async function deliveryToggle(id,active){
 const {error}=await supabaseClient.from('delivery_people').update({active,updated_at:new Date().toISOString()}).eq('id',id);
 if(error)alert(error.message);else deliveryLoad();
}
async function deliveryDelete(id){
 if(!confirm('هل تريد حذف هذه البطاقة نهائياً؟'))return;
 const {error}=await supabaseClient.from('delivery_people').delete().eq('id',id);
 if(error)alert(error.message);else deliveryLoad();
}
</script>
'''
if "function deliveryAdminToggle()" not in admin:
    admin = admin.replace("</body>", admin_js + "\n</body>", 1)
admin_path.write_text(admin, encoding="utf-8")

print("تم إنشاء قسم خدمات التوصيل وربطه بالصفحة الرئيسية ولوحة الإدارة.")
print("تم إنشاء migration: supabase/migrations/20261207100000_delivery_services.sql")
print("ملاحظة: ملف SQL أُنشئ فقط، ولم يُطبّق على Supabase بعد.")
