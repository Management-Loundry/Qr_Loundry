import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readdirSync,readFileSync } from 'node:fs';
import worker from '../src/worker.js';
class D1 {
  constructor(){this.sqlite=new DatabaseSync(':memory:');this.sqlite.exec('PRAGMA foreign_keys=ON');}
  prepare(sql){const s=this.sqlite.prepare(sql);let args=[];const st={bind(...a){args=a;return st;},async first(){return s.get(...args)??null;},async all(){return {results:s.all(...args)};},async run(){const r=s.run(...args);return {meta:{changes:Number(r.changes)}};}};return st;}
  async batch(st){this.sqlite.exec('BEGIN');try{const r=[];for(const s of st)r.push(await s.run());this.sqlite.exec('COMMIT');return r;}catch(e){this.sqlite.exec('ROLLBACK');throw e;}}
}
const migrationFiles=readdirSync(new URL('../migrations/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort();
const apply=(db,files)=>{for(const file of files)db.sqlite.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));};
const envFor=db=>({DB:db,ADMIN_PASSWORD:'OnlyLaundry!Test2026',MARKET_ADMIN_PASSWORD:'MarketplaceRoot!Test2026',MARKET_AUTH_KEY:'ab'.repeat(32),MARKET_ENABLED:'true',BYPASS_LOGIN:'false'});
let counter=0;
async function request(env,path,{method='GET',data,token,ip}={}) {
 const headers={'content-type':'application/json','cf-connecting-ip':ip||'v07-test-'+(++counter)};
 if(token)headers.authorization='Bearer '+token;
 return worker.fetch(new Request('https://test.invalid'+path,{method,headers,...(data===undefined?{}:{body:JSON.stringify(data)})}),env,{waitUntil(){}});
}
const check=async(env,path,opts,want)=>{const r=await request(env,path,opts);const j=await r.json();assert.equal(r.status,want,path+' '+JSON.stringify(j));return j;};
const mp=(env,path,opts,want)=>check(env,'/api/market'+path,opts,want);
const seller=(username,name)=>({username,password:'SellerOnly!2026',name,phone:'081234567890',region:'Kota Uji',address:'Alamat fiktif',description:'Toko uji'});
const courier={username:'courier.test',password:'CourierOnly!2026',name:'Kurir fiktif',phone:'081234567891',region:'Kota Uji'};
const login=(env,role,username,password)=>mp(env,'/auth/login',{method:'POST',data:{role,username,password}},200);
const method=(method,data,token)=>({method,data,token});

