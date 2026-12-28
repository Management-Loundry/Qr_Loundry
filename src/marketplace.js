import { finance } from './finance.js';
import { dispatch } from './dispatch.js';
import { commerce } from './market-commerce.js';
// V07 marketplace. This module intentionally does not use the legacy laundry
// auth, users, sessions, shop products, orders or settings.
const PREFIX = '/api/market';
const roles = ['superadmin','seller','courier'];
const states = ['pending','active','suspended','rejected'];
const tables = ['market_accounts','market_stores','market_couriers','market_sessions','market_rate_limits','market_fee_policies','market_audit'];
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN = /^[a-f0-9]{64}$/;
const enc = new TextEncoder();
const hex = b => Array.from(new Uint8Array(b), n=>n.toString(16).padStart(2,'0')).join('');
const fromHex = s => Uint8Array.from(s.match(/../g), v=>parseInt(v,16));
const rand = n => crypto.getRandomValues(new Uint8Array(n));
const eq = (a,b) => {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0; for(let i=0;i<a.length;i++) d |= a.charCodeAt(i)^b.charCodeAt(i); return d===0;
};
const json = (data,status=200) => new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});
class HttpError extends Error { constructor(status,message) { super(message); this.status=status; } }
const fail = (code,msg) => { throw new HttpError(code,msg); };
const bad = msg => fail(400,msg);
const usesOwnerPassword = env => env.MARKET_USE_OWNER_PASSWORD === 'true';
const rootSecret = env => usesOwnerPassword(env) ? env.ADMIN_PASSWORD : env.MARKET_ADMIN_PASSWORD;
const configured = env => {
  const secret=rootSecret(env), reuse=usesOwnerPassword(env);
  return typeof env.MARKET_AUTH_KEY==='string' && /^[a-f0-9]{64}$/i.test(env.MARKET_AUTH_KEY) &&
    typeof secret==='string' && secret.length>=(reuse?8:16) && secret.length<=(reuse?200:128) &&
    (reuse || secret!==env.ADMIN_PASSWORD);
};
const enabled = env => env.MARKET_ENABLED === 'true';
const select = async (db,sql,...args) => db.prepare(sql).bind(...args).first();
const rows = async (db,sql,...args) => (await db.prepare(sql).bind(...args).all()).results;
const stmt = (db,sql,...args) => db.prepare(sql).bind(...args);
const changes = r => Number(r?.meta?.changes ?? r?.changes ?? 0);
const sha = async value => hex(await crypto.subtle.digest('SHA-256',enc.encode(value)));
const keyFor = env => crypto.subtle.importKey('raw',fromHex(env.MARKET_AUTH_KEY),{name:'HMAC',hash:'SHA-256'},false,['sign']);
const mac = async (key,domain,value) => hex(await crypto.subtle.sign('HMAC',key,enc.encode(domain+'\0'+value)));
async function hashPassword(key,password,salt=rand(16)) {
  // The keyed pre-hash protects against a D1-only compromise. Keep the pepper
  // private and stable. 100k respects the observed Cloudflare Web Crypto cap.
  const material = fromHex(await mac(key,'market-password-v1',password));
  const k = await crypto.subtle.importKey('raw',material,'PBKDF2',false,['deriveBits']);
  const result = await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',iterations:100000,salt},k,256);
  return 'v1$100000$'+hex(salt)+'$'+hex(result);
}
async function verifyPassword(key,password,stored) {
  const match = /^v1\$100000\$([a-f0-9]{32})\$[a-f0-9]{64}$/.exec(stored||'');
  return !!match && eq(await hashPassword(key,password,fromHex(match[1])),stored);
}
async function body(req) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')||'')) fail(415,'Gunakan JSON.');
  if (Number(req.headers.get('content-length')||0)>16384) fail(413,'Data terlalu besar.');
  if (!req.body) bad('Data wajib diisi.');
  const reader=req.body.getReader(); let n=0; const buffers=[];
  try { while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>16384){await reader.cancel();fail(413,'Data terlalu besar.');}buffers.push(value);} } finally {reader.releaseLock();}
  const data=new Uint8Array(n);let at=0;for(const b of buffers){data.set(b,at);at+=b.byteLength;}
  let value;try{value=JSON.parse(new TextDecoder().decode(data));}catch{bad('JSON tidak valid.');}
  if(!value||typeof value!=='object'||Array.isArray(value))bad('Data tidak valid.');
  return value;
}
function only(b,fields) { if(Object.keys(b).some(k=>!fields.includes(k)))bad('Ada kolom yang tidak diizinkan.'); }
const str = (val,label,max,min=1) => {
  if(typeof val!=='string')bad(label+' tidak valid.');
  const s=val.trim(); if(s.length<min||s.length>max||/[\u0000-\u001f\u007f]/.test(s))bad(label+' tidak valid.');return s;
};
function username(v) { const u=str(v,'Username',32,3).toLowerCase();if(!/^[a-z0-9][a-z0-9_.-]{2,31}$/.test(u))bad('Username hanya huruf, angka, titik, garis bawah atau strip.');return u; }
function password(v,min=12) { if(typeof v!=='string'||v.length<min||v.length>128)bad('Password harus '+min+'–128 karakter.');return v; }
const phone = v => {const s=str(v,'Nomor telepon',24,6);if(!/^[+0-9 ()-]+$/.test(s)||s.replace(/\D/g,'').length<6)bad('Nomor telepon tidak valid.');return s;};
function profile(b,role) {
  const p={name:str(b.name,role==='seller'?'Nama toko':'Nama kurir',100),phone:phone(b.phone),region:str(b.region,'Wilayah',120)};
  if(role==='seller'){p.address=str(b.address,'Alamat toko',250);p.description=str(b.description??'','Deskripsi',400,0);}
  return p;
}
function integer(v,label,min,max) {if(!Number.isSafeInteger(v)||v<min||v>max)bad(label+' tidak valid.');return v;}
const rootTag = (key,env) => mac(key,'market-root-session-v1',rootSecret(env));
const sessionDigest = (key,raw) => mac(key,'market-session-v1',raw);
function audit(db,actor,action,targetType,id,detail,time=Date.now()) {
  return stmt(db,'INSERT INTO market_audit(id,action,target_type,target_id,actor_role,actor_id,detail,created_at) VALUES(?,?,?,?,?,?,?,?)',
    crypto.randomUUID(),action,targetType,id,actor.role,actor.id,JSON.stringify(detail),time);
}
async function limit(db,key,req,kind,max) {
  const ip=req.headers.get('cf-connecting-ip')||'unknown';
  const id=kind+':'+await mac(key,'market-rate-ip-v1',ip);
  const now=Date.now(), end=now+600000;
  const r=await stmt(db,'INSERT INTO market_rate_limits(k,n,expires_at) VALUES(?,1,?) ON CONFLICT(k) DO UPDATE SET n=CASE WHEN expires_at<=? THEN 1 ELSE n+1 END, expires_at=CASE WHEN expires_at<=? THEN ? ELSE expires_at END RETURNING n',id,end,now,now,end).first();
  if(!r||r.n>max)fail(429,'Terlalu banyak permintaan. Coba lagi nanti.');
  // Bound cleanup; partitioned from legacy rate limits.
  await stmt(db,'DELETE FROM market_rate_limits WHERE k IN (SELECT k FROM market_rate_limits WHERE expires_at<? LIMIT 100)',now).run();
}
const safeAccount = a => ({id:a.id,username:a.username,role:a.role,status:a.status,revision:a.revision,created_at:a.created_at,updated_at:a.updated_at});
const rootAccount = {id:'superadmin',username:'superadmin',role:'superadmin',status:'active'};
async function auth(req,db,key,env) {
  const raw=/^Bearer ([a-f0-9]{64})$/.exec(req.headers.get('authorization')||'')?.[1];
  if(!raw)fail(401,'Silakan login.');
  const digest=await sessionDigest(key,raw);
  const s=await select(db,'SELECT token_hash,role,account_id,account_revision,root_tag,expires_at FROM market_sessions WHERE token_hash=? AND expires_at>?',digest,Date.now());
  if(!s)fail(401,'Sesi telah berakhir. Silakan login.');
  if(s.role==='superadmin') {
    if(!eq(s.root_tag,await rootTag(key,env)))fail(401,'Sesi telah berakhir. Silakan login.');
    return {...rootAccount,session:digest};
  }
  const a=await select(db,'SELECT id,username,role,status,revision,created_at,updated_at FROM market_accounts WHERE id=?',s.account_id);
  if(!a||a.role!==s.role||a.revision!==s.account_revision||!['pending','active'].includes(a.status))fail(401,'Status akun berubah. Silakan login kembali.');
  return {...safeAccount(a),session:digest};
}
const requireRole = (a,role) => { if(a.role!==role)fail(403,'Akses tidak diizinkan.'); };
const publicAccount = a => {const {session,...safe}=a;return safe;};
const storeColumns='s.id,s.owner_account_id,s.name,s.phone,s.region,s.address,s.description,s.created_at,s.updated_at';
const courierColumns='c.account_id,c.name,c.phone,c.region,c.available,c.created_at,c.updated_at';
const storeOwn = (db,a,id) => id ?
  select(db,'SELECT '+storeColumns+' FROM market_stores s WHERE s.owner_account_id=? AND s.id=?',a.id,id) :
  select(db,'SELECT '+storeColumns+' FROM market_stores s WHERE s.owner_account_id=?',a.id);
