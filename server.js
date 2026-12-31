// LookMan: خادم Node.js بدون أي مكتبات خارجية + قاعدة بيانات SQLite (node:sqlite)
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const {DatabaseSync}=require('node:sqlite');
const PUB=path.join(__dirname,'public'),PORT=process.env.PORT||3000;
const db=new DatabaseSync(path.join(process.env.DATA_DIR||__dirname,process.env.DB_FILE||'store.db'));
db.exec(`PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,name TEXT NOT NULL,email TEXT UNIQUE NOT NULL,pass TEXT NOT NULL,role TEXT DEFAULT 'customer');
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id));
CREATE TABLE IF NOT EXISTS products(id INTEGER PRIMARY KEY,name TEXT,category TEXT,price INTEGER,emoji TEXT,img TEXT,tags TEXT,base_rating REAL,base_count INTEGER);
CREATE TABLE IF NOT EXISTS ratings(user_id INTEGER,product_id INTEGER,stars INTEGER CHECK(stars BETWEEN 1 AND 5),PRIMARY KEY(user_id,product_id));
CREATE TABLE IF NOT EXISTS comments(id INTEGER PRIMARY KEY,user_id INTEGER,product_id INTEGER,text TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS favorites(user_id INTEGER,product_id INTEGER,PRIMARY KEY(user_id,product_id));
CREATE TABLE IF NOT EXISTS coupons(code TEXT PRIMARY KEY,percent INTEGER);
CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY,no TEXT UNIQUE,user_id INTEGER,name TEXT,phone TEXT,address TEXT,pay TEXT,subtotal INTEGER,discount INTEGER,shipping INTEGER,total INTEGER,created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS order_items(order_id INTEGER REFERENCES orders(id),product_id INTEGER,qty INTEGER,price INTEGER);`);
const all=(s,...a)=>db.prepare(s).all(...a),one=(s,...a)=>db.prepare(s).get(...a),run=(s,...a)=>db.prepare(s).run(...a);
const E=(code,msg)=>Object.assign(new Error(msg),{code});
const hash=(pw,salt=crypto.randomBytes(16).toString('hex'))=>salt+':'+crypto.scryptSync(pw,salt,32).toString('hex');
const verify=(pw,h)=>{const a=Buffer.from(hash(pw,h.split(':')[0])),b=Buffer.from(h);return a.length===b.length&&crypto.timingSafeEqual(a,b)};
if(!one('SELECT 1 x FROM products')){
 const ins=db.prepare('INSERT INTO products(id,name,category,price,emoji,tags,base_rating,base_count) VALUES(?,?,?,?,?,?,?,?)');
 [[1,'قميص أبيض كلاسيك','ملابس',450,'👔','رسمي',4.4,42],[2,'تيشيرت قطن','ملابس',250,'👕','كاجوال,صيفي',4.1,88],[3,'بنطلون جينز','ملابس',600,'👖','كاجوال',4.3,75],
 [4,'جاكيت جلد','ملابس',1500,'🧥','شتوي,كاجوال',4.7,30],[5,'بدلة رسمية','ملابس',2800,'🤵','رسمي',4.6,18],[6,'جاكيت شتوي','ملابس',550,'🧥','شتوي,كاجوال',4.2,60],
 [7,'حذاء رسمي جلد','أحذية',1200,'👞','رسمي',4.5,35],[8,'سنيكرز رياضي','أحذية',900,'👟','كاجوال',4.6,120],[9,'صندل جلد','أحذية',350,'🩴','صيفي,كاجوال',3.9,25],
 [10,'بوت شتوي','أحذية',1100,'🥾','شتوي',4.4,22],[11,'ساعة يد كلاسيك','إكسسوارات',1300,'⌚','رسمي',4.8,50],[12,'حزام جلد','إكسسوارات',300,'🔗','رسمي',4.0,40],
 [13,'نظارة شمس','إكسسوارات',500,'🕶️','صيفي,كاجوال',4.3,65],[14,'كاب قطن','إكسسوارات',180,'🧢','كاجوال,صيفي',3.8,30],[15,'محفظة جلد','إكسسوارات',400,'👛','رسمي',4.5,55]].forEach(r=>ins.run(...r));
 run("INSERT OR IGNORE INTO coupons VALUES('LOOK10',10)");run("INSERT OR IGNORE INTO coupons VALUES('LOOK20',20)");run("INSERT OR IGNORE INTO coupons VALUES('LOOK50',50)");
 run('INSERT INTO users(name,email,pass,role) VALUES(?,?,?,?)','المدير','admin@lookman.com',hash(process.env.ADMIN_PASSWORD||'admin123'),'admin');
}
run("UPDATE products SET name='جاكيت شتوي',emoji='🧥' WHERE id=6 AND name='هودي شتوي'"); // تحديث القواعد القديمة
const hits=new Map();const limited=ip=>{const n=Date.now(),a=(hits.get(ip)||[]).filter(t=>n-t<6e5);a.push(n);hits.set(ip,a);return a.length>20}; // حد لمحاولات الدخول (20 كل 10 دقائق)
const SEED_CO={1:[12,7,11],5:[7,12,11],2:[3,8,14],3:[8,2,12],4:[3,10,6],7:[12,1,15],8:[2,3,14],11:[15,1,12],13:[14,2,9]};
// ====== Item-Based Collaborative Filtering (Cosine Similarity) ======
// مستخدمون تجريبيون (role=demo) بتقييمات متنوعة عشان مصفوفة التقييمات تبقى مفيدة من أول تشغيل
const DEMO=[[[1,5],[5,5],[7,4],[11,5],[12,4],[15,5],[3,2]],[[1,4],[5,5],[7,5],[12,5],[15,4],[11,4],[14,2]],[[1,5],[7,4],[11,5],[15,5],[5,4],[8,2]],
[[2,5],[3,5],[8,5],[14,4],[13,4],[9,3]],[[2,4],[3,4],[8,5],[13,5],[14,5],[1,2]],[[3,5],[8,4],[2,5],[9,4],[13,4],[5,2]],
[[4,5],[6,5],[10,4],[3,4],[8,3],[7,3]],[[4,4],[6,5],[10,5],[2,3],[3,4]],[[1,4],[3,4],[8,5],[11,4],[4,4],[13,3]],[[9,5],[13,5],[14,4],[2,4],[8,4]]];
if(!one("SELECT 1 x FROM users WHERE role='demo'"))DEMO.forEach((rs,i)=>{
 const id=Number(run('INSERT INTO users(name,email,pass,role) VALUES(?,?,?,?)','عميل تجريبي '+(i+1),'demo'+(i+1)+'@lookman.local','!','demo').lastInsertRowid);
 rs.forEach(([p,st])=>run('INSERT OR IGNORE INTO ratings VALUES(?,?,?)',id,p,st))});
