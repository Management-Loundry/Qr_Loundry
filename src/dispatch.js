// V09 split legs and laundry workflows. Existing orders are never auto-enrolled.
const TABLES=['v09_laundry_config','v09_service_plans','v09_laundry_workflows','v09_jobs','v09_job_events'];
const TRIGGERS=['v09_workflow_guard','v09_workflow_sync','v09_legacy_status_guard','v09_job_guard','v09_job_event','v09_job_laundry_sync','v09_market_guard','v09_market_sync','v09_workflow_insert_guard','v09_job_created'];
export const v09Enabled=env=>env.MARKET_V09_ENABLED==='true';
const Q=(db,s,...a)=>db.prepare(s).bind(...a);
const one=(db,s,...a)=>Q(db,s,...a).first();
const all=async(db,s,...a)=>(await Q(db,s,...a).all()).results;
const J=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});
const fail=(status,message)=>{throw Object.assign(new Error(message),{v09Status:status});};
const statusError=e=>e?.v09Status?J({error:e.message},e.v09Status):/v09_(job_changed|workflow_changed|workflow_required|courier_inactive|courier_unavailable|market_not_ready)/.test(String(e))?J({error:'Status atau ketersediaan berubah. Muat ulang.'},409):/v09_custody/.test(String(e))?J({error:'Barang sudah dipegang kurir. Selesaikan penanganan serah terima terlebih dahulu.'},409):null;
const clean=(v,label,max,min=1)=>{if(typeof v!=='string')fail(400,label+' tidak valid.');v=v.trim();if(v.length<min||v.length>max||/[\u0000-\u001f\u007f]/.test(v))fail(400,label+' tidak valid.');return v;};
const int=(v,label,min,max)=>{if(!Number.isSafeInteger(v)||v<min||v>max)fail(400,label+' tidak valid.');return v;};
const phone=v=>{const n=clean(v,'Telepon',24,6);if(!/^[+0-9 ()-]+$/.test(n)||n.replace(/\D/g,'').length<6)fail(400,'Nomor telepon tidak valid.');return n;};
const only=(b,keys)=>{if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).some(k=>!keys.includes(k)))fail(400,'Data tidak valid.');};
async function body(req){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')||''))fail(415,'Gunakan JSON.');
 if(!req.body||Number(req.headers.get('content-length')||0)>16384)fail(413,'Data terlalu besar atau kosong.');
 const reader=req.body.getReader(),chunks=[];let n=0;try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>16384){await reader.cancel();fail(413,'Data terlalu besar.');}chunks.push(value);}}finally{reader.releaseLock();}
 const bytes=new Uint8Array(n);let at=0;for(const c of chunks){bytes.set(c,at);at+=c.length;}
 try{return JSON.parse(new TextDecoder().decode(bytes));}catch{fail(400,'JSON tidak valid.');}
}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const processSteps=['Dicuci','Dikeringkan','Disetrika'];
const preset={wet:['Dicuci'],dry:['Dicuci','Dikeringkan'],iron:['Disetrika'],wash_iron:processSteps};
export function inferPlan(name){
 const n=String(name||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
 if(n==='cuci basah')return 'wet';
 if(['cuci setrika','cuci kering setrika','cuci dan setrika'].includes(n))return 'wash_iron';
 if(n==='cuci kering')return 'dry';
 if(['setrika','setrika saja'].includes(n))return 'iron';
 return null;
}
const configuredPlan=(service,stored)=>stored?{plan:stored.plan,steps:JSON.parse(stored.steps),revision:stored.revision,source:'owner'}:inferPlan(service.name)?{plan:inferPlan(service.name),steps:preset[inferPlan(service.name)],revision:0,source:'name'}:{plan:null,steps:[],revision:0,source:'unmapped'};
async function config(db){return one(db,'SELECT * FROM v09_laundry_config WHERE id=1');}
const pubConfig=c=>c?{outlet_name:c.outlet_name,address:c.address,region:c.region,pickup_fee:c.pickup_fee,delivery_fee:c.delivery_fee,revision:c.revision}:null;
async function plans(db,services){
 const stored=await all(db,'SELECT * FROM v09_service_plans');
 return services.map(s=>({...s,v09_plan:configuredPlan(s,stored.find(p=>p.service_id===s.id))}));
}
export async function shopV09(env,services){
 if(!v09Enabled(env))return null;
 const c=await config(env.DB);
 return {enabled:true,ready:!!c,config:pubConfig(c),plans:(await plans(env.DB,services)).map(s=>({id:s.id,...s.v09_plan}))};
}
export async function requiresV09Order(env){return v09Enabled(env)&&!!await config(env.DB);}
export function workflowSelect(env){
 if(!v09Enabled(env))return '';
 return ",(SELECT json_object('steps',json(w.steps),'step_index',w.step_index,'pickup',w.pickup,'delivery',w.delivery,'cancelled',w.cancelled,'revision',w.revision,'outlet_name',w.outlet_name,'outlet_address',w.outlet_address,'pickup_fee',w.pickup_fee,'delivery_fee',w.delivery_fee) FROM v09_laundry_workflows w WHERE w.code=orders.code) AS workflow_json";
}
export function shapeWorkflow(row,publicView=false){
 const {workflow_json,...rest}=row;
 if(workflow_json){const workflow=JSON.parse(workflow_json);return {...rest,workflow,...(publicView?{name:undefined,note:undefined,phone:undefined,address:undefined}:{})};}return rest;
}
export function orderDispatchSelect(env){
 return v09Enabled(env)?",(SELECT json_object('state',state,'delivered_at',delivered_at) FROM v09_jobs WHERE kind='marketplace' AND order_ref=market_orders.id AND leg='delivery') AS dispatch_json":'';
}
function jobInsert(db,j,now){
 const record={id:crypto.randomUUID(),kind:j.kind,order_ref:j.order_ref,leg:j.leg,store_id:j.store_id||null,region:j.region,
 from_name:j.from_name,from_address:j.from_address,from_phone:j.from_phone,to_name:j.to_name,to_address:j.to_address,to_phone:j.to_phone,
 courier_fee:j.courier_fee,shipping_fee:j.shipping_fee,cod_due:j.cod_due||0,state:j.state,revision:1,mutation_id:crypto.randomUUID(),actor_role:'system',actor_id:j.kind,created_at:now,updated_at:now};
 const keys=Object.keys(record);
 return Q(db,'INSERT INTO v09_jobs('+keys.join(',')+') VALUES('+keys.map(()=>'?').join(',')+')',...Object.values(record));
}
export async function marketplaceJob(env,header,q,now){
 if(!v09Enabled(env)||header.fulfillment!=='delivery')return [];
 const store=await one(env.DB,'SELECT name,address,phone,region FROM market_stores WHERE id=?',header.store_id);
 if(!store)fail(409,'Toko tidak tersedia.');
 return [jobInsert(env.DB,{kind:'marketplace',order_ref:header.id,leg:'delivery',store_id:header.store_id,region:store.region,from_name:store.name,from_address:store.address,from_phone:store.phone,to_name:header.buyer_name,to_address:header.address,to_phone:header.buyer_phone,courier_fee:header.courier_fee,shipping_fee:header.shipping_fee,cod_due:header.total,state:'waiting'},now)];
}
export function dispatchOrderError(e){
 return /v09_delivery_required/.test(String(e))?'Pesanan harus diterima pelanggan melalui kurir sebelum diselesaikan.':/v09_custody/.test(String(e))?'Barang sudah dipegang kurir atau sudah diterima. Pembatalan otomatis tidak diizinkan.':e?.v09Status?e.message:null;
}
export async function laundryOrder(req,env,b,ctx,notify){
 if(!v09Enabled(env))return J({error:'Fitur alur laundry baru belum aktif. Muat ulang halaman.'},503);
 const db=env.DB;
 try{
  only(b,['name','phone','address','note','items','pickup','delivery','request_id','config_revision','quote_total']);
  if(typeof b.pickup!=='boolean'||typeof b.delivery!=='boolean'||!uuid.test(b.request_id||'')||!Array.isArray(b.items)||!b.items.length||b.items.length>20)fail(400,'Lengkapi pesanan dan metode antar/ambil.');
  const name=clean(b.name,'Nama',80),contact=phone(b.phone),address=b.pickup||b.delivery?clean(b.address,'Alamat',300,5):clean(b.address||'','Alamat',300,0),note=clean(b.note||'','Catatan',300,0);
  const requestItems=b.items.map(i=>{only(i,['id','qty']);const id=int(i.id,'Layanan',1,2147483647);if(typeof i.qty!=='number'||!Number.isFinite(i.qty)||i.qty<=0||i.qty>1000||Math.abs(i.qty*100-Math.round(i.qty*100))>0.00001)fail(400,'Jumlah layanan tidak valid.');return {id,qty:i.qty};}).sort((a,b)=>a.id-b.id);
  if(new Set(requestItems.map(i=>i.id)).size!==requestItems.length)fail(400,'Layanan duplikat.');
  const reqHash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify({name,contact,address,note,requestItems,pickup:b.pickup,delivery:b.delivery,config_revision:b.config_revision,quote_total:b.quote_total})))),x=>x.toString(16).padStart(2,'0')).join('');
  const prior=()=>one(db,'SELECT code,request_hash FROM v09_laundry_workflows WHERE request_id=?',b.request_id);
  const replay=p=>p.request_hash===reqHash?J({code:p.code,replayed:true}):J({error:'Kunci pesanan sudah digunakan.'},409);
  const old=await prior();if(old)return replay(old);
  const c=await config(db);if(!c)fail(409,'Alamat dan tarif outlet belum diatur.');
  if(int(b.config_revision,'Revisi tarif',1,1e9)!==c.revision)fail(409,'Tarif berubah. Muat ulang halaman.');
  const sv=await plans(db,await all(db,'SELECT * FROM services WHERE active=1'));
  const items=requestItems.map(i=>{const s=sv.find(s=>s.id===i.id);if(!s||!s.v09_plan.plan)fail(409,'Layanan tidak tersedia atau proses belum diatur Owner.');if(!Number.isSafeInteger(s.price)||s.price<0||s.price>100000000)fail(409,'Harga layanan tidak valid.');return {name:s.name,price:s.price,unit:s.unit,qty:i.qty,service_id:s.id,plan_revision:s.v09_plan.revision,steps:s.v09_plan.steps};});
  const sub=Math.round(items.reduce((s,i)=>s+i.price*i.qty,0)),free=Number((await one(db,"SELECT v FROM settings WHERE k='free_min'"))?.v||0);
  const waived=Number.isFinite(free)&&free>0&&sub>=free,pick=b.pickup&&!waived?c.pickup_fee:0,del=b.delivery&&!waived?c.delivery_fee:0,total=sub+pick+del;
  if(!Number.isSafeInteger(total)||b.quote_total!==total)fail(409,'Harga atau tarif berubah. Muat ulang dan periksa total lagi.');
  const steps=['Baru',...(b.pickup?['Dijemput']:[]),'Diterima',...processSteps.filter(s=>items.some(i=>i.steps.includes(s))),'Siap',...(b.delivery?['Diantar']:[]),'Selesai'];
  const code=crypto.randomUUID().replace(/-/g,'').slice(0,16).toUpperCase(),now=Date.now();
  const w={code,request_id:b.request_id,request_hash:reqHash,steps:JSON.stringify(steps),step_index:0,pickup:Number(b.pickup),delivery:Number(b.delivery),cancelled:0,outlet_name:c.outlet_name,outlet_address:c.address,outlet_region:c.region,outlet_phone:c.phone,pickup_fee:pick,delivery_fee:del,pickup_courier_fee:b.pickup?c.pickup_courier_fee:0,delivery_courier_fee:b.delivery?c.delivery_courier_fee:0,config_revision:c.revision,revision:1,updated_at:now};
  const base={kind:'laundry',order_ref:code,region:c.region};
  const job1={...base,leg:'pickup',from_name:name,from_address:address,from_phone:contact,to_name:c.outlet_name,to_address:c.address,to_phone:c.phone,courier_fee:w.pickup_courier_fee,shipping_fee:pick,state:'open'};
  const job2={...base,leg:'delivery',from_name:c.outlet_name,from_address:c.address,from_phone:c.phone,to_name:name,to_address:address,to_phone:contact,courier_fee:w.delivery_courier_fee,shipping_fee:del,state:'waiting'};
  const keys=Object.keys(w);
  try{await db.batch([Q(db,'INSERT INTO orders(code,name,phone,address,note,items,total,status,history,created,fee) VALUES(?,?,?,?,?,?,?,?,?,?,?)',code,name,contact,address,note,JSON.stringify(items),total,'Baru',JSON.stringify([{s:'Baru',t:now}]),now,pick+del),Q(db,'INSERT INTO v09_laundry_workflows('+keys.join(',')+') VALUES('+keys.map(()=>'?').join(',')+')',...Object.values(w)),...(b.pickup?[jobInsert(db,job1,now)]:[]),...(b.delivery?[jobInsert(db,job2,now)]:[])]);}
  catch(e){const prev=await prior();if(prev)return replay(prev);throw e;}
  if(notify)ctx.waitUntil(notify(code,name,total));
  return J({code},201);
 }catch(e){const response=statusError(e);if(response)return response;throw e;}
}
async function workflowTransition(db,w,user,b){
 only(b,['status','revision']);
 const rev=int(b.revision,'Revisi',1,1e9),steps=JSON.parse(w.steps),current=steps[w.step_index],next=steps[w.step_index+1];
 if(w.cancelled||current==='Selesai'||w.revision!==rev)fail(409,'Pesanan telah berubah. Muat ulang.');
 if(b.status==='Dibatalkan'){
   if(user.role!=='owner')fail(403,'Hanya Owner dapat membatalkan.');
   // Do not cancel once laundry has been physically received, or after pickup;
   // resolve offline so ownership and the physical handoff remain auditable.
   if(current!=='Baru')fail(409,'Pesanan sudah diproses. Hubungi pengelola untuk penyelesaian manual.');
 }else{
   if(b.status!==next)fail(409,'Ikuti tahapan layanan berurutan.');
   if((w.pickup&&(next==='Dijemput'||next==='Diterima'))||(w.delivery&&(next==='Diantar'||next==='Selesai')))fail(409,'Tahap ini dicatat oleh kurir saat serah terima.');
 }
 const result=await Q(db,'UPDATE v09_laundry_workflows SET step_index=?,cancelled=?,revision=revision+1,updated_at=? WHERE code=? AND revision=? AND cancelled=0 RETURNING code',b.status==='Dibatalkan'?w.step_index:w.step_index+1,b.status==='Dibatalkan'?1:0,Date.now(),w.code,rev).first();
 if(!result)fail(409,'Pesanan berubah. Muat ulang.');return J({ok:true});
}
// Managed status/delete stays guarded even when feature flag is turned off.
// The new DB trigger also rejects legacy writes that would skip a step.
export async function managedLaundry(req,env,user,code,action){
 if(!v09Enabled(env))return null;
 try{
  const w=await one(env.DB,'SELECT * FROM v09_laundry_workflows WHERE code=?',code);if(!w)return null;
  if(action==='delete')return J({error:'Pesanan alur V09 tidak dihapus. Gunakan pembatalan sebelum diproses.'},409);
  return await workflowTransition(env.DB,w,user,await body(req));
 }catch(e){const res=statusError(e);if(res)return res;throw e;}
}
export async function laundryAdmin(req,env,user,path){
 const db=env.DB,method=req.method;
 if(!v09Enabled(env))return J({error:'V09 belum aktif.'},503);
 try{
   if(path==='/api/admin/v09/config'){
    if(user.role!=='owner')fail(403,'Hanya Owner dapat mengubah pengaturan.');
    if(method==='GET')return J({config:await config(db),services:await plans(db,await all(db,'SELECT * FROM services ORDER BY name'))});
    if(method==='PUT'){
      const b=await body(req);only(b,['outlet_name','address','region','phone','pickup_fee','delivery_fee','pickup_courier_fee','delivery_courier_fee','revision']);
      const p={outlet_name:clean(b.outlet_name,'Nama outlet',100),address:clean(b.address,'Alamat outlet',300,5),region:clean(b.region,'Wilayah',120),phone:phone(b.phone),pickup_fee:int(b.pickup_fee,'Ongkir jemput',0,100000000),delivery_fee:int(b.delivery_fee,'Ongkir antar',0,100000000)};
      p.pickup_courier_fee=int(b.pickup_courier_fee,'Jasa kurir jemput',0,p.pickup_fee);p.delivery_courier_fee=int(b.delivery_courier_fee,'Jasa kurir antar',0,p.delivery_fee);
      const r=int(b.revision,'Revisi',0,1e9),old=await config(db),now=Date.now();
      if((old?.revision||0)!==r)fail(409,'Pengaturan berubah. Muat ulang.');
      let saved;
      if(old)saved=await Q(db,'UPDATE v09_laundry_config SET outlet_name=?,address=?,region=?,phone=?,pickup_fee=?,delivery_fee=?,pickup_courier_fee=?,delivery_courier_fee=?,revision=revision+1,updated_at=? WHERE id=1 AND revision=? RETURNING id',...Object.values(p),now,r).first();
      else saved=await Q(db,'INSERT OR IGNORE INTO v09_laundry_config(id,outlet_name,address,region,phone,pickup_fee,delivery_fee,pickup_courier_fee,delivery_courier_fee,revision,updated_at) VALUES(1,?,?,?,?,?,?,?,?,1,?) RETURNING id',...Object.values(p),now).first();
      if(!saved)fail(409,'Pengaturan berubah. Muat ulang.');return J({ok:true});
    }
   }
   const m=/^\/api\/admin\/v09\/service\/(\d+)$/.exec(path);
   if(m&&method==='PUT'){
     if(user.role!=='owner')fail(403,'Hanya Owner dapat mengatur proses.');
     const b=await body(req);only(b,['plan','steps','revision']);const id=Number(m[1]),rev=int(b.revision,'Revisi',0,1e9);
     if(!await one(db,'SELECT id FROM services WHERE id=?',id))fail(404,'Layanan tidak ditemukan.');
     const steps=b.plan==='custom'?(Array.isArray(b.steps)&&b.steps.length>0&&b.steps.length<=3&&b.steps.every(s=>processSteps.includes(s))&&new Set(b.steps).size===b.steps.length?processSteps.filter(s=>b.steps.includes(s)):null):preset[b.plan];
     if(!steps)fail(400,'Tahapan layanan tidak valid.');
     const old=await one(db,'SELECT revision FROM v09_service_plans WHERE service_id=?',id);if((old?.revision||0)!==rev)fail(409,'Pengaturan berubah.');
     const saved=old?await Q(db,'UPDATE v09_service_plans SET plan=?,steps=?,revision=revision+1,updated_at=? WHERE service_id=? AND revision=? RETURNING service_id',b.plan,JSON.stringify(steps),Date.now(),id,rev).first():await Q(db,'INSERT OR IGNORE INTO v09_service_plans(service_id,plan,steps,revision,updated_at) VALUES(?,?,?,1,?) RETURNING service_id',id,b.plan,JSON.stringify(steps),Date.now()).first();
     if(!saved)fail(409,'Pengaturan berubah.');return J({ok:true});
   }
   return J({error:'Halaman tidak ditemukan.'},404);
 }catch(e){const response=statusError(e);if(response)return response;throw e;}
}
const safeJobCols='id,kind,leg,region,courier_fee,shipping_fee,state,revision,created_at,updated_at';
const privateJobCols=safeJobCols+',order_ref,store_id,from_name,from_address,from_phone,to_name,to_address,to_phone,cod_due,courier_id,collected_at,delivered_at,recipient,proof_note,cod_received,event_note';
export async function dispatch(req,env,h){
 const db=env.DB,path=new URL(req.url).pathname.slice('/api/market/v09'.length),method=req.method,url=new URL(req.url);
 try{
  if(path==='/health'&&method==='GET'){
   const meta=await all(db,"SELECT name,type FROM sqlite_master WHERE type IN ('table','trigger')"),schema=TABLES.every(n=>meta.some(x=>x.name===n&&x.type==='table'))&&TRIGGERS.every(n=>meta.some(x=>x.name===n&&x.type==='trigger'));
   return J({ok:v09Enabled(env)&&schema,enabled:v09Enabled(env),schema,assignment:'self',laundry_configured:schema?!!await config(db):false},v09Enabled(env)&&schema?200:503);
  }
  if(!v09Enabled(env))fail(503,'V09 belum aktif.');
  const a=await h.auth(req,db,h.key,env);
  const offset=int(Number(url.searchParams.get('offset')||0),'Offset',0,100000);
  const active=async()=>{if(a.role!=='courier'||a.status!=='active')fail(403,'Hanya kurir aktif.');const p=await one(db,'SELECT name,region,available FROM market_couriers WHERE account_id=?',a.id);if(!p)fail(403,'Profil kurir belum tersedia.');return p;};
  const cas=async(j,b,patch,extraSQL='',extra=[])=>{
    if(int(b.revision,'Revisi',1,1e9)!==j.revision)fail(409,'Tugas berubah. Muat ulang.');
    const values={...patch,revision:j.revision+1,mutation_id:crypto.randomUUID(),actor_role:a.role,actor_id:a.id,updated_at:Date.now()};
    const args=Object.values(values);
    const r=await Q(db,'UPDATE v09_jobs SET '+Object.keys(values).map(k=>k+'=?').join(',')+' WHERE id=? AND revision=? AND state=? '+extraSQL+' RETURNING id',...args,j.id,j.revision,j.state,...extra).first();
    if(!r)fail(409,'Tugas sudah diambil atau status berubah. Muat ulang.');return J({ok:true});
  };
  if(path==='/courier/available'&&method==='GET'){
    const p=await active();
    const items=p.available?await all(db,'SELECT '+safeJobCols+' FROM v09_jobs WHERE state=\'open\' AND lower(trim(region))=lower(trim(?)) ORDER BY created_at,id LIMIT 30 OFFSET ?',p.region,offset):[];
    return J({items,offset,available:!!p.available,region:p.region});
  }
  if(path==='/courier/jobs'&&method==='GET'){
    await active();const items=await all(db,'SELECT '+privateJobCols+' FROM v09_jobs WHERE courier_id=? ORDER BY CASE WHEN state IN (\'assigned\',\'collected\',\'problem\') THEN 0 ELSE 1 END,updated_at DESC,id LIMIT 30 OFFSET ?',a.id,offset);for(const j of items)if(['delivered','cancelled'].includes(j.state))for(const k of ['from_name','from_address','from_phone','to_name','to_address','to_phone'])delete j[k];return J({items,offset});
  }
  let m=/^\/courier\/jobs\/([0-9a-f-]{36})\/(claim|release|collect|deliver|problem|resume)$/.exec(path);
  if(m&&method==='POST'){
    const p=await active(),id=m[1],action=m[2],b=await body(req),j=await one(db,'SELECT * FROM v09_jobs WHERE id=?',id);
    const current=" AND EXISTS(SELECT 1 FROM market_accounts WHERE id=? AND role='courier' AND status='active' AND revision=?)";
    const args=[a.id,a.revision];
    if(!j)fail(404,'Tugas tidak ditemukan.');
    if(action==='claim'){
      only(b,['revision']);if(j.state!=='open'||!p.available||j.region.trim().toLowerCase()!==p.region.trim().toLowerCase())fail(409,'Tugas tidak tersedia di wilayah Anda.');
      return await cas(j,b,{state:'assigned',courier_id:a.id,event_note:'Kurir mengambil tugas'},current+" AND EXISTS(SELECT 1 FROM market_couriers WHERE account_id=? AND available=1 AND lower(trim(region))=lower(trim(v09_jobs.region)))",[...args,a.id]);
    }
    if(j.courier_id!==a.id)fail(404,'Tugas tidak ditemukan.');
    if(action==='release'){
      only(b,['revision','note']);if(j.state!=='assigned')fail(409,'Barang telah diambil. Tugas tidak bisa dilepas.');
      return await cas(j,b,{state:'open',courier_id:null,event_note:clean(b.note,'Alasan',200,3)},current,args);
    }
    if(action==='collect'){
      only(b,['revision']);if(j.state!=='assigned')fail(409,'Tugas belum siap diambil.');
      return await cas(j,b,{state:'collected',collected_at:Date.now(),event_note:'Barang diambil'},current,args);
    }
    if(action==='deliver'){
      only(b,['revision','recipient','note','cod_received']);if(j.state!=='collected')fail(409,'Barang belum diambil atau ada kendala.');
      if(j.kind==='marketplace'&&b.cod_received!==true)fail(400,'Konfirmasi uang COD diterima terlebih dahulu.');
      return await cas(j,b,{state:'delivered',delivered_at:Date.now(),recipient:clean(b.recipient,'Nama penerima',100,2),proof_note:clean(b.note||'','Catatan',300,0),cod_received:j.kind==='marketplace'?1:0,event_note:'Serah terima tercatat'},current,args);
    }
    if(action==='problem'){
      only(b,['revision','note']);if(j.state!=='collected')fail(409,'Belum ada barang dalam penguasaan kurir.');
      return await cas(j,b,{state:'problem',event_note:clean(b.note,'Kendala',300,3)},current,args);
    }
    if(action==='resume'){
      only(b,['revision','note']);if(j.state!=='problem')fail(409,'Tidak ada kendala aktif.');
      return await cas(j,b,{state:'collected',event_note:clean(b.note,'Penyelesaian kendala',300,3)},current,args);
    }
  }
  if(path==='/admin/jobs'&&method==='GET'){
    h.requireRole(a,'superadmin');
    return J({items:await all(db,'SELECT '+privateJobCols+', (SELECT name FROM market_couriers WHERE account_id=v09_jobs.courier_id) AS courier_name FROM v09_jobs ORDER BY CASE WHEN state=\'problem\' THEN 0 WHEN state IN (\'open\',\'assigned\',\'collected\') THEN 1 WHEN state=\'waiting\' THEN 2 ELSE 3 END,updated_at DESC,id LIMIT 30 OFFSET ?',offset),offset});
  }
  m=/^\/admin\/jobs\/([0-9a-f-]{36})\/release$/.exec(path);
  if(m&&method==='POST'){
    h.requireRole(a,'superadmin');const j=await one(db,'SELECT * FROM v09_jobs WHERE id=?',m[1]);if(!j)fail(404,'Tugas tidak ditemukan.');
    const b=await body(req);only(b,['revision','note']);if(j.state!=='assigned')fail(409,'Hanya tugas yang barangnya belum diambil dapat dibuka ulang.');
    return await cas(j,b,{state:'open',courier_id:null,event_note:clean(b.note,'Alasan',300,3)});
  }
  fail(404,'Halaman tidak ditemukan.');
 }catch(e){const response=statusError(e);if(response)return response;if(e?.status)return J({error:e.message},e.status);console.error('dispatch',e?.name);return J({error:'Terjadi kesalahan server kurir.'},500);}
}
