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
const envFor=db=>({DB:db,ADMIN_PASSWORD:'OnlyLaundry!Test2026',MARKET_ADMIN_PASSWORD:'MarketplaceRoot!Test2026',MARKET_AUTH_KEY:'ab'.repeat(32),MARKET_ENABLED:'true',MARKET_V08_ENABLED:'true',BYPASS_LOGIN:'false'});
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
test('V08 commerce: tenancy, snapshots, COD, concurrency guards, idempotency and restock',async t=>{
 const db=new D1(),env=envFor(db);apply(db,migrationFiles.filter(f=>f.slice(0,4)<'0007'));
 db.sqlite.exec("insert into orders(code,name,phone,address,items,history,total,status,created) values('OLD','Fiktif','000','Uji','[]','[]',1000,'Baru',1)");
 const root=(await login(env,'superadmin','superadmin',env.MARKET_ADMIN_PASSWORD)).token;
 let s1,s2,c1,c2,store1,store2,p1,p2,p3,o1,o2,quote1,feeQuoteInput;
 await t.test('feature flag, additive schema, legacy and pending store isolation',async()=>{
   assert.equal((await v(env,'/health',{},503)).schema,false);apply(db,migrationFiles);apply(db,migrationFiles);
   assert.equal((await v(env,'/health',{},200)).schema,true);
   await v({...env,MARKET_V08_ENABLED:'false'},'/catalog',{},503);
   assert.equal((await mp({...env,MARKET_V08_ENABLED:'false'},'/health',{},200)).ok,true);
   assert.equal(db.sqlite.prepare("select count(*) n from orders where code='OLD'").get().n,1);
   for(const u of ['alpha.test','beta.test'])await mp(env,'/register/seller',method('POST',seller(u,u)),201);
   s1=(await login(env,'seller','alpha.test','SellerOnly!2026')).token;
   await v(env,'/seller/products',method('POST',product('Pending',100,1),s1),403);
   const a=(await mp(env,'/admin/accounts?role=seller&status=pending',{token:root},200)).items;
   store1=a.find(x=>x.username==='alpha.test').store_id;store2=a.find(x=>x.username==='beta.test').store_id;
   for(const x of a)await mp(env,'/admin/accounts/'+x.id+'/status',method('POST',{status:'active',revision:1},root),200);
   s1=(await login(env,'seller','alpha.test','SellerOnly!2026')).token;s2=(await login(env,'seller','beta.test','SellerOnly!2026')).token;
   await v(env,'/seller/products',{},401);await v(env,'/seller/products',{token:root},403);
 });
 await t.test('products, inventory, images, seller cross-ID isolation and public catalog',async()=>{
   p1=(await v(env,'/seller/products',method('POST',product('Sabun',100000,3),s1),201)).id;
   p2=(await v(env,'/seller/products',method('POST',{...product('Kopi',50000,4),category:'Minuman'},s2),201)).id;
   p3=(await v(env,'/seller/products',method('POST',product('Tas',30000,2),s1),201)).id;
   await v(env,'/seller/products',method('POST',{...product('Ilegal',100,1),store_id:store2},s1),400);
   await v(env,'/seller/products/'+p2,method('PATCH',{...product('Ubah',1,10),revision:1},s1),404);
   assert.equal((await v(env,'/seller/products',{token:s1},200)).items.length,2);
   assert.equal((await v(env,'/catalog?q=kopi',{},200)).items[0].id,p2);
   const catalog=await v(env,'/catalog?category=Minuman',{},200);
   assert.deepEqual(catalog.categories,['Kebutuhan','Minuman']);
   assert.deepEqual(catalog.items.map(x=>x.id),[p2]);
   assert.equal((await v(env,'/catalog?category=Minuman&q=Sabun',{},200)).items.length,0);
   assert.deepEqual((await v(env,'/seller/products?q=Sabun',{token:s1},200)).items.map(x=>x.id),[p1]);
   assert.equal((await v(env,'/seller/products?q=Kopi',{token:s1},200)).items.length,0);

   const image=(token,bytes,mime='image/png')=>worker.fetch(new Request('https://test.invalid/api/market/v08/seller/products/'+p1+'/image',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':mime},body:bytes}),env,{waitUntil(){}});
   const png=Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jVv0AAAAASUVORK5CYII=','base64'));
   assert.equal((await image(s2,png)).status,404);assert.equal((await image(s1,new Uint8Array(12))).status,400);assert.equal((await image(s1,png,'image/svg+xml')).status,415);
   assert.equal((await image(s1,png)).status,200);
   const r=await request(env,'/api/market/v08/catalog/images/'+p1);assert.equal(r.status,200);assert.equal(r.headers.get('content-type'),'image/png');assert.deepEqual(new Uint8Array(await r.arrayBuffer()),png);
   const privatePath='/api/market/v08/seller/products/'+p1+'/image';
   assert.equal((await request(env,privatePath)).status,401);
   assert.equal((await request(env,privatePath,{token:s2})).status,404);
   assert.equal((await request(env,privatePath,{token:root})).status,403);
   await v(env,'/seller/products/'+p1,method('PATCH',{...product('Sabun',100000,3),active:false,revision:1},s1),200);
   assert.equal((await request(env,'/api/market/v08/catalog/images/'+p1)).status,404);
   const ownPhoto=await request(env,privatePath,{token:s1});
   assert.equal(ownPhoto.status,200);assert.equal(ownPhoto.headers.get('cache-control'),'no-store');
   assert.deepEqual(new Uint8Array(await ownPhoto.arrayBuffer()),png);
   await v(env,'/seller/products/'+p1,method('PATCH',{...product('Sabun',100000,3),revision:2},s1),200);

 });
 await t.test('customer authentication isolated and checkout requires explicit fees',async()=>{
   for(const u of ['buyer.one','buyer.two'])await v(env,'/customer/register',method('POST',customer(u)),201);
   c1=(await v(env,'/customer/login',method('POST',{username:'buyer.one',password:customer('x').password}),200)).token;
   c2=(await v(env,'/customer/login',method('POST',{username:'buyer.two',password:customer('x').password}),200)).token;
   await v(env,'/customer/me',{token:s1},401);await mp(env,'/seller/store',{token:c1},401);
   feeQuoteInput={store_id:store1,fulfillment:'delivery',items:[{product_id:p1,quantity:2}]};
   await v(env,'/customer/quote',method('POST',feeQuoteInput,c1),409);
   await mp(env,'/admin/fees/global',method('PUT',{mode:'combined',commission_bps:500,shipping_fee:10000,courier_fee:8000,revision:0},root),200);
   const wrong={...feeQuoteInput,items:[{product_id:p2,quantity:1}]};await v(env,'/customer/quote',method('POST',wrong,c1),409);
   quote1=await v(env,'/customer/quote',method('POST',feeQuoteInput,c1),200);assert.equal(quote1.total,210000);
   assert.equal(quote1.commission,undefined);
 });
 await t.test('order snapshot, COD and replay only once; stale quotes and cross-role denied',async()=>{
   const stale=await v(env,'/customer/quote',method('POST',{...feeQuoteInput,items:[{product_id:p1,quantity:2}]},c2),200);
   const b={...feeQuoteInput,address:'Jl. Fiktif nomor 1',idem_key:crypto.randomUUID(),quote_hash:quote1.quote_hash};
   o1=(await v(env,'/customer/orders',method('POST',b,c1),201)).order;
   assert.equal(o1.payment_status,'unpaid');assert.equal(o1.commission,undefined);
   assert.equal((await v(env,'/customer/orders',method('POST',b,c1),200)).order.id,o1.id);
   await v(env,'/customer/orders',method('POST',{...b,address:'Alamat yang berubah'},c1),409);
   await v(env,'/customer/orders',method('POST',{...b,idem_key:crypto.randomUUID(),quote_hash:stale.quote_hash},c2),409);
   assert.equal(db.sqlite.prepare('SELECT stock FROM market_products WHERE id=?').get(p1).stock,1);
   assert.equal((await v(env,'/customer/orders',{token:c2},200)).items.length,0);
   assert.equal((await v(env,'/seller/orders',{token:s2},200)).items.length,0);
   await v(env,'/customer/orders/'+o1.id+'/cancel',method('POST',{revision:1},c2),404);
   await v(env,'/seller/orders/'+o1.id+'/status',method('POST',{revision:1,status:'accepted'},s2),404);
   const own=(await v(env,'/seller/orders',{token:s1},200)).items[0];
   assert.equal(own.commission,10000);assert.equal(own.seller_net,190000);assert.equal(own.platform_net,12000);
   await mp(env,'/admin/fees/global',method('PUT',{mode:'shipping',commission_bps:0,shipping_fee:12000,courier_fee:9000,revision:1},root),200);
   assert.equal((await v(env,'/seller/orders',{token:s1},200)).items[0].commission,10000);
 });
 await t.test('atomic database guards rollback partial reservation and detect fee changes',async()=>{
   const header=db.sqlite.prepare('SELECT * FROM market_orders WHERE id=?').get(o1.id);
   const newId=crypto.randomUUID(),cols=Object.keys(header);
   assert.throws(()=>db.sqlite.prepare('INSERT INTO market_orders('+cols.join(',')+') VALUES('+cols.map(()=>'?').join(',')+')').run(...cols.map(k=>k==='id'?newId:k==='idem_key'?newId:header[k])),/market_fee_changed/);
   const b={store_id:store1,fulfillment:'pickup',items:[{product_id:p1,quantity:1},{product_id:p3,quantity:1}]};
   const q=await v(env,'/customer/quote',method('POST',b,c1),200);
   const b2={...b,idem_key:crypto.randomUUID(),quote_hash:q.quote_hash};
   // Simulate a concurrent writer between quote validation and atomic D1 batch.
   const batch=db.batch.bind(db);let once=true;db.batch=async(st)=>{if(once&&st.length===4){once=false;db.sqlite.prepare('UPDATE market_products SET stock=0,revision=revision+1 WHERE id=?').run(p3);}return batch(st);};
   try{await v(env,'/customer/orders',method('POST',b2,c1),409);}finally{db.batch=batch;}
   assert.equal(db.sqlite.prepare('SELECT stock FROM market_products WHERE id=?').get(p1).stock,1);
   assert.equal(db.sqlite.prepare('SELECT COUNT(*) n FROM market_orders').get().n,1);
 });
 await t.test('cancellation restocks once with revision guard; override, pickup and COD completion',async()=>{
   await v(env,'/customer/orders/'+o1.id+'/cancel',method('POST',{revision:1},c1),200);
   await v(env,'/customer/orders/'+o1.id+'/cancel',method('POST',{revision:1},c1),409);
   assert.equal(db.sqlite.prepare('SELECT stock FROM market_products WHERE id=?').get(p1).stock,3);
   await mp(env,'/admin/fees/'+store2,method('PUT',{mode:'combined',commission_bps:1000,shipping_fee:5000,courier_fee:4000,revision:0},root),200);
   const b={store_id:store2,fulfillment:'pickup',items:[{product_id:p2,quantity:2}]};
   const q=await v(env,'/customer/quote',method('POST',b,c2),200);
   assert.equal(q.total,100000);assert.equal(q.shipping_fee,0);
   o2=(await v(env,'/customer/orders',method('POST',{...b,idem_key:crypto.randomUUID(),quote_hash:q.quote_hash},c2),201)).order;
   const status=(revision,status,extra={})=>v(env,'/seller/orders/'+o2.id+'/status',method('POST',{revision,status,...extra},s2),status==='completed'&&!extra.cash_received?400:200);
   await status(1,'accepted');await v(env,'/customer/orders/'+o2.id+'/cancel',method('POST',{revision:2},c2),409);await status(2,'ready');await status(3,'completed');await status(3,'completed',{cash_received:true});
   assert.equal(db.sqlite.prepare('SELECT stock FROM market_products WHERE id=?').get(p2).stock,2);
   const r=(await v(env,'/seller/report',{token:s2},200)).totals;assert.equal(r.completed,1);assert.equal(r.seller_net,90000);assert.equal(r.commission,10000);
   assert.equal((await v(env,'/seller/report',{token:s1},200)).totals.completed,0);
   assert.equal((await v(env,'/admin/report',{token:root},200)).totals.platform_net,10000);
   assert.equal(db.sqlite.prepare('SELECT COUNT(*) n FROM market_order_events WHERE order_id=?').get(o2.id).n,4);
 });
});