// مصفوفة التقييمات: R[منتج][مستخدم]=نجوم ، U[مستخدم][منتج]=نجوم
function matrix(){const R={},U={};all('SELECT user_id u,product_id p,stars s FROM ratings').forEach(r=>{(R[r.p]=R[r.p]||{})[r.u]=r.s;(U[r.u]=U[r.u]||{})[r.p]=r.s});return{R,U}}
// Cosine Similarity بين متجهي تقييمات منتجين (الغائب = 0)
const cos=(a,b)=>{let d=0,na=0,nb=0;for(const u in a){na+=a[u]*a[u];if(b[u])d+=a[u]*b[u]}for(const u in b)nb+=b[u]*b[u];return na&&nb?d/Math.sqrt(na*nb):0};
function simMatrix(R){const ids=Object.keys(R),S={};ids.forEach(i=>S[i]={});ids.forEach((i,x)=>ids.slice(x+1).forEach(j=>{S[i][j]=S[j][i]=cos(R[i],R[j])}));return S}
// ترتيب المنتجات للمستخدم: score = مجموع (التشابه × تقييم المستخدم) لأقرب k منتج مشابه لما قيّمه
// pred = متوسط موزون بالتشابه (تقييم متوقع) ، from = أقرب منتج قيّمه المستخدم (سبب الاقتراح)
function predict(ur,i,S,k=5){const nb=Object.entries(ur).filter(([j])=>j!=i&&S[i]&&S[i][j]>0).map(([j,r])=>({j,r,s:S[i][j]})).sort((a,b)=>b.s-a.s).slice(0,k);
 if(!nb.length)return null;const sc=nb.reduce((a,x)=>a+x.s*x.r,0),den=nb.reduce((a,x)=>a+x.s,0);return{score:sc,pred:sc/den,from:nb[0]}}