test('V07 isolated marketplace: additive migration, approval, fees, tenant isolation and legacy regression',async t=>{
 const db=new D1(),env=envFor(db);let root,s1,s2,c,store1,store2,a1,a2,ac,oldToken;
 const derive=crypto.subtle.deriveBits;
 crypto.subtle.deriveBits=function(alg,...args){if(alg.name==='PBKDF2')assert.ok(alg.iterations<=100000);return derive.call(this,alg,...args);};
 try{
 await t.test('legacy database preserved, enabled flag and secret separation',async()=>{
   apply(db,migrationFiles.filter(f=>!f.startsWith('0006')));
   db.sqlite.exec("insert into orders(code,name,phone,address,items,history,total,status,created) values('OLD','Fiktif','000','Uji','[]','[]',1000,'Baru',1)");
   db.sqlite.exec("insert into shop_products(name,price,stock) values('Lama',1000,3)");
   oldToken=(await check(env,'/api/auth/login',method('POST',{username:'owner',password:env.ADMIN_PASSWORD}),200)).token;
   assert.equal((await mp(env,'/health',{},503)).schema,false);
   apply(db,migrationFiles);apply(db,migrationFiles);
   assert.equal(db.sqlite.prepare("select count(*) as n from orders where code='OLD'").get().n,1);
   assert.equal(db.sqlite.prepare("select stock from shop_products where name='Lama'").get().stock,3);
   assert.equal((await mp(env,'/health',{},200)).ok,true);
   for(const e of [{...env,MARKET_ENABLED:'false'},{...env,MARKET_AUTH_KEY:''},{...env,MARKET_ADMIN_PASSWORD:env.ADMIN_PASSWORD}]){
     await mp(e,'/health',{},503);await mp(e,'/auth/login',method('POST',{role:'superadmin',username:'superadmin',password:env.MARKET_ADMIN_PASSWORD}),503);
     await check(e,'/api/auth/me',{token:oldToken},200);
   }
 });
 await t.test('root login and legacy credentials cannot cross authentication systems',async()=>{
   await mp(env,'/auth/login',method('POST',{role:'superadmin',username:'superadmin',password:env.ADMIN_PASSWORD}),401);
   await mp(env,'/admin/overview',{token:oldToken},401);
   const reused={...env,MARKET_USE_OWNER_PASSWORD:'true',MARKET_ADMIN_PASSWORD:undefined};
   const reusedRoot=(await login(reused,'superadmin','superadmin',env.ADMIN_PASSWORD)).token;
   await mp(reused,'/admin/overview',{token:reusedRoot},200);
   await mp(reused,'/admin/overview',{token:oldToken},401);
   await mp({...reused,ADMIN_PASSWORD:'NewOwnerTest!2026'},'/auth/me',{token:reusedRoot},401);
   root=(await login(env,'superadmin','superadmin',env.MARKET_ADMIN_PASSWORD)).token;
   await check(env,'/api/admin/orders',{token:root},401);
   await mp(env,'/admin/overview',{},401);await mp(env,'/seller/store',{token:root},403);
   await mp(env,'/admin/overview',{token:root},200);
   assert.equal((await mp(env,'/admin/fees/global',{token:root},200)).policy,null);
   await mp(env,'/admin/quote',method('POST',{subtotal:100000,pickup:false,store_id:null},root),409);
 });
 await t.test('register seller and courier pending, validation and no privileged registration',async()=>{
   await mp(env,'/register/superadmin',method('POST',{...seller('evil.test','Evil'),role:'superadmin'}),401);
   await mp(env,'/register/seller',method('POST',{...seller('evil.test','Evil'),status:'active'}),400);
   await mp(env,'/register/seller',method('POST',seller('superadmin','Test')),400);
   for(const [b,r] of [[seller('alpha.test','Toko Alfa'),'seller'],[seller('beta.test','Toko Beta'),'seller'],[courier,'courier']]) await mp(env,'/register/'+r,method('POST',b),201);
   await mp(env,'/register/seller',method('POST',seller('alpha.test','Lain')),409);
   const hashes=db.sqlite.prepare('select password_hash from market_accounts').all();
   for(const h of hashes)assert.match(h.password_hash,/^v1\$100000\$[0-9a-f]{32}\$[0-9a-f]{64}$/);
   assert.equal(new Set(hashes.map(h=>h.password_hash)).size,3);
   const sellers=await mp(env,'/admin/accounts?role=seller&status=pending',{token:root},200);
   assert.equal(sellers.total,2);a1=sellers.items.find(a=>a.username==='alpha.test');a2=sellers.items.find(a=>a.username==='beta.test');
   store1=a1.store_id;store2=a2.store_id;ac=(await mp(env,'/admin/accounts?role=courier',{token:root},200)).items[0];
   assert.ok(!JSON.stringify(sellers).includes('password_hash'));
   await mp(env,'/auth/login',method('POST',{role:'courier',username:'alpha.test',password:'SellerOnly!2026'}),401);
   s1=(await login(env,'seller','alpha.test','SellerOnly!2026')).token;s2=(await login(env,'seller','beta.test','SellerOnly!2026')).token;c=(await login(env,'courier','courier.test','CourierOnly!2026')).token;
   assert.equal((await mp(env,'/seller/store',{token:s1},200)).status,'pending');await mp(env,'/courier/availability',method('POST',{available:true},c),403);
   await mp(env,'/admin/accounts/'+a1.id+'/status',method('POST',{status:'active',revision:1},s1),403);
 });
 await t.test('tenant isolation against direct IDs and malicious writes',async()=>{
   const my=await mp(env,'/seller/store',{token:s1},200);assert.equal(my.store.id,store1);assert.equal(my.fee,null);
   await mp(env,'/seller/stores/'+store2,{token:s1},404);
   const edit={name:'Alfa baru',phone:'081234567892',region:'Kota Uji',address:'Alamat baru',description:'Uji'};
   await mp(env,'/seller/stores/'+store2,method('PATCH',edit,s1),404);
   await mp(env,'/seller/stores/'+store1,method('PATCH',{...edit,owner_account_id:a2.id},s1),400);
   await mp(env,'/seller/stores/'+store1,method('PATCH',edit,s1),200);
   assert.equal((await mp(env,'/seller/store',{token:s2},200)).store.name,'Toko Beta');
   await mp(env,'/courier/profile',{token:s1},403);await mp(env,'/seller/store',{token:c},403);
   await check(env,'/api/toko/admin',{token:s1},401);
 });
 await t.test('approval invalidates stale sessions, courier availability and suspension',async()=>{
   for(const a of [a1,a2,ac])await mp(env,'/admin/accounts/'+a.id+'/status',method('POST',{status:'active',revision:1},root),200);
   await mp(env,'/admin/accounts/'+a1.id+'/status',method('POST',{status:'suspended',revision:1},root),409);
   await mp(env,'/auth/me',{token:s1},401);await mp(env,'/auth/me',{token:c},401);
   s1=(await login(env,'seller','alpha.test','SellerOnly!2026')).token;s2=(await login(env,'seller','beta.test','SellerOnly!2026')).token;c=(await login(env,'courier','courier.test','CourierOnly!2026')).token;
   await mp(env,'/courier/availability',method('POST',{available:true},c),200);
   assert.equal((await mp(env,'/admin/overview',{token:root},200)).available,1);
   await mp(env,'/admin/accounts/'+ac.id+'/status',method('POST',{status:'suspended',revision:2},root),200);
   await mp(env,'/auth/me',{token:c},401);assert.equal((await mp(env,'/admin/overview',{token:root},200)).available,0);
   await mp(env,'/auth/login',method('POST',{role:'courier',username:courier.username,password:courier.password}),403);
   await mp(env,'/admin/accounts/'+ac.id+'/status',method('POST',{status:'active',revision:3},root),200);
   await mp(env,'/auth/me',{token:c},401);
 });
 await t.test('commission, shipping and combined fee validation, overrides and revision protection',async()=>{
   const fee={mode:'combined',commission_bps:500,shipping_fee:10000,courier_fee:8000,revision:0};
   await mp(env,'/admin/fees/global',method('PUT',fee,s1),403);
   await mp(env,'/admin/fees/global',method('PUT',{...fee,mode:'commission'},root),400);
   await mp(env,'/admin/fees/global',method('PUT',{...fee,mode:'shipping'},root),400);
   await mp(env,'/admin/fees/global',method('PUT',{...fee,courier_fee:12000},root),400);
   await mp(env,'/admin/fees/global',method('PUT',fee,root),200);
   await mp(env,'/admin/fees/global',method('PUT',fee,root),409);
   const q=(await mp(env,'/admin/quote',method('POST',{subtotal:100000,pickup:false},root),200)).quote;
   assert.deepEqual(q,{subtotal:100000,commission:5000,shipping_fee:10000,courier_fee:8000,total:110000,seller_net:95000,platform_net:7000});
   const pickup=(await mp(env,'/admin/quote',method('POST',{subtotal:100000,pickup:true},root),200)).quote;assert.equal(pickup.shipping_fee,0);assert.equal(pickup.platform_net,5000);
   const override={...fee,mode:'shipping',commission_bps:0};
   await mp(env,'/admin/fees/'+store1,method('PUT',override,root),200);
   assert.equal((await mp(env,'/seller/store',{token:s1},200)).fee.commission_bps,0);
   assert.equal((await mp(env,'/seller/store',{token:s2},200)).fee.commission_bps,500);
   await mp(env,'/admin/fees/'+store2,{token:s1},403);
   await mp(env,'/admin/fees/'+store1,method('DELETE',{revision:1},root),200);
   assert.equal((await mp(env,'/seller/store',{token:s1},200)).fee.commission_bps,500);
   await mp(env,'/admin/fees/'+store1,method('PUT',override,root),409);
   await mp(env,'/admin/fees/'+store1,method('PUT',{...override,revision:2},root),200);
   const audit=(await mp(env,'/admin/audit',{token:root},200)).items;
   assert.ok(audit.some(a=>a.action==='fee.inherit'));assert.ok(audit.some(a=>a.action==='account.status'));assert.ok(!JSON.stringify(audit).includes('SellerOnly'));
 });
 await t.test('rate limiting, logout, root secret changes, expiry and legacy operations',async()=>{
   for(let i=0;i<10;i++)await mp(env,'/auth/login',{...method('POST',{role:'superadmin',username:'superadmin',password:'incorrect'}),ip:'rate-limit-test'},401);
   await mp(env,'/auth/login',{...method('POST',{role:'superadmin',username:'superadmin',password:'incorrect'}),ip:'rate-limit-test'},429);
   await mp(env,'/auth/logout',method('POST',undefined,s2),200);await mp(env,'/auth/me',{token:s2},401);
   await mp({...env,MARKET_ADMIN_PASSWORD:'NewRootPassword!2026'},'/auth/me',{token:root},401);
   db.sqlite.exec('update market_sessions set expires_at=0');await mp(env,'/auth/me',{token:s1},401);
   await check(env,'/api/auth/me',{token:oldToken},200);await check(env,'/api/admin/orders',{token:oldToken},200);
   await check(env,'/api/toko',{},200);
   assert.equal(db.sqlite.prepare("select stock from shop_products where name='Lama'").get().stock,3);
 });
 }finally{crypto.subtle.deriveBits=derive;db.sqlite.close();}
});
