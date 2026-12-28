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
const envFor=db=>({DB:db,ADMIN_PASSWORD:'OnlyLaundry!Test2026',MARKET_ADMIN_PASSWORD:'MarketplaceRoot!Test2026',MARKET_AUTH_KEY:'ab'.repeat(32),MARKET_ENABLED:'true',MARKET_V08_ENABLED:'true',MARKET_V09_ENABLED:'true',MARKET_V11_ENABLED:'true',BYPASS_LOGIN:'false'});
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

const v=(env,path,opts,want)=>mp(env,'/v08'+path,opts,want);
test('V11 sandbox: additive isolation, auth, idempotency, verified notify and provider status',async t=>{
 const db=new D1(),env=envFor(db);apply(db,migrationFiles.filter(f=>f.slice(0,4)<'0009'));
 const f=(path,opts,want)=>mp(env,'/v11'+path,opts,want);
 assert.equal((await f('/health',{},503)).schema,false);
 db.sqlite.exec("INSERT INTO orders(code,name,phone,address,items,history,total,status,created) VALUES('OLD','Fiktif','000','Uji','[]','[]',1000,'Baru',1)");
 apply(db,migrationFiles);apply(db,migrationFiles);
 assert.equal((await f('/health',{},200)).sandbox_configured,false);
 const root=(await login(env,'superadmin','superadmin',env.MARKET_ADMIN_PASSWORD)).token;
 const create=(data,want)=>f('/admin/sandbox',method('POST',data,root),want);
 const rid=crypto.randomUUID(),payload={amount:10000,request_id:rid};
 await create(payload,503);await f('/admin/sandbox',{},401);
 await mp(env,'/register/seller',method('POST',seller('seller.test','Toko uji')),201);
 const sellerToken=(await login(env,'seller','seller.test','SellerOnly!2026')).token;
 await f('/admin/sandbox',{token:sellerToken},403);
 await f('/ledger',{token:sellerToken},403);
 env.MIDTRANS_SANDBOX_SERVER_KEY='SB-Mid-server-fake_test_key';env.MIDTRANS_SANDBOX_SIGNATURE_SECRET_KEY='fake-signature-secret-for-unit-test';
 assert.equal((await f('/health',{},200)).sandbox_configured,true);
 env.MIDTRANS_SANDBOX_SERVER_KEY='Mid-server-test.example_fake_key';
 assert.equal((await f('/health',{},200)).sandbox_configured,false);
 env.MIDTRANS_SANDBOX_SERVER_KEY='SB-Mid-server-test.example_fake_key';
 assert.equal((await f('/health',{},200)).sandbox_configured,true);
 const oldFetch=globalThis.fetch;let posts=0,gets=0,providerId='',status='pending',gross='10000.00',fraud='accept',providerCurrency='IDR',externalRedirect=false,throwPost=false,httpError=0,apiError=false,networkError=null;
 globalThis.fetch=async(url,o)=>{
  assert.equal(o.redirect,'manual');assert.ok(o.signal instanceof AbortSignal);assert.equal(o.headers.authorization,'Basic '+btoa(env.MIDTRANS_SANDBOX_SERVER_KEY+':'));
  if(url==='https://app.sandbox.midtrans.com/snap/v1/transactions'){
   posts++;const body=JSON.parse(o.body);providerId=body.transaction_details.order_id;
   if(throwPost)throw new Error('timeout');
   assert.equal(body.transaction_details.gross_amount,10000);
   return Response.json({token:'fake',redirect_url:externalRedirect?'https://evil.invalid/pay':'https://app.sandbox.midtrans.com/snap/v2/vtweb/fake'});
  }
  assert.ok([providerId,'test-transaction'].map(id=>'https://api.sandbox.midtrans.com/v2/'+id+'/status').includes(url));gets++;
  if(networkError)throw networkError;
  if(httpError)return new Response(null,{status:httpError,headers:httpError===302?{location:'https://evil.invalid/'}:{}});
  if(apiError)return Response.json({status_code:'404',status_message:'private provider error'});
  return Response.json({order_id:providerId,gross_amount:gross,currency:providerCurrency,transaction_status:status,transaction_id:'test-transaction',status_code:status==='pending'?'201':'200',fraud_status:fraud});
 };
 try{
  await create({amount:999,request_id:rid},400);
  const p=(await create(payload,201)).payment;assert.equal(p.state,'awaiting');assert.equal(posts,1);
  assert.equal((await create(payload,200)).payment.id,p.id);await create({...payload,amount:20000},409);assert.equal(posts,1);
  const refresh=(want=200)=>f('/admin/sandbox/'+p.id+'/refresh',method('POST',{},root),want);
  assert.equal((await refresh()).payment.state,'pending');
  httpError=401;assert.equal((await refresh(502)).error,'Status Midtrans belum tersedia (HTTP 401).');httpError=0;
  apiError=true;assert.equal((await refresh(502)).error,'Status Midtrans belum tersedia (API 404).');apiError=false;
  httpError=302;assert.equal((await refresh(502)).error,'Status Midtrans belum tersedia (HTTP 302).');httpError=0;
  networkError=Object.assign(new Error('private error DNS resolution failed with credential secret'),{cause:{code:'ENOTFOUND'}});assert.equal((await refresh(502)).error,'Status Midtrans belum tersedia (DNS gagal).');networkError=null;
  const b={order_id:providerId,gross_amount:'10000.00',status_code:'200',signature_key:'0'.repeat(128)};
  const sign=async x=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-512',new TextEncoder().encode(x.order_id+x.status_code+x.gross_amount+env.MIDTRANS_SANDBOX_SIGNATURE_SECRET_KEY))),v=>v.toString(16).padStart(2,'0')).join('');
  const notify=(data,want)=>f('/webhook/midtrans',method('POST',data),want);
  await notify(b,403);assert.equal(gets,9);
  b.signature_key=await sign(b);gross='11000.00';await notify(b,502);gross='10000.00';providerCurrency='USD';await notify(b,502);providerCurrency='IDR';
  status='capture';fraud='challenge';await notify(b,200);assert.equal((await refresh()).payment.state,'review');
  status='capture';fraud='accept';await notify(b,200);assert.equal((await refresh()).payment.state,'captured');
  status='settlement';fraud='accept';await notify(b,200);const paid=(await refresh()).payment;assert.equal(paid.state,'paid');
  await notify(b,200);assert.equal((await refresh()).payment.revision,paid.revision);
  status='pending';await notify(b,200);assert.equal((await refresh()).payment.state,'paid');
  status='refund';await notify(b,200);assert.equal((await refresh()).payment.state,'refund');
  status='settlement';await notify(b,200);assert.equal((await refresh()).payment.state,'refund');
  externalRedirect=true;const badRedirect=await create({...payload,request_id:crypto.randomUUID()},201);assert.equal(badRedirect.payment.state,'unknown');assert.equal(badRedirect.diagnostic,'URL checkout tidak valid');
  throwPost=true;const uncertain={...payload,request_id:crypto.randomUUID()};assert.equal((await create(uncertain,201)).payment.state,'unknown');assert.equal((await create(uncertain,200)).payment.state,'unknown');assert.equal(posts,3);
  assert.equal(db.sqlite.prepare('SELECT count(*) AS n FROM orders').get().n,1);assert.equal(db.sqlite.prepare('SELECT count(*) AS n FROM market_orders').get().n,0);assert.equal(db.sqlite.prepare('SELECT count(*) AS n FROM v09_jobs').get().n,0);
  assert.equal((await f('/ledger?kind=seller',{token:root},200)).summary.count,0);
  assert.equal((await f('/admin/sandbox',{token:root},200)).total,3);
 }finally{globalThis.fetch=oldFetch;}
});