// تقييم الجودة (Leave-One-Out): نخفي تقييماً عالياً (4 أو 5) لكل مستخدم، ونرتب المنتجات اللي ما قيّمهاش،
// ونشوف هل المنتج المخفي ظهر في أول K اقتراحات (Hit Rate@K). والمقارنة بالأكثر تقييماً وبالاقتراح العشوائي.
function evalCF(K=5){const{R,U}=matrix();let n=0,hit=0,pop=0,rnd=0,cnt=0;const ids=all('SELECT id FROM products').map(r=>String(r.id));
 for(const u in U)for(const i in U[u])cnt++;
 for(const u in U)for(const i in U[u]){if(U[u][i]<4)continue;
  const R2={};for(const p in R)R2[p]={...R[p]};delete R2[i][u];const ur={...U[u]};delete ur[i];const S=simMatrix(R2);
  const cand=ids.filter(p=>!ur[p]),top=a=>cand.map(p=>({p,v:a(p)})).sort((x,y)=>y.v-x.v).slice(0,K).map(x=>x.p);
  n++;rnd+=Math.min(K,cand.length)/cand.length;
  if(top(p=>{const q=predict(ur,p,S);return q?q.score:0}).includes(i))hit++;
  if(top(p=>Object.values(R2[p]||{}).reduce((a,b)=>a+b,0)).includes(i))pop++}
 const users=Object.keys(U).length,items=Object.keys(R).length,f=x=>n?+(x/n).toFixed(2):null;
 return{K,n,ratings:cnt,users,items,sparsity:users&&items?1-cnt/(users*items):0,cf:f(hit),popularity:f(pop),random:f(rnd)}}
function coMap(){const m={};for(const k in SEED_CO)m[k]=[...SEED_CO[k]];const by={};
 all('SELECT order_id o,product_id p FROM order_items').forEach(r=>(by[r.o]=by[r.o]||[]).push(r.p));
 Object.values(by).forEach(ids=>ids.forEach(a=>ids.forEach(b=>{if(a!==b){m[a]=m[a]||[];if(!m[a].includes(b))m[a].push(b)}})));return m}
const products=()=>all('SELECT p.*,(SELECT COUNT(*) FROM ratings r WHERE r.product_id=p.id) n,(SELECT COALESCE(SUM(stars),0) FROM ratings r WHERE r.product_id=p.id) s FROM products p')
 .map(p=>({id:p.id,n:p.name,c:p.category,p:p.price,e:p.emoji,img:p.img,t:p.tags.split(','),avg:(p.base_rating*p.base_count+p.s)/(p.base_count+p.n),cnt:p.base_count+p.n}));
