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
const product=(name,price,stock)=>({name,category:'Kebutuhan',description:'Barang fiktif',price,stock,active:true});
const customer=(username)=>({username,password:'CustomerTest!2026',name:'Pembeli '+username,phone:'081234567890'});
const d=(env,path,opts,want)=>mp(env,'/v09'+path,opts,want);
test('V09: additive schema, laundry plan snapshots, self claim, custody and COD',async t=>{
 const db=new D1(),env=envFor(db);apply(db,migrationFiles.filter(f=>f.slice(0,4)<'0008'));
 db.sqlite.exec("INSERT INTO orders(code,name,phone,address,items,history,total,status,created) VALUES('OLD','Fiktif','000','Uji','[]','[]',1000,'Baru',1)");
 assert.equal((await d(env,'/health',{},503)).schema,false);apply(db,migrationFiles);apply(db,migrationFiles);
 assert.equal((await d(env,'/health',{},200)).assignment,'self');
 const root=(await login(env,'superadmin','superadmin',env.MARKET_ADMIN_PASSWORD)).token;
 const owner=(await check(env,'/api/auth/login',method('POST',{username:'owner',password:env.ADMIN_PASSWORD}),200)).token;
 const A=(p,opts,want)=>check(env,'/api/admin'+p,opts,want);
 let c1,c2,c3,other,store,sellerToken,buyer,wet,dry,iron,custom,orderCode,deliveryCode;
 const get=(code)=>check(env,'/api/order/'+code,{},200);
 const adminJobs=()=>d(env,'/admin/jobs',{token:root},200);
 const job=(code,leg)=>db.sqlite.prepare('SELECT * FROM v09_jobs WHERE order_ref=? AND leg=?').get(code,leg);
 const act=(j,action,token,extra={},want=200)=>d(env,'/courier/jobs/'+j.id+'/'+action,method('POST',{revision:j.revision,...extra},token),want);
 const status=async(code,s,want=200)=>A('/order/'+code+'/status',method('POST',{status:s,revision:(await get(code)).workflow.revision},owner),want);
 const create=async(items,pickup,delivery,quote_total,extra={},want=201)=>check(env,'/api/order',method('POST',{name:'Pelanggan Fiktif',phone:'081234567890',address:'Alamat pelanggan fiktif',note:'',items,pickup,delivery,quote_total,config_revision:1,request_id:crypto.randomUUID(),...extra}),want);
 await t.test('setup roles, configuration, legacy isolation',async()=>{
  assert.equal((await d(env,'/health',{},200)).laundry_configured,false);
  assert.equal((await get('OLD')).workflow,undefined);
  for(const [u,region] of [['courier.one','Kota Uji'],['courier.two','Kota Uji'],['courier.three','Luar Kota'],['courier.four','Kota Uji']])await mp(env,'/register/courier',method('POST',{...courier,username:u,region}),201);
  for(const a of (await mp(env,'/admin/accounts?role=courier',{token:root},200)).items)if(a.username!=='courier.four')await mp(env,'/admin/accounts/'+a.id+'/status',method('POST',{status:'active',revision:a.revision},root),200);
  [c1,c2,c3,other]=await Promise.all(['courier.one','courier.two','courier.three','courier.four'].map(async u=>(await login(env,'courier',u,courier.password)).token));
  for(const token of [c1,c2,c3])await mp(env,'/courier/availability',method('POST',{available:true},token),200);
  await d(env,'/courier/available',{token:other},403);await d(env,'/courier/available',{},401);await d(env,'/admin/jobs',{token:c1},403);
  const config={outlet_name:'Outlet Uji',address:'Alamat outlet fiktif',region:'Kota Uji',phone:'081234567800',pickup_fee:6000,delivery_fee:9000,pickup_courier_fee:5000,delivery_courier_fee:7000,revision:0};
  await A('/v09/config',method('PUT',{...config,pickup_courier_fee:7000},owner),400);await A('/v09/config',method('PUT',config,owner),200);
  db.sqlite.exec("INSERT INTO services(name,price,unit,active) VALUES ('Cuci Basah',10000,'kg',1),('Cuci Kering',12000,'kg',1),('Cuci Setrika',15000,'kg',1),('Selimut Uji',16000,'pcs',1)");
  [wet,dry,iron,custom]=['Cuci Basah','Cuci Kering','Cuci Setrika','Selimut Uji'].map(name=>db.sqlite.prepare('SELECT id FROM services WHERE name=? ORDER BY id DESC').get(name).id);
  await check(env,'/api/order',method('POST',{name:'Uji',phone:'081234567890',address:'Uji',items:[{id:wet,qty:1}]}),409);
  await create([{id:custom,qty:1}],false,false,16000,{},409);
  await A('/v09/service/'+custom,method('PUT',{plan:'custom',steps:['Disetrika'],revision:0},owner),200);
  await create([{id:wet,qty:1}],true,true,100,{},409);
 });
 await t.test('pickup self-claim privacy, concurrency, release, handoff and wet-only workflow',async()=>{
  const rid=crypto.randomUUID(),items=[{id:wet,qty:1}];orderCode=(await create(items,true,true,25000,{request_id:rid})).code;
  assert.equal((await create(items,true,true,25000,{request_id:rid},200)).code,orderCode);
  const publicOrder=await get(orderCode);assert.deepEqual(publicOrder.workflow.steps,['Baru','Dijemput','Diterima','Dicuci','Siap','Diantar','Selesai']);assert.equal(publicOrder.name,undefined);
  let j=job(orderCode,'pickup');assert.equal(job(orderCode,'delivery').state,'waiting');
  assert.equal((await d(env,'/courier/available',{token:c3},200)).items.length,0);
  const available=(await d(env,'/courier/available',{token:c1},200)).items[0];assert.equal(available.from_address,undefined);assert.equal(available.order_ref,undefined);
  const race=await Promise.all([c1,c2].map(token=>request(env,'/api/market/v09/courier/jobs/'+j.id+'/claim',method('POST',{revision:j.revision},token))));
  assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);let winner=race[0].status===200?c1:c2,loser=winner===c1?c2:c1;
  j=job(orderCode,'pickup');await act(j,'collect',loser,{},404);assert.equal((await d(env,'/courier/jobs',{token:loser},200)).items.length,0);
  await status(orderCode,'Dijemput',409);await act(j,'release',winner,{note:'Tidak dapat mengambil'});j=job(orderCode,'pickup');await act(j,'claim',loser);winner=loser;
  j=job(orderCode,'pickup');await act(j,'collect',winner);assert.equal((await get(orderCode)).status,'Dijemput');
  j=job(orderCode,'pickup');await act(j,'release',winner,{note:'Tidak boleh'},409);await status(orderCode,'Dibatalkan',409);await act(j,'deliver',winner,{recipient:'Outlet Uji'});assert.equal((await get(orderCode)).status,'Diterima');
  await status(orderCode,'Disetrika',409);await status(orderCode,'Dicuci');await status(orderCode,'Siap');
  j=job(orderCode,'delivery');assert.equal(j.state,'open');await status(orderCode,'Diantar',409);await act(j,'claim',c1);await act(job(orderCode,'delivery'),'collect',c1);await act(job(orderCode,'delivery'),'deliver',c1,{recipient:'Pelanggan'});assert.equal((await get(orderCode)).status,'Selesai');
  const history=(await d(env,'/courier/jobs',{token:c1},200)).items.find(x=>x.id===j.id);assert.equal(history.to_address,undefined);assert.equal(history.recipient,'Pelanggan');
  await A('/order/'+orderCode+'/delete',method('POST',{},owner),409);
 });
 await t.test('service branches, custom, mixed, cancellation, immutable plan snapshots',async()=>{
  for(const [items,expected,total] of [[[{id:dry,qty:1}],['Dicuci','Dikeringkan'],12000],[[{id:iron,qty:1}],['Dicuci','Dikeringkan','Disetrika'],15000],[[{id:wet,qty:1},{id:custom,qty:1}],['Dicuci','Disetrika'],26000]]){
    const {code}=await create(items,false,false,total);assert.deepEqual((await get(code)).workflow.steps,['Baru','Diterima',...expected,'Siap','Selesai']);
    for(const s of ['Diterima',...expected,'Siap','Selesai'])await status(code,s);
    assert.equal(job(code,'pickup'),undefined);
  }
  const {code}=await create([{id:wet,qty:1}],true,false,16000);await status(code,'Dibatalkan');assert.equal(job(code,'pickup').state,'cancelled');
  assert.equal((await get(code)).workflow.cancelled,1);
 });
 await t.test('marketplace ready opens job, COD handoff and custody guards',async()=>{
  await mp(env,'/register/seller',method('POST',seller('seller.v09','Toko Uji')),201);const a=(await mp(env,'/admin/accounts?role=seller',{token:root},200)).items[0];store=a.store_id;
  await mp(env,'/admin/accounts/'+a.id+'/status',method('POST',{status:'active',revision:a.revision},root),200);sellerToken=(await login(env,'seller','seller.v09','SellerOnly!2026')).token;
  await mp(env,'/admin/fees/global',method('PUT',{mode:'combined',commission_bps:500,shipping_fee:10000,courier_fee:8000,revision:0},root),200);
  const p=(await v(env,'/seller/products',method('POST',product('Sabun',100000,5),sellerToken),201)).id;
  await v(env,'/customer/register',method('POST',customer('buyer.v09')),201);buyer=(await v(env,'/customer/login',method('POST',{username:'buyer.v09',password:customer('x').password}),200)).token;
  const qInput={store_id:store,fulfillment:'delivery',items:[{product_id:p,quantity:1}]},q=await v(env,'/customer/quote',method('POST',qInput,buyer),200);
  const order=(await v(env,'/customer/orders',method('POST',{...qInput,address:'Alamat pembeli uji',idem_key:crypto.randomUUID(),quote_hash:q.quote_hash},buyer),201)).order;deliveryCode=order.id;
  assert.equal(job(order.id,'delivery').state,'waiting');const s=(revision,status,want,extra={})=>v(env,'/seller/orders/'+order.id+'/status',method('POST',{revision,status,...extra},sellerToken),want);
  await s(1,'accepted',200);await s(2,'ready',200);let j=job(order.id,'delivery');assert.equal(j.state,'open');await s(3,'completed',409,{cash_received:true});
  await act(j,'claim',c2);await act(job(order.id,'delivery'),'collect',c2);await s(3,'cancelled',409);
  await act(job(order.id,'delivery'),'problem',c2,{note:'Penerima tidak tersedia'});await act(job(order.id,'delivery'),'deliver',c2,{recipient:'Uji',cod_received:true},409);await act(job(order.id,'delivery'),'resume',c2,{note:'Penerima sudah tersedia'});
  await act(job(order.id,'delivery'),'deliver',c2,{recipient:'Uji'},400);await act(job(order.id,'delivery'),'deliver',c2,{recipient:'Uji',cod_received:true});
  assert.equal((await mp(env,'/v11/ledger?kind=courier',{token:c2},200)).summary.awaiting_cod,8000);
  assert.equal((await mp(env,'/v11/ledger?kind=seller',{token:sellerToken},200)).summary.count,0);
  await s(3,'completed',200,{cash_received:true});assert.equal((await v(env,'/seller/orders',{token:sellerToken},200)).items[0].dispatch.state,'delivered');
  assert.equal((await v(env,'/seller/report',{token:sellerToken},200)).totals.seller_net,95000);
  assert.ok((await adminJobs()).items.length>=4);
  const ledger=await mp(env,'/v11/ledger?kind=seller',{token:sellerToken},200);
  assert.equal(ledger.summary.count,1);assert.equal(ledger.summary.commission,5000);assert.equal(ledger.summary.seller_net,95000);assert.equal(ledger.summary.platform_net,7000);assert.equal(ledger.summary.platform_due,15000);assert.equal(ledger.summary.unallocated_courier_fee,0);assert.equal(ledger.items[0].buyer_name,undefined);
  const income=await mp(env,'/v11/ledger?kind=courier',{token:c2},200);assert.equal(income.summary.marketplace,8000);assert.equal(income.summary.awaiting_cod,0);assert.ok(income.items.every(x=>x.courier_id===income.items[0].courier_id));assert.equal(income.items[0].from_address,undefined);
  const all=await mp(env,'/v11/ledger?kind=courier',{token:root},200);assert.equal(all.summary.accrued,20000);assert.equal(all.summary.laundry,12000);assert.equal(all.summary.marketplace,8000);
  await mp(env,'/v11/ledger?kind=seller',{token:c2},403);await mp(env,'/v11/ledger?kind=courier',{token:sellerToken},403);await mp(env,'/v11/ledger',{token:buyer},401);
  await mp(env,'/register/seller',method('POST',seller('seller.other','Toko lain')),201);const otherSeller=(await mp(env,'/admin/accounts?role=seller',{token:root},200)).items.find(x=>x.username==='seller.other');await mp(env,'/admin/accounts/'+otherSeller.id+'/status',method('POST',{status:'active',revision:otherSeller.revision},root),200);const oth=(await login(env,'seller','seller.other','SellerOnly!2026')).token;assert.equal((await mp(env,'/v11/ledger',{token:oth},200)).summary.count,0);

 });
});
