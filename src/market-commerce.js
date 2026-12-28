import { marketplaceJob, orderDispatchSelect, dispatchOrderError } from './dispatch.js';
// V08. All prices and permissions originate on the server. Reservation, order
// creation and restocking use D1 atomic batches and database guards.
const schemaTables=['market_customers','market_customer_sessions','market_products','market_product_images','market_orders','market_order_items','market_order_events'];
const schemaTriggers=['market_order_fee_guard','market_item_guard','market_item_reserve','market_order_transition','market_order_restock','market_order_event'];
const prodCols='p.id,p.store_id,p.name,p.category,p.description,p.price,p.stock,p.active,p.revision,p.updated_at';
const orderCols='id,store_id,store_name,buyer_name,buyer_phone,address,fulfillment,status,payment_status,subtotal,commission,shipping_fee,courier_fee,total,seller_net,platform_net,fee_scope,fee_revision,commission_bps,revision,created_at,updated_at';
const liveStore=" JOIN market_stores s ON s.id=p.store_id JOIN market_accounts a ON a.id=s.owner_account_id AND a.role='seller' AND a.status='active'";
const tokenPattern=/^Bearer ([a-f0-9]{64})$/;
const bytesTo64=b=>{let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(s);};
const statusMap={placed:['accepted','cancelled'],accepted:['ready','cancelled'],ready:['completed','cancelled']};
export async function commerce(req,env,h) {
 const {json,fail,bad,body,only,str,username,password,phone,integer,rows,select,stmt,changes,sha,mac,key,hashPassword,verifyPassword,limit,auth,requireRole,storeOwn,effectiveFee,feeQuote,rand,hex,eq,ID}=h;
 const db=env.DB,url=new URL(req.url),path=url.pathname.slice('/api/market/v08'.length),method=req.method,now=Date.now();
 const enabled=env.MARKET_V08_ENABLED==='true';
 if(path==='/health'&&method==='GET'){
   const meta=await rows(db,"SELECT name,type FROM sqlite_master WHERE type IN ('table','trigger')");
   const schema=schemaTables.every(n=>meta.some(x=>x.name===n&&x.type==='table'))&&schemaTriggers.every(n=>meta.some(x=>x.name===n&&x.type==='trigger'));
   return json({ok:enabled&&schema,enabled,schema,cod:true},enabled&&schema?200:503);
 }
 if(!enabled)fail(503,'Belanja marketplace belum diaktifkan.');
 const custDigest=raw=>mac(key,'market-customer-session-v1',raw);
 const customer=async()=>{
   const raw=tokenPattern.exec(req.headers.get('authorization')||'')?.[1];
   if(!raw)fail(401,'Silakan login pembeli.');
   const digest=await custDigest(raw);
   const c=await select(db,'SELECT c.id,c.username,c.name,c.phone FROM market_customers c JOIN market_customer_sessions s ON s.customer_id=c.id WHERE s.token_hash=? AND s.expires_at>?',digest,now);
   if(!c)fail(401,'Sesi pembeli telah berakhir.');return {...c,digest};
 };
 const createSession=async c=>{
   const token=hex(rand(32));await db.batch([stmt(db,'INSERT INTO market_customer_sessions(token_hash,customer_id,expires_at,created_at) VALUES(?,?,?,?)',await custDigest(token),c.id,now+86400000*7,now),stmt(db,'DELETE FROM market_customer_sessions WHERE token_hash IN (SELECT token_hash FROM market_customer_sessions WHERE expires_at<=? LIMIT 100)',now)]);
   const {id,username,name,phone}=c;return json({token,user:{id,username,name,phone}});
 };
 if(path==='/customer/register'&&method==='POST'){
   await limit(db,key,req,'v08-register',5);const b=await body(req);only(b,['username','password','name','phone']);
   const c={id:crypto.randomUUID(),username:username(b.username),name:str(b.name,'Nama',100),phone:phone(b.phone)};
   if(['owner','superadmin','admin','kasir'].includes(c.username))bad('Username tidak tersedia.');
   const hash=await hashPassword(key,password(b.password));
   try{await stmt(db,'INSERT INTO market_customers VALUES(?,?,?,?,?,?)',c.id,c.username,hash,c.name,c.phone,now).run();}
   catch(e){if(await select(db,'SELECT id FROM market_customers WHERE username=?',c.username))fail(409,'Username sudah digunakan.');throw e;}
   return json({ok:true},201);
 }
 if(path==='/customer/login'&&method==='POST'){
   await limit(db,key,req,'v08-login',10);const b=await body(req);only(b,['username','password']);
   const c=await select(db,'SELECT * FROM market_customers WHERE username=?',username(b.username)),pass=password(b.password);
   if(!c||!await verifyPassword(key,pass,c.password_hash))fail(401,'Username atau sandi salah.');
   return createSession(c);
 }
 if(path==='/catalog'&&method==='GET'){
   const q=str(url.searchParams.get('q')||'','Pencarian',80,0),category=str(url.searchParams.get('category')||'','Kategori',80,0),offset=integer(Number(url.searchParams.get('offset')||'0'),'Offset',0,100000);
   const categories=await rows(db,'SELECT DISTINCT p.category FROM market_products p'+liveStore+' WHERE p.active=1 ORDER BY p.category COLLATE NOCASE,p.category LIMIT 100');
   return json({items:await rows(db,'SELECT '+prodCols+',s.name AS store_name,s.region,EXISTS(SELECT 1 FROM market_product_images i WHERE i.product_id=p.id) AS has_image FROM market_products p'+liveStore+" WHERE p.active=1 AND (p.category=? OR ?='') AND (instr(lower(p.name),lower(?))>0 OR instr(lower(p.category),lower(?))>0 OR instr(lower(s.name),lower(?))>0 OR ?='') ORDER BY p.updated_at DESC,p.id LIMIT 48 OFFSET ?",category,category,q,q,q,q,offset),categories:categories.map(x=>x.category),offset});
 }
 let m=/^\/catalog\/images\/([0-9a-f-]{36})$/.exec(path);
 if(m&&method==='GET'){
   const image=await select(db,'SELECT i.mime,i.data,i.updated_at FROM market_product_images i JOIN market_products p ON p.id=i.product_id'+liveStore+' WHERE p.active=1 AND p.id=?',m[1]);
   if(!image)fail(404,'Foto tidak ditemukan.');
   return new Response(Uint8Array.from(atob(image.data),c=>c.charCodeAt(0)),{headers:{'content-type':image.mime,'cache-control':'no-store','x-content-type-options':'nosniff'}});
 }
 const orderDetail=async (o,customerView=false)=>{const {dispatch_json,...fields}=o;const detail={...fields,...(dispatch_json?{dispatch:JSON.parse(dispatch_json)}:{}),items:await rows(db,'SELECT product_id,name,price,quantity FROM market_order_items WHERE order_id=? ORDER BY product_id',o.id)};if(customerView)for(const k of ['commission','courier_fee','seller_net','platform_net','fee_scope','fee_revision','commission_bps'])delete detail[k];return detail;};
 const listOrders=async(who,id)=>{
   const offset=integer(Number(url.searchParams.get('offset')||'0'),'Offset',0,100000);
   const list=await rows(db,'SELECT '+orderCols+orderDispatchSelect(env)+' FROM market_orders WHERE '+who+'=? ORDER BY created_at DESC,id DESC LIMIT 25 OFFSET ?',id,offset);
   return json({items:await Promise.all(list.map(o=>orderDetail(o,who==='customer_id'))),offset});
 };
 const getOrder=(id,who,owner)=>select(db,'SELECT '+orderCols+orderDispatchSelect(env)+' FROM market_orders WHERE id=? AND '+who+'=?',id,owner);
 const updateStatus=async(o,actor,next,revision)=>{
   if(o.revision!==revision)fail(409,'Pesanan berubah. Muat ulang.');
   if(actor.role==='customer'?(o.status!=='placed'||next!=='cancelled'):!statusMap[o.status]?.includes(next))fail(409,'Perubahan status tidak diizinkan.');
   const mutation=crypto.randomUUID();
   // Use UPDATE RETURNING rather than D1 meta.changes, which may include
   // trigger side effects. The database writes the event and restocks atomically.
   const sql='UPDATE market_orders SET status=?,payment_status=?,revision=revision+1,updated_at=?,mutation_id=?,actor_role=?,actor_id=? WHERE id=? AND revision=? AND status=?'+(actor.role==='seller'?" AND EXISTS(SELECT 1 FROM market_stores s JOIN market_accounts a ON a.id=s.owner_account_id WHERE s.id=market_orders.store_id AND a.id=? AND a.role='seller' AND a.status='active' AND a.revision=?)":'')+' RETURNING id';
   let result;try{result=await stmt(db,sql,next,next==='completed'?'paid':'unpaid',now,mutation,actor.role,actor.id,o.id,revision,o.status,...(actor.role==='seller'?[actor.id,actor.revision]:[])).first();}catch(e){if(String(e).includes('market_status_changed'))fail(409,'Pesanan berubah.');const issue=dispatchOrderError(e);if(issue)fail(409,issue);throw e;}
   if(!result)fail(409,'Pesanan berubah. Muat ulang.');return json({ok:true});
 };
 const cartInput=b=>{
   if(!ID.test(b.store_id||'')||!['pickup','delivery'].includes(b.fulfillment)||!Array.isArray(b.items)||!b.items.length||b.items.length>20)bad('Pilih toko, produk dan metode pengiriman.');
   const items=b.items.map(x=>{if(!x||typeof x!=='object'||Array.isArray(x))bad('Produk tidak valid.');only(x,['product_id','quantity']);if(!ID.test(x.product_id||''))bad('Produk tidak valid.');return {product_id:x.product_id,quantity:integer(x.quantity,'Jumlah',1,100)};}).sort((a,b)=>a.product_id.localeCompare(b.product_id));
   if(new Set(items.map(x=>x.product_id)).size!==items.length)bad('Produk duplikat.');
   return {store_id:b.store_id,fulfillment:b.fulfillment,items};
 };
 const calculate=async cart=>{
   const store=await select(db,"SELECT s.id,s.name,s.address FROM market_stores s JOIN market_accounts a ON a.id=s.owner_account_id WHERE s.id=? AND a.status='active' AND a.role='seller'",cart.store_id);
   if(!store)fail(409,'Toko tidak tersedia.');
   const policy=await effectiveFee(db,cart.store_id);if(!policy)fail(409,'Tarif toko belum diatur oleh pengelola.');
   const ids=cart.items.map(x=>x.product_id);const products=await rows(db,'SELECT '+prodCols+' FROM market_products p WHERE p.store_id=? AND p.active=1 AND p.id IN ('+ids.map(()=>'?').join(',')+')',cart.store_id,...ids);
   const items=cart.items.map(x=>{const p=products.find(p=>p.id===x.product_id);if(!p||p.stock<x.quantity)fail(409,'Produk atau stok berubah. Periksa keranjang.');return {...x,name:p.name,price:p.price,revision:p.revision};});
   const amounts=feeQuote(policy,items.reduce((s,i)=>s+i.price*i.quantity,0),cart.fulfillment==='pickup');
   const snapshot={store_id:store.id,store_name:store.name,pickup_address:store.address,fulfillment:cart.fulfillment,items,fee_scope:policy.scope,fee_revision:policy.revision,commission_bps:policy.commission_bps,...amounts};
   const quote_hash=await mac(key,'market-quote-v1',JSON.stringify(snapshot));return {...snapshot,quote_hash};
 };
 if(path.startsWith('/customer/')){
   const c=await customer();
   if(path==='/customer/me'&&method==='GET'){const {digest,...u}=c;return json({user:u});}
   if(path==='/customer/logout'&&method==='POST'){await stmt(db,'DELETE FROM market_customer_sessions WHERE token_hash=?',c.digest).run();return json({ok:true});}
   if(path==='/customer/quote'&&method==='POST'){
     const b=await body(req);only(b,['store_id','fulfillment','items']);const q=await calculate(cartInput(b));
     // Customer sees only the prices payable, not the merchant's private margin.
     return json({store_id:q.store_id,store_name:q.store_name,pickup_address:q.pickup_address,items:q.items,subtotal:q.subtotal,shipping_fee:q.shipping_fee,total:q.total,quote_hash:q.quote_hash});
   }
   if(path==='/customer/orders'&&method==='GET')return listOrders('customer_id',c.id);
   if(path==='/customer/orders'&&method==='POST'){
     const b=await body(req);only(b,['store_id','fulfillment','items','address','idem_key','quote_hash']);
     const cart=cartInput(b),address=cart.fulfillment==='pickup'?'':str(b.address,'Alamat pengantaran',400,5);
     if(!ID.test(b.idem_key||'')||! /^[a-f0-9]{64}$/.test(b.quote_hash||''))bad('Periksa biaya pesanan dahulu.');
     const requestHash=await sha(JSON.stringify({...cart,address,quote_hash:b.quote_hash}));
     const previous=()=>select(db,'SELECT id,request_hash FROM market_orders WHERE customer_id=? AND idem_key=?',c.id,b.idem_key);
     const replay=async old=>{if(!eq(old.request_hash,requestHash))fail(409,'Kunci pesanan sudah digunakan.');return json({ok:true,order:await orderDetail(await getOrder(old.id,'customer_id',c.id),true),replayed:true});};
     const old=await previous();if(old)return replay(old);
     await limit(db,key,req,'v08-order',40);
     const q=await calculate(cart);if(!eq(q.quote_hash,b.quote_hash))fail(409,'Harga, stok, atau tarif berubah. Periksa biaya lagi.');
     const id=crypto.randomUUID();
     const header={id,customer_id:c.id,store_id:cart.store_id,store_name:q.store_name,idem_key:b.idem_key,request_hash:requestHash,buyer_name:c.name,buyer_phone:c.phone,address:cart.fulfillment==='pickup'?q.pickup_address:address,fulfillment:cart.fulfillment,status:'placed',payment_status:'unpaid',subtotal:q.subtotal,commission:q.commission,shipping_fee:q.shipping_fee,courier_fee:q.courier_fee,total:q.total,seller_net:q.seller_net,platform_net:q.platform_net,fee_scope:q.fee_scope,fee_revision:q.fee_revision,commission_bps:q.commission_bps,revision:1,created_at:now,updated_at:now,mutation_id:crypto.randomUUID(),actor_role:'customer',actor_id:c.id};
     const keys=Object.keys(header);
     try{await db.batch([stmt(db,'INSERT INTO market_orders('+keys.join(',')+') VALUES('+keys.map(()=>'?').join(',')+')',...Object.values(header)),...q.items.map(i=>stmt(db,'INSERT INTO market_order_items VALUES(?,?,?,?,?,?)',id,i.product_id,i.name,i.price,i.quantity,i.revision)),stmt(db,'INSERT INTO market_order_events VALUES(?,?,?,?,?,?)',crypto.randomUUID(),id,'placed','customer',c.id,now),...await marketplaceJob(env,header,q,now)]);}
     catch(e){const old=await previous();if(old)return replay(old);if(/market_(stock|fee)_changed/.test(String(e)))fail(409,'Harga, stok, atau tarif berubah. Periksa biaya lagi.');const issue=dispatchOrderError(e);if(issue)fail(409,issue);throw e;}
     return json({ok:true,order:await orderDetail(await getOrder(id,'customer_id',c.id),true)},201);
   }
   m=/^\/customer\/orders\/([0-9a-f-]{36})\/cancel$/.exec(path);
   if(m&&method==='POST'){const o=await getOrder(m[1],'customer_id',c.id);if(!o)fail(404,'Pesanan tidak ditemukan.');const b=await body(req);only(b,['revision']);return updateStatus(o,{...c,role:'customer'},'cancelled',integer(b.revision,'Revisi',1,1e9));}
   fail(404,'Halaman tidak ditemukan.');
 }
 if(path.startsWith('/seller/')){
   const a=await auth(req,db,key,env);requireRole(a,'seller');if(a.status!=='active')fail(403,'Toko belum aktif.');
   const store=await storeOwn(db,a);if(!store)fail(404,'Toko tidak ditemukan.');
   const activeSQL="EXISTS(SELECT 1 FROM market_stores s JOIN market_accounts a ON a.id=s.owner_account_id WHERE s.id=? AND a.id=? AND a.status='active' AND a.revision=?)";
   const activeArgs=[store.id,a.id,a.revision];
   const pInput=b=>({name:str(b.name,'Nama produk',100),category:str(b.category,'Kategori',80),description:str(b.description||'','Deskripsi',600,0),price:integer(b.price,'Harga',1,100000000),stock:integer(b.stock,'Stok',0,1000000),active:b.active===true?1:b.active===false?0:bad('Status produk tidak valid.')});
   if(path==='/seller/products'&&method==='GET'){
     const offset=integer(Number(url.searchParams.get('offset')||'0'),'Offset',0,100000),q=str(url.searchParams.get('q')||'','Pencarian',80,0);
     return json({items:await rows(db,'SELECT '+prodCols+',EXISTS(SELECT 1 FROM market_product_images i WHERE i.product_id=p.id) AS has_image FROM market_products p' + " WHERE p.store_id=? AND (instr(lower(p.name),lower(?))>0 OR instr(lower(p.category),lower(?))>0 OR ?='') ORDER BY updated_at DESC,id LIMIT 48 OFFSET ?",store.id,q,q,q,offset),offset});
   }
   if(path==='/seller/products'&&method==='POST'){
     const b=await body(req);only(b,['name','category','description','price','stock','active']);const p=pInput(b),id=crypto.randomUUID();
     const r=await stmt(db,'INSERT INTO market_products(id,store_id,name,category,description,price,stock,active,revision,created_at,updated_at) SELECT ?,?,?,?,?,?,?,?,1,?,? WHERE '+activeSQL,id,store.id,...Object.values(p),now,now,...activeArgs).run();
     if(changes(r)!==1)fail(403,'Toko tidak aktif.');return json({ok:true,id},201);
   }
   m=/^\/seller\/products\/([0-9a-f-]{36})(\/image)?$/.exec(path);
   if(m){
     const p=await select(db,'SELECT * FROM market_products WHERE id=? AND store_id=?',m[1],store.id);if(!p)fail(404,'Produk tidak ditemukan.');
     if(!m[2]&&method==='PATCH'){
       const b=await body(req);only(b,['name','category','description','price','stock','active','revision']);const v=pInput(b),rev=integer(b.revision,'Revisi',1,1e9);
       const r=await stmt(db,'UPDATE market_products SET name=?,category=?,description=?,price=?,stock=?,active=?,revision=revision+1,updated_at=? WHERE id=? AND store_id=? AND revision=? AND '+activeSQL,...Object.values(v),now,p.id,store.id,rev,...activeArgs).run();
       if(changes(r)!==1)fail(409,'Produk telah berubah. Muat ulang.');return json({ok:true});
     }
     if(m[2]&&method==='GET'){
       const image=await select(db,"SELECT i.mime,i.data FROM market_product_images i JOIN market_products p ON p.id=i.product_id JOIN market_stores s ON s.id=p.store_id JOIN market_accounts a ON a.id=s.owner_account_id WHERE p.id=? AND p.store_id=? AND a.id=? AND a.status='active' AND a.revision=?",p.id,store.id,a.id,a.revision);
       if(!image)fail(404,'Foto tidak ditemukan.');
       return new Response(Uint8Array.from(atob(image.data),c=>c.charCodeAt(0)),{headers:{'content-type':image.mime,'cache-control':'no-store','x-content-type-options':'nosniff'}});
     }
     if(m[2]&&method==='POST'){
       const mime=req.headers.get('content-type')||'',cap=98304;
       if(!['image/jpeg','image/png','image/webp'].includes(mime)||!req.body)fail(415,'Gunakan JPEG, PNG atau WebP.');
       if(Number(req.headers.get('content-length')||0)>cap)fail(413,'Foto maksimal 96 KB.');
       const reader=req.body.getReader(),chunks=[];let n=0;try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>cap){await reader.cancel();fail(413,'Foto maksimal 96 KB.');}chunks.push(value);}}finally{reader.releaseLock();}
       const bytes=new Uint8Array(n);let at=0;for(const v of chunks){bytes.set(v,at);at+=v.length;}
       const valid=n>=12&&(mime==='image/jpeg'?bytes[0]===255&&bytes[1]===216&&bytes[2]===255:mime==='image/png'?[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v):String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP');
       if(!valid)bad('File foto tidak valid.');
       const r=await stmt(db,'INSERT INTO market_product_images(product_id,mime,data,updated_at) SELECT ?,?,?,? WHERE '+activeSQL+' ON CONFLICT(product_id) DO UPDATE SET mime=excluded.mime,data=excluded.data,updated_at=excluded.updated_at',p.id,mime,bytesTo64(bytes),now,...activeArgs).run();
       if(changes(r)!==1)fail(403,'Toko tidak aktif.');return json({ok:true});
     }
   }
   if(path==='/seller/orders'&&method==='GET')return listOrders('store_id',store.id);
   m=/^\/seller\/orders\/([0-9a-f-]{36})\/status$/.exec(path);
   if(m&&method==='POST'){const o=await getOrder(m[1],'store_id',store.id);if(!o)fail(404,'Pesanan tidak ditemukan.');const b=await body(req);only(b,['revision','status','cash_received']);if(b.status==='completed'&&b.cash_received!==true)bad('Konfirmasi penerimaan barang dan pembayaran COD.');return updateStatus(o,a,str(b.status,'Status',20),integer(b.revision,'Revisi',1,1e9));}
   if(path==='/seller/report'&&method==='GET'){
     return json({totals:await select(db,"SELECT COUNT(*) AS completed,COALESCE(SUM(subtotal),0) AS subtotal,COALESCE(SUM(commission),0) AS commission,COALESCE(SUM(shipping_fee),0) AS shipping_fee,COALESCE(SUM(seller_net),0) AS seller_net,COALESCE(SUM(total),0) AS received FROM market_orders WHERE store_id=? AND status='completed' AND payment_status='paid'",store.id),pending:await select(db,"SELECT COUNT(*) AS orders,COALESCE(SUM(total),0) AS total FROM market_orders WHERE store_id=? AND status IN ('placed','accepted','ready')",store.id)});
   }
 }
 if(path==='/admin/report'&&method==='GET'){
   const a=await auth(req,db,key,env);requireRole(a,'superadmin');
   return json({totals:await select(db,"SELECT COUNT(*) AS completed,COALESCE(SUM(subtotal),0) AS subtotal,COALESCE(SUM(commission),0) AS commission,COALESCE(SUM(shipping_fee),0) AS shipping_fee,COALESCE(SUM(courier_fee),0) AS courier_fee,COALESCE(SUM(platform_net),0) AS platform_net,COALESCE(SUM(seller_net),0) AS seller_net FROM market_orders WHERE status='completed' AND payment_status='paid'")});
 }
 fail(404,'Halaman tidak ditemukan.');
}
