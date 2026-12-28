// V11: COD accounting (read-only) plus isolated Midtrans Sandbox.
const prefix='/api/market/v11';
const snap='https://app.sandbox.midtrans.com';
const core='https://api.sandbox.midtrans.com';
const enc=new TextEncoder();
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const keyReady=e=>typeof e.MIDTRANS_SANDBOX_SERVER_KEY==='string'&&/^SB-Mid-server-[A-Za-z0-9_.-]{8,}$/.test(e.MIDTRANS_SANDBOX_SERVER_KEY)&&typeof e.MIDTRANS_SANDBOX_SIGNATURE_SECRET_KEY==='string'&&e.MIDTRANS_SANDBOX_SIGNATURE_SECRET_KEY.length>=16&&e.MIDTRANS_SANDBOX_SIGNATURE_SECRET_KEY.length<=512&&e.MIDTRANS_SANDBOX_SIGNATURE_SECRET_KEY!==e.MIDTRANS_SANDBOX_SERVER_KEY;
const paymentCols='id,request_id,provider_order_id,amount,state,provider_status,transaction_id,redirect_url,revision,created_at,updated_at';
// Only a safe, fixed category/HTTP status can reach the authenticated administrator.
class GatewayError extends Error {constructor(code){super('Midtrans gateway error');this.code=code;}}
const diagnostic=e=>e instanceof GatewayError?e.code:'respons tidak valid';
function networkDiagnostic(e,aborted){
 // Do not return exceptions, URLs, request headers or arbitrary provider text.
 const hint=String(e?.name||'')+' '+String(e?.message||'')+' '+String(e?.cause?.code||'');
 if(aborted||/TimeoutError|AbortError|timed? ?out|ETIMEDOUT/i.test(hint))return 'waktu tunggu habis';
 if(/ENOTFOUND|EAI_AGAIN|DNS|resolve host|name resolution/i.test(hint))return 'DNS gagal';
 if(/certificate|TLS|SSL|CERT_/i.test(hint))return 'TLS gagal';
 if(/ECONNREFUSED|ECONNRESET|connection refused|connection reset/i.test(hint))return 'koneksi terputus';
 if(/not implemented|not supported|not a function|unavailable in this runtime/i.test(hint))return 'runtime jaringan tidak mendukung';
 if(/blocked|denied|not allowed|disallowed|restricted/i.test(hint))return 'akses jaringan ditolak';
 if(/redirect/i.test(hint))return 'redirect ditolak';
 return 'koneksi gagal';
}
async function gateway(env,url,opts={}) {
 // Keep the authorization scoped to an exact Sandbox origin, never follow redirects.
 const target=new URL(url);
 if(![snap,core].includes(target.origin)||target.username||target.password)throw new GatewayError('tujuan tidak valid');
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
 try{
  const r=await fetch(url,{...opts,redirect:'manual',signal:controller.signal,headers:{accept:'application/json','content-type':'application/json',authorization:'Basic '+btoa(env.MIDTRANS_SANDBOX_SERVER_KEY+':')}});
  if(!r.ok)throw new GatewayError('HTTP '+r.status);
  const raw=await r.text();if(raw.length>65536)throw new GatewayError('respons tidak valid');
  let data;try{data=JSON.parse(raw);}catch{throw new GatewayError('respons tidak valid');}
  if(!data||typeof data!=='object'||Array.isArray(data))throw new GatewayError('respons tidak valid');
  if(!data.transaction_status&&typeof data.status_code==='string'&&/^[45][0-9]{2}$/.test(data.status_code))throw new GatewayError('API '+data.status_code);
  return data;
 }catch(e){if(e instanceof GatewayError)throw e;throw new GatewayError(networkDiagnostic(e,controller.signal.aborted));}
 finally{clearTimeout(timer);}
}
function redirectUrl(s) {
 if(typeof s!=='string'||s.length>1500)return null;
 try{const u=new URL(s);return u.origin===snap&&!u.username&&!u.password&&u.pathname.startsWith('/snap/')?u.href:null;}catch{return null;}
}
const exactAmount=(a,n)=>typeof a==='string'&&/^\d{1,12}(?:\.00)?$/.test(a)&&Number(a)===n;
function normalize(p) {
 const s=p.transaction_status.toLowerCase();
 if(s==='settlement')return p.status_code==='200'&&p.fraud_status==='accept'?'paid':'review';
 if(s==='capture')return p.status_code==='200'&&p.fraud_status==='accept'?'captured':'review';
 if(s==='pending'||s==='authorize')return 'pending';
 if(s==='deny'||s==='failure')return 'failed';
 if(s==='expire')return 'expired';
 if(s==='cancel')return 'cancelled';
 if(s==='refund'||s==='partial_refund'||s==='chargeback'||s==='partial_chargeback')return 'refund';
 return 'review';
}
function nextState(old,next) {
 // A delayed pending/failed callback cannot downgrade a settled transaction.
 // Only verified refunds/chargebacks can supersede payment.
 if(old==='refund')return 'refund';
 if(old==='paid'&&next!=='refund')return 'paid';
 if(old==='captured'&&['pending','review'].includes(next))return 'captured';
 if(['failed','expired','cancelled'].includes(old)&&['pending','review'].includes(next))return old;
 return next;
}
export async function finance(req,env,h) {
 const {json,fail,body,only,str,integer,select,rows,stmt,auth,requireRole,key,limit,hex,eq}=h;
 const db=env.DB,url=new URL(req.url),path=url.pathname.slice(prefix.length),method=req.method;
 const enabled=env.MARKET_V11_ENABLED==='true';
 const schema=await select(db,"SELECT count(*) AS n FROM sqlite_master WHERE name IN ('v11_sandbox_payments','v11_seller_entries','v11_courier_entries')").then(r=>r.n===3).catch(()=>false);
 if(path==='/health'&&method==='GET')return json({ok:enabled&&schema,enabled,schema,mode:'sandbox',cod:true,payout:'planning_only',sandbox_configured:keyReady(env)},enabled&&schema?200:503);
 if(!enabled||!schema)fail(503,'V11 belum aktif.');
 const getPayment=id=>select(db,'SELECT '+paymentCols+' FROM v11_sandbox_payments WHERE id=?',id);
 const checkKeys=()=>{if(!keyReady(env))fail(503,'Kunci Midtrans Sandbox belum dikonfigurasi.');};
 async function refresh(id,notificationTransactionId,adminDiagnostic=false) {
  checkKeys();
  for(let i=0;i<3;i++){
   const row=await getPayment(id);if(!row)fail(404,'Pembayaran uji tidak ditemukan.');
   let p,lastError;
   const candidate=row.transaction_id||notificationTransactionId;
   try{p=await gateway(env,core+'/v2/'+encodeURIComponent(row.provider_order_id)+'/status');}
   catch(e){lastError=e;if(candidate&&/^[A-Za-z0-9_-]{1,100}$/.test(candidate)){try{p=await gateway(env,core+'/v2/'+encodeURIComponent(candidate)+'/status');}catch(e2){lastError=e2;}}}
   if(!p)fail(502,adminDiagnostic?'Status Midtrans belum tersedia ('+diagnostic(lastError)+').':'Status Midtrans belum tersedia. Coba lagi setelah pembayaran uji.');
   if(p.order_id!==row.provider_order_id||!exactAmount(p.gross_amount,row.amount)||(p.currency!==undefined&&p.currency!=='IDR')||typeof p.transaction_status!=='string'||!/^[a-z_]{1,40}$/i.test(p.transaction_status)||typeof p.transaction_id!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(p.transaction_id))fail(502,'Status Midtrans tidak cocok dengan transaksi uji.');
   if(row.transaction_id&&row.transaction_id!==p.transaction_id)fail(409,'Identitas transaksi berubah. Periksa dashboard Midtrans.');
   const incoming=normalize(p),state=nextState(row.state,incoming);
   if(state!==incoming)return row;
   if(row.state===state&&row.provider_status===p.transaction_status&&row.transaction_id===p.transaction_id)return row;
   const updated=await stmt(db,'UPDATE v11_sandbox_payments SET state=?,provider_status=?,transaction_id=?,revision=revision+1,updated_at=? WHERE id=? AND revision=? RETURNING '+paymentCols,state,p.transaction_status,p.transaction_id,Date.now(),id,row.revision).first();
   if(updated)return updated;
  }
  fail(409,'Status sedang berubah. Muat ulang.');
 }
 if(path==='/webhook/midtrans'&&method==='POST'){
  checkKeys();
  const b=await body(req);
  if(typeof b.order_id!=='string'||!b.order_id.startsWith('QRTEST-')||!uuid.test(b.order_id.slice(7))||typeof b.status_code!=='string'||!/^\d{3}$/.test(b.status_code)||typeof b.gross_amount!=='string'||!/^\d{1,12}(?:\.00)?$/.test(b.gross_amount)||typeof b.signature_key!=='string'||! /^[0-9a-f]{128}$/i.test(b.signature_key))fail(400,'Notifikasi tidak valid.');
  const signature=hex(await crypto.subtle.digest('SHA-512',enc.encode(b.order_id+b.status_code+b.gross_amount+env.MIDTRANS_SANDBOX_SIGNATURE_SECRET_KEY)));
  if(!eq(signature,b.signature_key.toLowerCase()))fail(403,'Tanda tangan tidak valid.');
  await limit(db,key,req,'v11-webhook',120);
  const row=await getPayment(b.order_id.slice(7));
  if(!row||row.provider_order_id!==b.order_id)fail(404,'Pembayaran uji tidak ditemukan.');
  if(!exactAmount(b.gross_amount,row.amount))fail(400,'Jumlah pembayaran tidak cocok.');
  await refresh(row.id,typeof b.transaction_id==='string'?b.transaction_id:null);return json({ok:true});
 }
 const a=await auth(req,db,key,env);
 if(path==='/ledger'&&method==='GET'){
  if(a.role!=='superadmin'&&a.status!=='active')fail(403,'Akun belum aktif.');
  const kind=url.searchParams.get('kind')||(a.role==='courier'?'courier':'seller');
  if(!['seller','courier'].includes(kind))fail(400,'Jenis laporan tidak valid.');
  if(a.role!=='superadmin'&&a.role!==kind)fail(403,'Akses tidak diizinkan.');
  const offset=integer(Number(url.searchParams.get('offset')||0),'Halaman',0,100000);
  const table=kind==='seller'?'v11_seller_entries':'v11_courier_entries';
  const who=kind==='seller'?'owner_account_id':'courier_id';
  const where=a.role==='superadmin'?'':' WHERE '+who+'=?',args=a.role==='superadmin'?[]:[a.id];
  const cols=kind==='seller'?'subtotal,commission,shipping_fee,courier_fee,total,seller_net,platform_net,platform_due,unallocated_courier_fee':'courier_fee';
  const sums=cols.split(',').map(c=>'coalesce(sum('+c+'),0) AS '+c).join(',');
  const aggregate=kind==='seller'?sums:"coalesce(sum(CASE WHEN eligible=1 THEN courier_fee ELSE 0 END),0) AS accrued, coalesce(sum(CASE WHEN eligible=0 THEN courier_fee ELSE 0 END),0) AS awaiting_cod, coalesce(sum(CASE WHEN eligible=1 AND payer='owner_laundry' THEN courier_fee ELSE 0 END),0) AS laundry, coalesce(sum(CASE WHEN eligible=1 AND payer='marketplace' THEN courier_fee ELSE 0 END),0) AS marketplace";
  const summary=await select(db,'SELECT count(*) AS count,'+aggregate+' FROM '+table+where,...args);
  const items=await rows(db,'SELECT * FROM '+table+where+' ORDER BY recorded_at DESC,id LIMIT 30 OFFSET ?',...args,offset);
  return json({mode:'accrual_only',kind,summary,items,offset,limit:30,payout:'planning_only'});
 }
 requireRole(a,'superadmin');
 if(path==='/admin/sandbox'&&method==='GET'){
  const offset=integer(Number(url.searchParams.get('offset')||0),'Halaman',0,100000);
  return json({mode:'sandbox',configured:keyReady(env),items:await rows(db,'SELECT '+paymentCols+' FROM v11_sandbox_payments ORDER BY created_at DESC,id LIMIT 30 OFFSET ?',offset),total:(await select(db,'SELECT count(*) AS n FROM v11_sandbox_payments')).n,offset,limit:30});
 }
 if(path==='/admin/sandbox'&&method==='POST'){
  checkKeys();await limit(db,key,req,'v11-create',10);
  const b=await body(req);only(b,['amount','request_id']);
  const amount=integer(b.amount,'Nominal uji',1000,10000000),rid=str(b.request_id,'ID permintaan',36,36);
  if(!uuid.test(rid))fail(400,'ID permintaan tidak valid.');
  const old=await select(db,'SELECT '+paymentCols+' FROM v11_sandbox_payments WHERE request_id=?',rid);
  if(old){if(old.amount!==amount)fail(409,'Permintaan sudah digunakan.');return json({mode:'sandbox',payment:old});}
  const id=crypto.randomUUID(),order='QRTEST-'+id,now=Date.now();
  const inserted=await stmt(db,"INSERT INTO v11_sandbox_payments(id,request_id,provider_order_id,amount,state,created_at,updated_at) VALUES(?,?,?,?,'creating',?,?) ON CONFLICT(request_id) DO NOTHING RETURNING id",id,rid,order,amount,now,now).first();
  if(!inserted){const p=await select(db,'SELECT '+paymentCols+' FROM v11_sandbox_payments WHERE request_id=?',rid);if(p.amount!==amount)fail(409,'Permintaan sudah digunakan.');return json({mode:'sandbox',payment:p});}
  let redirect=null,reason=null;try{const p=await gateway(env,snap+'/snap/v1/transactions',{method:'POST',body:JSON.stringify({transaction_details:{order_id:order,gross_amount:amount}})});redirect=redirectUrl(p.redirect_url);if(!redirect)reason='URL checkout tidak valid';}catch(e){reason=diagnostic(e);/* An ambiguous network result must not trigger a second charge. */}
  await stmt(db,"UPDATE v11_sandbox_payments SET state=?,redirect_url=?,revision=revision+1,updated_at=? WHERE id=? AND state='creating'",redirect?'awaiting':'unknown',redirect,Date.now(),id).run();
  return json({mode:'sandbox',payment:await getPayment(id),...(reason?{diagnostic:reason}:{})},201);
 }
 const m=/^\/admin\/sandbox\/([^/]+)\/refresh$/.exec(path);
 if(m&&method==='POST'){
  if(!uuid.test(m[1]))fail(404,'Pembayaran uji tidak ditemukan.');
  await limit(db,key,req,'v11-refresh',60);
  return json({mode:'sandbox',payment:await refresh(m[1],null,true)});
 }
 fail(404,'Halaman tidak ditemukan.');
}