const auth=req=>{const t=(req.headers.authorization||'').slice(7);return t?one('SELECT u.id,u.name,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=?',t):null};
const session=id=>{const t=crypto.randomBytes(24).toString('hex');run('INSERT INTO sessions VALUES(?,?)',t,Number(id));return t};
const favs=id=>all('SELECT product_id p FROM favorites WHERE user_id=?',id).map(r=>r.p);
async function api(req,u,b){const m=req.method,p=u.pathname,U=auth(req);let x;
 const need=()=>{if(!U)throw E(401,'سجّلي الدخول أولاً');return U};
 const prod=id=>{const r=one('SELECT * FROM products WHERE id=?',id);if(!r)throw E(404,'المنتج غير موجود');return r};
 if(m==='GET'&&p==='/api/products')return{products:products(),co:coMap()};
 const ip=String(req.headers['x-forwarded-for']||req.socket.remoteAddress||'').split(',')[0].trim();
 if(m==='POST'&&(p==='/api/register'||p==='/api/login')&&limited(ip))throw E(429,'محاولات كتيرة، حاولي بعد شوية');
 if(m==='POST'&&p==='/api/register'){const name=String(b.name||'').trim(),email=String(b.email||'').trim().toLowerCase(),pw=String(b.password||'');
  if(name.length<2)throw E(400,'الاسم قصير');if(!/^\S+@\S+\.\S+$/.test(email))throw E(400,'البريد الإلكتروني غير صحيح');if(pw.length<6)throw E(400,'كلمة المرور 6 أحرف على الأقل');
  if(one('SELECT 1 x FROM users WHERE email=?',email))throw E(409,'هذا البريد مسجل بالفعل');
  return{token:session(run('INSERT INTO users(name,email,pass) VALUES(?,?,?)',name,email,hash(pw)).lastInsertRowid)}}
 if(m==='POST'&&p==='/api/login'){const r=one('SELECT * FROM users WHERE email=?',String(b.email||'').trim().toLowerCase());
  if(!r||!verify(String(b.password||''),r.pass))throw E(401,'البريد أو كلمة المرور غير صحيحة');return{token:session(r.id)}}
 if(m==='GET'&&p==='/api/me'){need();const rate={};all('SELECT product_id p,stars s FROM ratings WHERE user_id=?',U.id).forEach(r=>rate[r.p]=r.s);
  return{user:U,rate,fav:favs(U.id),bought:[...new Set(all('SELECT oi.product_id p FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE o.user_id=?',U.id).map(r=>r.p))]}}
 if(m==='GET'&&(x=p.match(/^\/api\/comments\/(\d+)$/)))return all('SELECT u.name n,c.text t,COALESCE(r.stars,0) s FROM comments c JOIN users u ON u.id=c.user_id LEFT JOIN ratings r ON r.user_id=c.user_id AND r.product_id=c.product_id WHERE c.product_id=? ORDER BY c.id DESC',+x[1]);
 if(m==='POST'&&p==='/api/rate'){need();const s=Number(b.stars);if(!Number.isInteger(s)||s<1||s>5)throw E(400,'التقييم من 1 إلى 5');prod(b.product_id);
  run('INSERT OR REPLACE INTO ratings VALUES(?,?,?)',U.id,b.product_id,s);return{ok:1}}
 if(m==='POST'&&p==='/api/comments'){need();const t=String(b.text||'').trim().slice(0,300);prod(b.product_id);
  if(!one('SELECT 1 x FROM ratings WHERE user_id=? AND product_id=?',U.id,b.product_id))throw E(400,'قيّمي المنتج بالنجوم الأول');
  if(!t)throw E(400,'اكتبي تعليقك');run('INSERT INTO comments(user_id,product_id,text) VALUES(?,?,?)',U.id,b.product_id,t);return{ok:1}}
 if(m==='POST'&&p==='/api/favorites'){need();prod(b.product_id);
  if(one('SELECT 1 x FROM favorites WHERE user_id=? AND product_id=?',U.id,b.product_id))run('DELETE FROM favorites WHERE user_id=? AND product_id=?',U.id,b.product_id);
  else run('INSERT INTO favorites VALUES(?,?)',U.id,b.product_id);return{fav:favs(U.id)}}
 if(m==='GET'&&(x=p.match(/^\/api\/cf\/similar\/(\d+)$/))){const{R}=matrix(),S=simMatrix(R);
  return{items:Object.entries(S[x[1]]||{}).filter(([,v])=>v>0).sort((a,b)=>b[1]-a[1]).slice(0,4).map(([id,v])=>({id:+id,sim:+v.toFixed(2)}))}}
 if(m==='GET'&&p==='/api/cf/recommend'){need();const{R,U:UM}=matrix(),S=simMatrix(R),ur=UM[U.id]||{};
  const items=Object.keys(ur).length?all('SELECT id FROM products').map(r=>r.id).filter(i=>!ur[i]).map(i=>{const q=predict(ur,i,S);return q&&{id:i,score:+q.score.toFixed(2),pred:+q.pred.toFixed(2),from:{id:+q.from.j,sim:+q.from.s.toFixed(2),r:q.from.r}}}).filter(Boolean).sort((a,b)=>b.score-a.score).slice(0,6):[];
  return{items}}
 if(m==='POST'&&p==='/api/admin/coupons'){if(need().role!=='admin')throw E(403,'غير مسموح');const code=String(b.code||'').trim().toUpperCase(),pc=Number(b.percent);
  if(!/^[A-Z0-9_-]{3,20}$/.test(code))throw E(400,'الكود حروف إنجليزي وأرقام فقط (من 3 إلى 20)');if(!Number.isInteger(pc)||pc<1||pc>90)throw E(400,'النسبة من 1 إلى 90');
  run('INSERT OR REPLACE INTO coupons VALUES(?,?)',code,pc);return{ok:1}}
 if(m==='POST'&&p==='/api/admin/coupons/delete'){if(need().role!=='admin')throw E(403,'غير مسموح');run('DELETE FROM coupons WHERE code=?',String(b.code||'').trim().toUpperCase());return{ok:1}}
 if(m==='GET'&&p==='/api/coupon'){const c=one('SELECT * FROM coupons WHERE code=?',String(u.searchParams.get('code')||'').trim().toUpperCase());if(!c)throw E(404,'الكود غير صحيح');return{percent:c.percent}}
 if(m==='POST'&&p==='/api/orders'){need();const name=String(b.name||'').trim(),addr=String(b.address||'').trim(),ph=String(b.phone||'').trim(),pay=String(b.pay||'');
  if(!Array.isArray(b.items)||!b.items.length)throw E(400,'السلة فاضية');if(!name||!addr)throw E(400,'من فضلك اكتبي الاسم والعنوان');
  if(!/^01\d{9}$/.test(ph))throw E(400,'رقم الموبايل لازم يكون 11 رقم ويبدأ بـ 01');
  if(!['كاش عند الاستلام','كارت بنكي','فودافون كاش'].includes(pay))throw E(400,'طريقة الدفع غير صحيحة');
  let sub=0;const rows=b.items.map(i=>{const pr=prod(i.id),q=Math.min(20,Math.max(1,i.q|0));sub+=pr.price*q;return{pr,q}}); // الأسعار تُقرأ من القاعدة وليس من المتصفح
  const c=b.coupon?one('SELECT * FROM coupons WHERE code=?',String(b.coupon).trim().toUpperCase()):null;if(b.coupon&&!c)throw E(400,'كود الخصم غير صحيح');
  const disc=c?Math.round(sub*c.percent/100):0,ship=sub-disc>=1000?0:50,total=sub-disc+ship,no='LM-'+crypto.randomInt(10000,99999);
  db.exec('BEGIN');try{const id=run('INSERT INTO orders(no,user_id,name,phone,address,pay,subtotal,discount,shipping,total) VALUES(?,?,?,?,?,?,?,?,?,?)',no,U.id,name,ph,addr,pay,sub,disc,ship,total).lastInsertRowid;
   rows.forEach(r=>run('INSERT INTO order_items VALUES(?,?,?,?)',Number(id),r.pr.id,r.q,r.pr.price));db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}
  return{no,total,discount:disc,shipping:ship}}
 if(m==='GET'&&p==='/api/admin/stats'){if(need().role!=='admin')throw E(403,'غير مسموح');const o=one('SELECT COUNT(*) n,COALESCE(SUM(total),0) t FROM orders');
  return{orders:o.n,revenue:o.t,avg:o.n?Math.round(o.t/o.n):0,users:one("SELECT COUNT(*) n FROM users WHERE role='customer'").n,
   top:all('SELECT p.emoji e,p.name name,SUM(oi.qty) q FROM order_items oi JOIN products p ON p.id=oi.product_id GROUP BY p.id ORDER BY q DESC LIMIT 3'),
   best:products().sort((a,c)=>c.avg-a.avg).slice(0,3).map(p=>({e:p.e,name:p.n,avg:p.avg})),
   favs:all('SELECT p.emoji e,p.name name,COUNT(*) c FROM favorites f JOIN products p ON p.id=f.product_id GROUP BY p.id ORDER BY c DESC LIMIT 3'),
   recent:all('SELECT no,name,total,pay FROM orders ORDER BY id DESC LIMIT 5'),cf:evalCF(),coupons:all('SELECT code,percent FROM coupons ORDER BY percent')}}
 throw E(404,'غير موجود')}
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml'};
const send=(res,c,d)=>{res.writeHead(c,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(d))};
http.createServer((req,res)=>{const u=new URL(req.url,'http://localhost');
 if(u.pathname.startsWith('/api/')){let raw='';req.on('data',c=>{raw+=c;if(raw.length>1e5)req.destroy()});
  req.on('end',async()=>{try{send(res,200,await api(req,u,raw?JSON.parse(raw):{}))}catch(e){const ok=Number.isInteger(e.code);if(!ok)console.error(e);send(res,ok?e.code:500,{error:ok?e.message:'خطأ في الخادم'})}});return}
 const f=path.join(PUB,u.pathname==='/'?'index.html':decodeURIComponent(u.pathname));
 if(!f.startsWith(PUB)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){res.writeHead(404);return res.end('Not found')}
 res.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream','X-Content-Type-Options':'nosniff','Cache-Control':'no-store'});fs.createReadStream(f).pipe(res)
}).listen(PORT,()=>{console.log('LookMan يعمل على http://localhost:'+PORT);if(process.env.NODE_ENV==='production'&&!process.env.ADMIN_PASSWORD)console.warn('تحذير: لم تضبطي ADMIN_PASSWORD، كلمة مرور الأدمن الافتراضية غير آمنة')});