const courierOwn = (db,a) => select(db,'SELECT '+courierColumns+' FROM market_couriers c WHERE c.account_id=?',a.id);
const feeColumns='scope,store_id,mode,commission_bps,shipping_fee,courier_fee,revision,active,updated_at';
async function effectiveFee(db,storeId) {
  return (storeId&&await select(db,'SELECT '+feeColumns+' FROM market_fee_policies WHERE scope=? AND active=1',storeId)) ||
    await select(db,'SELECT '+feeColumns+" FROM market_fee_policies WHERE scope='global' AND active=1") || null;
}
export function feeQuote(policy,subtotal,pickup=false) {
  const commission=Math.round(subtotal*policy.commission_bps/10000);
  const shipping=pickup?0:policy.shipping_fee, courier=pickup?0:policy.courier_fee;
  return {subtotal,commission,shipping_fee:shipping,courier_fee:courier,total:subtotal+shipping,seller_net:subtotal-commission,platform_net:commission+shipping-courier};
}
async function ready(env) {
  if(!env.DB)return false;
  const t=await rows(env.DB,"SELECT name FROM sqlite_master WHERE type='table'");
  return tables.every(name=>t.some(r=>r.name===name));
}
async function register(req,db,key,role) {
  if(!['seller','courier'].includes(role))fail(404,'Halaman tidak ditemukan.');
  await limit(db,key,req,'register',5);
  const b=await body(req);
  only(b,['username','password','name','phone','region',...(role==='seller'?['address','description']:[])]);
  const u=username(b.username); if(['superadmin','owner','admin','cashier','kasir'].includes(u))bad('Username tidak tersedia.');
  const pass=password(b.password), p=profile(b,role);
  if(await select(db,'SELECT id FROM market_accounts WHERE username=?',u))fail(409,'Username sudah digunakan.');
  const id=crypto.randomUUID(), now=Date.now();
  const account=stmt(db,'INSERT INTO market_accounts(id,username,password_hash,role,status,revision,created_at,updated_at) VALUES(?,?,?,?,\'pending\',1,?,?)',id,u,await hashPassword(key,pass),role,now,now);
  const detail=role==='seller'?
    stmt(db,'INSERT INTO market_stores(id,owner_account_id,name,phone,region,address,description,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)',crypto.randomUUID(),id,p.name,p.phone,p.region,p.address,p.description,now,now):
    stmt(db,'INSERT INTO market_couriers(account_id,name,phone,region,available,created_at,updated_at) VALUES(?,?,?,?,0,?,?)',id,p.name,p.phone,p.region,now,now);
  try{await db.batch([account,detail,audit(db,{id,role},'register','account',id,{role},now)]);}
  catch(e){if(await select(db,'SELECT id FROM market_accounts WHERE username=?',u))fail(409,'Username sudah digunakan.');throw e;}
  return json({ok:true,status:'pending'},201);
}
async function login(req,db,key,env) {
  await limit(db,key,req,'login',10);
  const b=await body(req);only(b,['username','password','role']);
  const role=b.role;if(!roles.includes(role))bad('Peran tidak valid.');
  const u=username(b.username);
  const pass=role==='superadmin'?b.password:password(b.password,1);
  if(typeof pass!=='string'||pass.length<1||pass.length>(role==='superadmin'?200:128))bad('Password tidak valid.');
  let a,tag=null;
  if(role==='superadmin') {
    if(u!=='superadmin'||!eq(await sha(pass),await sha(rootSecret(env))))fail(401,'Username atau password salah.');
    a=rootAccount;tag=await rootTag(key,env);
  } else {
    const row=await select(db,'SELECT * FROM market_accounts WHERE username=? AND role=?',u,role);
    if(!row||!await verifyPassword(key,pass,row.password_hash))fail(401,'Username atau password salah.');
    if(!['active','pending'].includes(row.status))fail(403,'Akun tidak aktif. Hubungi pengelola.');
    a=safeAccount(row);
  }
  const raw=hex(rand(32)), expires=Date.now()+(role==='superadmin'?8:24)*3600000;
  const now=Date.now();
  await db.batch([
    stmt(db,'DELETE FROM market_sessions WHERE token_hash IN (SELECT token_hash FROM market_sessions WHERE expires_at<? LIMIT 100)',now),
    stmt(db,'INSERT INTO market_sessions(token_hash,role,account_id,account_revision,root_tag,expires_at,created_at) VALUES(?,?,?,?,?,?,?)',await sessionDigest(key,raw),role,role==='superadmin'?null:a.id,role==='superadmin'?null:a.revision,tag,expires,now)
  ]);
  return json({token:raw,expires,user:a});
}
async function adminAccounts(db,url) {
  const role=url.searchParams.get('role')||'seller', status=url.searchParams.get('status')||'';
  if(!['seller','courier'].includes(role)||status&&!states.includes(status))bad('Filter tidak valid.');
  const offset=integer(Number(url.searchParams.get('offset')||0),'Halaman',0,100000);
  const size=integer(Number(url.searchParams.get('limit')||30),'Limit',1,100);
  const where=' WHERE a.role=?'+(status?' AND a.status=?':'');
  const p=status?[role,status]:[role];
  const detail=role==='seller'?'s.id AS store_id,s.name,s.phone,s.region,s.address,s.description':'c.name,c.phone,c.region,c.available';
  const join=role==='seller'?'JOIN market_stores s ON s.owner_account_id=a.id':'JOIN market_couriers c ON c.account_id=a.id';
  const items=await rows(db,'SELECT a.id,a.username,a.status,a.role,a.revision,a.created_at,a.updated_at,'+detail+' FROM market_accounts a '+join+where+' ORDER BY a.created_at DESC,a.id LIMIT ? OFFSET ?',...p,size,offset);
  const total=await select(db,'SELECT count(*) AS count FROM market_accounts a'+where,...p);
  return json({items,total:total.count,offset,limit:size});
}
async function changeStatus(req,db,a,id) {
  if(!ID.test(id))fail(404,'Akun tidak ditemukan.');
  const b=await body(req);only(b,['status','revision']);const revision=integer(b.revision,'Revisi',1,1000000000);
  if(!states.includes(b.status))bad('Status tidak valid.');
  const old=await select(db,'SELECT id,role,status,revision FROM market_accounts WHERE id=?',id);
  if(!old)fail(404,'Akun tidak ditemukan.');
  if(old.revision!==revision)fail(409,'Status sudah berubah. Muat ulang.');
  const transitions={pending:['active','rejected'],active:['suspended'],suspended:['active','rejected'],rejected:['pending']};
  if(!transitions[old.status].includes(b.status))bad('Perubahan status tidak diizinkan.');
  const now=Date.now(), next=revision+1;
  const event=crypto.randomUUID();
  // A unique mutation ID ties the conditional audit/reset to this atomic update.
  const r=await db.batch([
    stmt(db,'UPDATE market_accounts SET status=?,revision=revision+1,updated_at=?,mutation_id=? WHERE id=? AND revision=?',b.status,now,event,id,revision),
    stmt(db,'UPDATE market_couriers SET available=0,updated_at=? WHERE account_id=? AND EXISTS(SELECT 1 FROM market_accounts WHERE id=? AND mutation_id=?)',now,id,id,event),
    stmt(db,'INSERT INTO market_audit(id,action,target_type,target_id,actor_role,actor_id,detail,created_at) SELECT ?,\'account.status\',\'account\',id,?,?,?,? FROM market_accounts WHERE id=? AND mutation_id=?',event,a.role,a.id,JSON.stringify({from:old.status,to:b.status}),now,id,event)
  ]);
  if(changes(r[0])!==1)fail(409,'Status sudah berubah. Muat ulang.');
  return json({ok:true,status:b.status,revision:next});
}
async function saveFee(req,db,a,scope) {
  const b=await body(req);only(b,['mode','commission_bps','shipping_fee','courier_fee','revision']);
  if(!['commission','shipping','combined'].includes(b.mode))bad('Mode tarif tidak valid.');
  const bp=integer(b.commission_bps,'Komisi',0,10000), sh=integer(b.shipping_fee,'Ongkir',0,1000000000), co=integer(b.courier_fee,'Jasa kurir',0,sh);
  if(b.mode==='shipping'&&bp!==0)bad('Mode ongkir saja tidak mengenakan komisi.');
  if(b.mode==='commission'&&co!==sh)bad('Mode komisi saja tidak mengambil margin ongkir.');
  const store=scope==='global'?null:scope;
  if(store&&(!ID.test(store)||!await select(db,'SELECT id FROM market_stores WHERE id=?',store)))fail(404,'Toko tidak ditemukan.');
  const previous=await select(db,'SELECT '+feeColumns+' FROM market_fee_policies WHERE scope=?',scope);
  const expected=integer(b.revision,'Revisi',0,1000000000);
  if((previous?.revision||0)!==expected)fail(409,'Tarif sudah berubah. Muat ulang.');
  const next=expected+1,now=Date.now(),event=crypto.randomUUID();
  const first=previous?
    stmt(db,'UPDATE market_fee_policies SET mode=?,commission_bps=?,shipping_fee=?,courier_fee=?,active=1,revision=revision+1,updated_at=?,mutation_id=? WHERE scope=? AND revision=?',b.mode,bp,sh,co,now,event,scope,expected):
    stmt(db,'INSERT OR IGNORE INTO market_fee_policies(scope,store_id,mode,commission_bps,shipping_fee,courier_fee,revision,updated_at,mutation_id) VALUES(?,?,?,?,?,?,1,?,?)',scope,store,b.mode,bp,sh,co,now,event);
  const r=await db.batch([first,stmt(db,'INSERT INTO market_audit(id,action,target_type,target_id,actor_role,actor_id,detail,created_at) SELECT ?,\'fee.save\',\'fee\',scope,?,?,?,? FROM market_fee_policies WHERE scope=? AND mutation_id=?',event,a.role,a.id,JSON.stringify({mode:b.mode,commission_bps:bp,shipping_fee:sh,courier_fee:co,revision:next}),now,scope,event)]);
  if(changes(r[0])!==1)fail(409,'Tarif sudah berubah. Muat ulang.');
  return json({ok:true,policy:await select(db,'SELECT '+feeColumns+' FROM market_fee_policies WHERE scope=?',scope)});
}
async function seller(req,db,a,path,method) {
  requireRole(a,'seller');
  if(path==='/seller/store'&&method==='GET') {
    const store=await storeOwn(db,a);if(!store)fail(404,'Toko tidak ditemukan.');
    return json({store,status:a.status,fee:a.status==='active'?await effectiveFee(db,store.id):null});
  }
  const m=/^\/seller\/stores\/([^/]+)$/.exec(path);
  if(m&&['GET','PATCH'].includes(method)) {
    const store=await storeOwn(db,a,m[1]);if(!store)fail(404,'Toko tidak ditemukan.');
    if(method==='GET')return json({store,status:a.status,fee:a.status==='active'?await effectiveFee(db,store.id):null});
    const b=await body(req);only(b,['name','phone','region','address','description']);const p=profile(b,'seller'),now=Date.now();
    const event=crypto.randomUUID();
    const r=await db.batch([stmt(db,"UPDATE market_stores SET name=?,phone=?,region=?,address=?,description=?,updated_at=?,mutation_id=? WHERE id=? AND owner_account_id=? AND EXISTS (SELECT 1 FROM market_accounts WHERE id=? AND revision=? AND status IN ('pending','active'))",p.name,p.phone,p.region,p.address,p.description,now,event,store.id,a.id,a.id,a.revision),
      stmt(db,"INSERT INTO market_audit(id,action,target_type,target_id,actor_role,actor_id,detail,created_at) SELECT ?,'store.update','store',id,?,?,?,? FROM market_stores WHERE id=? AND mutation_id=?",event,a.role,a.id,JSON.stringify({fields:['name','phone','region','address','description']}),now,store.id,event)]);
    if(changes(r[0])!==1)fail(409,'Status akun berubah. Silakan login kembali.');
    return json({ok:true,store:await storeOwn(db,a,store.id)});
  }
  fail(404,'Halaman tidak ditemukan.');
}
async function courier(req,db,a,path,method) {
  requireRole(a,'courier');
  if(path==='/courier/profile'&&method==='GET') {
    const profile=await courierOwn(db,a);if(!profile)fail(404,'Profil tidak ditemukan.');return json({profile,status:a.status});
  }
  if(path==='/courier/profile'&&method==='PATCH') {
    const b=await body(req);only(b,['name','phone','region']);const p=profile(b,'courier'),now=Date.now();
    const event=crypto.randomUUID();
    const r=await db.batch([stmt(db,"UPDATE market_couriers SET name=?,phone=?,region=?,updated_at=?,mutation_id=? WHERE account_id=? AND EXISTS (SELECT 1 FROM market_accounts WHERE id=? AND revision=? AND status IN ('pending','active'))",p.name,p.phone,p.region,now,event,a.id,a.id,a.revision),
      stmt(db,"INSERT INTO market_audit(id,action,target_type,target_id,actor_role,actor_id,detail,created_at) SELECT ?,'courier.update','account',account_id,?,?,?,? FROM market_couriers WHERE account_id=? AND mutation_id=?",event,a.role,a.id,JSON.stringify({fields:['name','phone','region']}),now,a.id,event)]);
    if(changes(r[0])!==1)fail(409,'Status akun berubah. Silakan login kembali.');
    return json({ok:true,profile:await courierOwn(db,a)});
  }
  if(path==='/courier/availability'&&method==='POST') {
    if(a.status!=='active')fail(403,'Akun harus disetujui dahulu.');
    const b=await body(req);only(b,['available']);if(typeof b.available!=='boolean')bad('Status ketersediaan tidak valid.');
    const now=Date.now();
    const result=await stmt(db,'UPDATE market_couriers SET available=?,updated_at=? WHERE account_id=? AND EXISTS (SELECT 1 FROM market_accounts WHERE id=? AND status=\'active\' AND revision=?)',Number(b.available),now,a.id,a.id,a.revision).run();
    if(changes(result)!==1)fail(409,'Status akun berubah. Silakan login kembali.');
    return json({ok:true,available:b.available});
  }
  fail(404,'Halaman tidak ditemukan.');
}
async function admin(req,db,a,path,method,url) {
  requireRole(a,'superadmin');
  if(path==='/admin/overview'&&method==='GET') {
    const counts=await rows(db,'SELECT role,status,count(*) AS count FROM market_accounts GROUP BY role,status');
    const available=await select(db,"SELECT count(*) AS count FROM market_couriers c JOIN market_accounts a ON a.id=c.account_id WHERE c.available=1 AND a.status='active'");
    return json({counts,available:available.count,global_fee:await effectiveFee(db,null)});
  }
  if(path==='/admin/accounts'&&method==='GET')return adminAccounts(db,url);
  const m=/^\/admin\/accounts\/([^/]+)\/status$/.exec(path);
  if(m&&method==='POST')return changeStatus(req,db,a,m[1]);
  const f=/^\/admin\/fees\/([^/]+)$/.exec(path);
  if(f&&method==='GET') {
    const scope=f[1];if(scope!=='global'&&(!ID.test(scope)||!await select(db,'SELECT id FROM market_stores WHERE id=?',scope)))fail(404,'Toko tidak ditemukan.');
    const stored=await select(db,'SELECT '+feeColumns+' FROM market_fee_policies WHERE scope=?',scope);
    return json({policy:stored?.active?stored:null,revision:stored?.revision||0,inherited:scope!=='global'?await effectiveFee(db,null):null});
  }
  if(f&&method==='PUT')return saveFee(req,db,a,f[1]);
  // Explicit inheritance, retaining the revision. Removing an override never deletes a transaction;
  // no orders are created in V07. Audit the deleted revision.
  if(f&&method==='DELETE'&&f[1]!=='global') {
    const b=await body(req);only(b,['revision']);const revision=integer(b.revision,'Revisi',1,1000000000);
    const old=await select(db,'SELECT '+feeColumns+' FROM market_fee_policies WHERE scope=?',f[1]);
    if(!old?.active)fail(404,'Tarif khusus tidak ditemukan.');if(old.revision!==revision)fail(409,'Tarif sudah berubah. Muat ulang.');
    const now=Date.now(),event=crypto.randomUUID();
    const r=await db.batch([
      stmt(db,'UPDATE market_fee_policies SET active=0,revision=revision+1,updated_at=?,mutation_id=? WHERE scope=? AND revision=?',now,event,f[1],revision),
      stmt(db,"INSERT INTO market_audit(id,action,target_type,target_id,actor_role,actor_id,detail,created_at) SELECT ?,'fee.inherit','fee',scope,?,?,?,? FROM market_fee_policies WHERE scope=? AND mutation_id=?",event,a.role,a.id,JSON.stringify({revision:revision+1}),now,f[1],event)]);
    if(changes(r[0])!==1)fail(409,'Tarif sudah berubah. Muat ulang.');return json({ok:true,revision:revision+1});
  }
  if(path==='/admin/quote'&&method==='POST') {
    const b=await body(req);only(b,['subtotal','pickup','store_id']);
    const subtotal=integer(b.subtotal,'Nilai barang',0,1000000000);if(typeof b.pickup!=='boolean')bad('Pilihan pengiriman tidak valid.');
    const store=b.store_id??null;if(store!==null&&(!ID.test(store)||!await select(db,'SELECT id FROM market_stores WHERE id=?',store)))fail(404,'Toko tidak ditemukan.');
    const fee=await effectiveFee(db,store);if(!fee)fail(409,'Tarif belum ditetapkan.');
    return json({simulation:true,scope:fee.scope,revision:fee.revision,quote:feeQuote(fee,subtotal,b.pickup)});
  }
  if(path==='/admin/audit'&&method==='GET')return json({items:await rows(db,'SELECT id,action,target_type,target_id,actor_role,actor_id,detail,created_at FROM market_audit ORDER BY created_at DESC,id DESC LIMIT 100')});
  fail(404,'Halaman tidak ditemukan.');
}
export async function marketplace(req,env) {
  const url=new URL(req.url), path=url.pathname.slice(PREFIX.length), method=req.method;
  try {
    if(path==='/health'&&method==='GET') {
      const schema=await ready(env).catch(()=>false);
      const ok=enabled(env)&&configured(env)&&schema;
      return json({ok,enabled:enabled(env),configured:configured(env),schema},ok?200:503);
    }
    if(!enabled(env)||!configured(env))fail(503,'Marketplace belum diaktifkan oleh pengelola.');
    if(!env.DB)fail(503,'Database marketplace belum siap.');
    const db=env.DB,key=await keyFor(env);
    if(path.startsWith('/v11/'))return await finance(req,env,{json,fail,body,only,str,integer,select,rows,stmt,auth,requireRole,key,limit,hex,eq});
    if(path.startsWith('/v09/'))return await dispatch(req,env,{auth,requireRole,key});
    if(path.startsWith('/v08/'))return await commerce(req,env,{json,fail,bad,body,only,str,username,password,phone,integer,rows,select,stmt,changes,sha,mac,key,hashPassword,verifyPassword,limit,auth,requireRole,storeOwn,effectiveFee,feeQuote,rand,hex,eq,ID});
    const reg=/^\/register\/(seller|courier)$/.exec(path);
    if(reg&&method==='POST')return await register(req,db,key,reg[1]);
    if(path==='/auth/login'&&method==='POST')return await login(req,db,key,env);
    const a=await auth(req,db,key,env);
    if(path==='/auth/me'&&method==='GET')return json({user:publicAccount(a)});
    if(path==='/auth/logout'&&method==='POST') {
      await stmt(db,'DELETE FROM market_sessions WHERE token_hash=?',a.session).run();return json({ok:true});
    }
    if(path.startsWith('/admin/'))return await admin(req,db,a,path,method,url);
    if(path.startsWith('/seller/'))return await seller(req,db,a,path,method);
    if(path.startsWith('/courier/'))return await courier(req,db,a,path,method);
    fail(404,'Halaman tidak ditemukan.');
  } catch(e) {
    if(e instanceof HttpError)return json({error:e.message},e.status);
    // No request payload, credentials, session tokens or contact details in logs.
    console.error('marketplace',method,path.replace(/[0-9a-f-]{36}/gi,':id'),e?.name||'Error');
    return json({error:'Terjadi kesalahan server marketplace.'},500);
  }
}
