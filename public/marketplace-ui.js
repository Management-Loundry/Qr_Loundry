import { financeUI } from './finance-ui.js';
import { dispatchUI } from './dispatch-ui.js?v=12.1';
import { commerceSeller } from './commerce-ui.js?v=12.2';
const role=document.body.dataset.marketRole;
const titles={superadmin:'Super Admin',seller:'Agen / Penjual',courier:'Kurir'};
const statusText={pending:'Menunggu persetujuan',active:'Aktif',suspended:'Ditangguhkan',rejected:'Ditolak'};
const modeText={commission:'Komisi saja',shipping:'Ongkir saja',combined:'Komisi + ongkir'};
const app=document.querySelector('#app'), notice=document.querySelector('#notice');
const key='qr-market-session-'+role;let token=sessionStorage.getItem(key)||'',user=null,section='overview',accountFilter='',offset=0,scope='global',busy=false;
let toastTimer,financeEnabled=false;
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
const add=(p,...children)=>{for(const c of children)if(c)p.append(c);return p;};
const h=(tag,text,cls)=>el(tag,cls,text);
const btn=(label,fn,cls='')=>{const b=el('button','btn '+cls,label);b.type='button';b.addEventListener('click',()=>run(fn,b));return b;};
function field(label,name,type='text',value='',attrs={}){const l=el('label','field'),i=el(type==='textarea'?'textarea':'input');if(type!=='textarea')i.type=type;i.name=name;i.value=value;Object.entries(attrs).forEach(([k,v])=>i.setAttribute(k,v));add(l,h('span',label),i);return l;}
function selectField(label,name,options,value){const l=el('label','field'),s=el('select');s.name=name;for(const [v,title] of options){const o=el('option',undefined,title);o.value=v;s.append(o);}s.value=value;return add(l,h('span',label),s);}
const formData=f=>Object.fromEntries(new FormData(f));
function submit(f,label,fn){const b=el('button','btn',label);b.type='submit';f.addEventListener('submit',e=>{e.preventDefault();run(()=>fn(formData(f)),b);});return add(f,b);}
function toast(text){notice.textContent=text;notice.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>notice.hidden=true,5000);}
async function api(path,method='GET',data){const headers={'content-type':'application/json'};if(token)headers.authorization='Bearer '+token;
  let response;try{response=await fetch('/api/market'+path,{method,headers,cache:'no-store',...(data===undefined?{}:{body:JSON.stringify(data)})});}catch{throw new Error('Koneksi terganggu. Coba lagi.');}
  let r;try{r=await response.json();}catch{throw new Error('Marketplace belum tersedia.');}
  if(!response.ok){if(response.status===401&&token&&path!=='/auth/login'){clearSession();showLogin();}throw new Error(r.error||'Permintaan gagal.');}return r;
}
function clearSession(){token='';user=null;sessionStorage.removeItem(key);}
async function run(fn,b){if(busy)return;busy=true;if(b)b.disabled=true;try{await fn();}catch(e){toast(e.message||'Terjadi kesalahan.');}finally{busy=false;if(b)b.disabled=false;}}
const brand=()=>{const n=el('div','brand'),img=el('img');img.src='/icon-192.png';img.alt='';return add(n,img,h('span','QR Laundry'))};
const badge=s=>el('span','badge '+s,statusText[s]||s);
const rp=n=>'Rp'+Number(n||0).toLocaleString('id-ID');
function showLogin(register=false){app.replaceChildren();const box=el('section','auth'),form=el('form');add(box,brand(),h('h1',register?'Daftar '+titles[role]:titles[role]),h('p',register?'Ajukan pendaftaran. Akun diperiksa oleh pengelola.':'Masuk dengan akun marketplace Anda.','muted'));
  if(!register){
    if(role==='superadmin')form.append(field('Username','username','text','superadmin',{required:'',readonly:''}));
    else form.append(field('Username','username','text','',{required:'',autocomplete:'username',maxlength:'32'}));
    form.append(field('Password','password','password','',{required:'',maxlength:role==='superadmin'?'200':'128',autocomplete:'current-password'}));
    submit(form,'Masuk',async b=>{const r=await api('/auth/login','POST',{...b,role});if(r.user.role!==role)throw new Error('Peran tidak cocok.');token=r.token;sessionStorage.setItem(key,token);user=r.user;section=role==='superadmin'||user.status==='active'?'overview':'profile';await render();});
  }else{
    add(form,field('Username','username','text','',{required:'',minlength:'3',maxlength:'32',autocomplete:'username'}),field('Password (minimal 12 karakter)','password','password','',{required:'',minlength:'12',maxlength:'128',autocomplete:'new-password'}),...profileFields(role,{}));
    submit(form,'Ajukan pendaftaran',async b=>{await api('/register/'+role,'POST',b);showLogin();toast('Pendaftaran diterima. Masuk untuk melihat status.');});
  }
  box.append(form);if(role!=='superadmin')box.append(add(el('div','switch'),btn(register?'Kembali ke login':'Daftar akun baru',()=>showLogin(!register),'secondary')));app.append(box);
}
function profileFields(r,p){let a=[field(r==='seller'?'Nama toko':'Nama lengkap','name','text',p.name||'',{required:'',maxlength:'100'}),field('Nomor telepon','phone','tel',p.phone||'',{required:'',maxlength:'24'}),field('Wilayah layanan / kota','region','text',p.region||'',{required:'',maxlength:'120'})];if(r==='seller')a.push(field('Alamat toko','address','textarea',p.address||'',{required:'',maxlength:'250'}),field('Deskripsi toko','description','textarea',p.description||'',{maxlength:'400'}));return a;}
const navIcons={overview:'⌂',seller:'▦',courier:'⇄','dispatch-admin':'→',fees:'%',audit:'◷','commerce-report':'▥',profile:'◎',products:'▦',orders:'≡','dispatch-available':'⊕','dispatch-mine':'⇄','finance-seller':'Rp','finance-courier':'Rp','finance-sandbox':'✓'};
const shortLabels={overview:'Beranda',seller:'Agen',courier:'Kurir','dispatch-admin':'Kirim',profile:role==='seller'?'Toko':'Profil',products:'Produk',orders:'Pesanan','dispatch-available':'Tersedia','dispatch-mine':'Tugas','commerce-report':'Laporan','finance-seller':'Keuangan','finance-courier':'Pendapatan'};
function icon(name){const n=h('span',navIcons[name]||'•','nav-icon');n.setAttribute('aria-hidden','true');return n;}
function navigate(s){section=s;offset=0;accountFilter='';if(s==='fees')scope='global';return render();}
function shell(){app.replaceChildren();const host=el('div','shell'),side=el('aside','side'),nav=el('nav','nav'),main=el('section','content');
  nav.setAttribute('aria-label','Semua menu');nav.id='role-navigation';side.append(brand(),h('p',titles[role],'role-caption'));
  const navigation=role==='superadmin'?[['overview','Ringkasan'],['seller','Agen & toko'],['courier','Kurir'],['dispatch-admin','Pengiriman'],['fees','Tarif'],['audit','Aktivitas'],['commerce-report','Laporan penjualan']]:[...(user.status==='active'?[['overview','Beranda']]:[]),['profile',role==='seller'?'Toko saya':'Profil saya'],...(role==='seller'&&user.status==='active'?[['products','Produk'],['orders','Pesanan'],['commerce-report','Laporan']]:[]),...(role==='courier'&&user.status==='active'?[['dispatch-available','Tugas tersedia'],['dispatch-mine','Tugas saya']]:[])];
  if(financeEnabled){if(role==='superadmin')navigation.push(['finance-seller','Keuangan marketplace'],['finance-courier','Pendapatan kurir'],['finance-sandbox','Pembayaran uji']);else if(user.status==='active')navigation.push([role==='seller'?'finance-seller':'finance-courier',role==='seller'?'Keuangan':'Pendapatan']);}
  function navButton(s,label){const b=el('button',s===section?'active':'');b.type='button';if(s===section)b.setAttribute('aria-current','page');add(b,icon(s),h('span',label));b.addEventListener('click',()=>run(()=>navigate(s),b));return b;}
  for(const [s,label] of navigation)nav.append(navButton(s,label));
  add(side,nav,btn('Keluar',async()=>{try{await api('/auth/logout','POST');}finally{clearSession();showLogin();}},'secondary logout'));
  const mobile=el('nav','mobile-nav');mobile.setAttribute('aria-label','Menu utama');const primary=role==='superadmin'?['overview','seller','dispatch-admin']:role==='seller'?['overview','products','orders','profile']:['overview','dispatch-available','dispatch-mine'];
  if(navigation.length<=4){for(const [s,label] of navigation)mobile.append(navButton(s,shortLabels[s]||label));}
  else{for(const s of primary){const item=navigation.find(v=>v[0]===s);if(item)mobile.append(navButton(s,shortLabels[s]||item[1]));}
    const more=el('button',primary.includes(section)?'':'active');more.type='button';more.setAttribute('aria-expanded','false');more.setAttribute('aria-controls','role-navigation');add(more,h('span','⋯','nav-icon'),h('span','Menu'));more.onclick=()=>{const open=side.classList.toggle('menu-open');more.setAttribute('aria-expanded',String(open));};mobile.append(more);
  }
  add(host,side,main,mobile);app.append(host);return main;
}
function quickActions(main,items){const grid=el('div','action-grid');for(const [name,title,desc] of items){const b=el('button','action-card');b.type='button';add(b,icon(name),h('strong',title),h('small',desc));b.addEventListener('click',()=>run(()=>navigate(name),b));grid.append(b);}add(main,h('h2','Menu utama','section-title'),grid);}
function statusVisual(done,pending){const total=Number(done)+Number(pending), box=el('div','status-visual');
 if(!total)return empty('Belum ada transaksi untuk diringkas.');
 for(const [label,value] of [['Selesai',Number(done)],['Berjalan',Number(pending)]]){const progress=el('progress','status-progress');progress.max=total;progress.value=value;progress.setAttribute('aria-label',label);add(box,add(el('div','row between'),h('span',label),h('strong',String(value))),progress);}
 return box;
}
async function roleOverview(main){
 if(role==='seller'){
  top(main,'Beranda agen','Kelola penjualan dan produk toko Anda.');const {totals,pending}=await api('/v08/seller/report');
  add(main,add(el('div','metrics'),metric('Pesanan selesai',totals.completed,'COD tercatat'),metric('Pesanan berjalan',pending?.orders??0,'Belum selesai'),metric('Bagian toko',rp(totals.seller_net),'Dari transaksi selesai')));
  quickActions(main,[['orders','Pesanan','Terima dan siapkan barang'],['products','Produk','Atur harga, foto dan stok'],['commerce-report','Laporan','Pantau transaksi COD'],['profile','Toko saya','Profil dan tarif toko'],...(financeEnabled?[['finance-seller','Keuangan','Catatan pendapatan']]:[])]);
  main.append(panel('Status pesanan',statusVisual(totals.completed,pending?.orders??0)));
 }else{
  top(main,'Beranda kurir','Kelola kesiapan dan penjemputan atau pengantaran.');
  const profile=await api('/courier/profile');const p=profile.profile;
  const [available,mine]=await Promise.all([api('/v09/courier/available?offset=0'),api('/v09/courier/jobs?offset=0')]);
  const active=mine.items.filter(j=>['assigned','collected','problem'].includes(j.state)).length;
  add(main,add(el('div','metrics'),metric('Kesiapan',p.available?'Aktif':'Nonaktif',p.region),metric('Tugas tersedia',available.items.length+(available.items.length===30?'+':''),'Halaman pertama'),metric('Tugas berjalan',active+(mine.items.length===30?'+':''),'30 tugas terbaru')));
  main.append(panel('Ketersediaan',h('p',p.available?'Anda siap menerima tugas.':'Aktifkan jika siap mengambil tugas.','muted'),btn(p.available?'Jadikan tidak tersedia':'Jadikan tersedia',async()=>{await api('/courier/availability','POST',{available:!p.available});await render();})));
  quickActions(main,[['dispatch-available','Ambil tugas','Cari penjemputan atau pengantaran'],['dispatch-mine','Tugas saya','Lihat rute dan serah terima'],['profile','Profil','Wilayah dan informasi kurir'],...(financeEnabled?[['finance-courier','Pendapatan','Catatan imbalan tugas']]:[])]);
 }
}
const panel=(title,...content)=>add(el('section','panel'),h('h2',title),...content);
const metric=(title,n,caption)=>add(el('div','metric'),h('small',title),h('strong',String(n)),h('small',caption));
const empty=t=>el('div','empty',t);
function top(main,title,sub){add(main,add(el('header','top'),add(el('div'),h('h1',title),h('p',sub,'muted')),badge(user.status)));}
function feeDetails(f){if(!f)return empty('Tarif belum ditetapkan.');const s=el('div','summary');for(const [k,v] of [['Mode',modeText[f.mode]],['Komisi',(f.commission_bps/100).toLocaleString('id-ID')+'%'],['Ongkir pelanggan',rp(f.shipping_fee)],['Jasa kurir',rp(f.courier_fee)],['Margin ongkir',rp(f.shipping_fee-f.courier_fee)]])s.append(add(el('div'),h('span',k),h('strong',v)));return s;}
async function overview(main){const data=await api('/admin/overview');const count=(r,s)=>Number(data.counts.find(v=>v.role===r&&v.status===s)?.count||0);top(main,'Ringkasan marketplace','Pantau akun dan kesiapan toko.');
 add(main,add(el('div','metrics'),metric('Toko aktif',count('seller','active'),'Agen disetujui'),metric('Kurir tersedia',data.available,'Siap menerima tugas'),metric('Menunggu verifikasi',count('seller','pending')+count('courier','pending'),'Agen dan kurir')));
 const approve=panel('Persetujuan',add(el('div','row'),btn('Agen / toko ('+count('seller','pending')+')',async()=>{section='seller';accountFilter='pending';offset=0;await render();}),btn('Kurir ('+count('courier','pending')+')',async()=>{section='courier';accountFilter='pending';offset=0;await render();},'secondary')));
 const statuses=Object.entries(statusText).map(([key,label])=>[label,count('seller',key)+count('courier',key)]),sum=statuses.reduce((n,p)=>n+p[1],0),chart=el('div','status-visual');
 if(sum){for(const [label,value] of statuses){const p=el('progress','status-progress');p.max=sum;p.value=value;p.setAttribute('aria-label',label);add(chart,add(el('div','row between'),h('span',label),h('strong',String(value))),p);}}else chart.append(empty('Belum ada akun terdaftar.'));
 add(main,add(el('div','split dashboard-split'),panel('Status akun',chart),add(el('div'),approve,panel('Tarif umum',feeDetails(data.global_fee),btn('Atur tarif',async()=>{section='fees';scope='global';await render();},'secondary')))));
 quickActions(main,[['seller','Agen & toko','Verifikasi dan kelola toko'],['courier','Kurir','Verifikasi dan kesiapan'],['dispatch-admin','Pengiriman','Pantau status tugas'],['commerce-report','Laporan','Transaksi COD selesai'],['fees','Tarif','Komisi dan ongkir'],...(financeEnabled?[['finance-sandbox','Midtrans Sandbox','Pembayaran uji']]:[])]);
}
const transitions={pending:[['active','Setujui'],['rejected','Tolak']],active:[['suspended','Tangguhkan']],suspended:[['active','Aktifkan kembali'],['rejected','Tolak']],rejected:[['pending','Tinjau ulang']]};
async function accounts(main){const r=section, data=await api('/admin/accounts?role='+r+'&status='+encodeURIComponent(accountFilter)+'&offset='+offset+'&limit=30');
 top(main,r==='seller'?'Agen & toko':'Kurir','Periksa profil, kemudian setujui atau nonaktifkan akun.');const filter=selectField('Status','status',[['','Semua status'],...Object.entries(statusText)],accountFilter);
 filter.querySelector('select').addEventListener('change',e=>run(async()=>{accountFilter=e.target.value;offset=0;await render();}));const list=el('div','list');
 for(const a of data.items){const item=el('article','item'),actions=el('div','row');add(item,add(el('div','row between'),h('h3',a.name),badge(a.status)),h('p','@'+a.username+' · '+a.region),h('p',a.phone+(a.address?' · '+a.address:'')),a.description?h('p',a.description):null);
 for(const [s,label] of transitions[a.status])actions.append(btn(label,async()=>{if(!confirm(label+' akun '+a.name+'?'))return;await api('/admin/accounts/'+a.id+'/status','POST',{status:s,revision:a.revision});toast('Status diperbarui.');await render();},s==='active'?'':s==='rejected'||s==='suspended'?'danger':'secondary'));
 if(r==='seller')actions.append(btn('Tarif toko',async()=>{section='fees';scope=a.store_id;await render();},'secondary'));item.append(actions);list.append(item);}
 if(!data.items.length)list.append(empty('Belum ada akun pada filter ini.'));
 const pg=add(el('div','pager'),btn('Sebelumnya',async()=>{offset=Math.max(0,offset-30);await render();},'secondary'),h('span',data.total+' akun','muted'),btn('Berikutnya',async()=>{offset+=30;await render();},'secondary'));pg.firstChild.disabled=offset===0;pg.lastChild.disabled=offset+data.items.length>=data.total;
 main.append(panel(r==='seller'?'Daftar toko':'Daftar kurir',filter,list,pg));
}
async function fees(main){const r=await api('/admin/fees/'+scope), p=r.policy||r.inherited;top(main,scope==='global'?'Tarif marketplace':'Tarif khusus toko','Pengaturan untuk transaksi mendatang; tahap ini belum memproses pembayaran.');
 const f=el('form');const mode=selectField('Sumber pendapatan','mode',Object.entries(modeText),p?.mode||'commission');add(f,mode,add(el('div','fee-grid'),field('Komisi (%)','percent','number',p?p.commission_bps/100:'0',{min:'0',max:'100',step:'0.01',required:''}),field('Ongkir pelanggan (Rp)','shipping','number',p?.shipping_fee??0,{min:'0',max:'1000000000',step:'1',required:''}),field('Jasa kurir (Rp)','courier','number',p?.courier_fee??0,{min:'0',max:'1000000000',step:'1',required:''})));
 const inputs=()=>{const m=f.elements.mode.value;f.elements.percent.readOnly=m==='shipping';if(m==='shipping')f.elements.percent.value=0;f.elements.courier.readOnly=m==='commission';if(m==='commission')f.elements.courier.value=f.elements.shipping.value;};
 f.elements.mode.addEventListener('change',inputs);f.elements.shipping.addEventListener('input',inputs);inputs();
 submit(f,'Simpan tarif',async b=>{await api('/admin/fees/'+scope,'PUT',{mode:b.mode,commission_bps:Math.round(Number(b.percent)*100),shipping_fee:Number(b.shipping),courier_fee:Number(b.courier),revision:r.revision});toast('Tarif disimpan.');await render();});
 const actions=el('div','row');if(scope!=='global'){actions.append(btn('Tarif umum',async()=>{scope='global';await render();},'secondary'));if(r.policy)actions.append(btn('Gunakan tarif umum',async()=>{if(!confirm('Hapus tarif khusus toko dan gunakan tarif umum?'))return;await api('/admin/fees/'+scope,'DELETE',{revision:r.revision});toast('Tarif umum aktif untuk toko.');await render();},'secondary'));}
 const note=el('p','muted',r.policy?(scope==='global'?'Tarif umum sudah disimpan.':'Tarif khusus toko sudah disimpan.'):scope==='global'?'Tarif awal belum ditetapkan; isi dan simpan ketika siap.':'Toko mengikuti tarif umum sampai tarif khusus disimpan.');
 main.append(panel('Pengaturan tarif',note,f,actions));
 const quote=el('form'),out=el('div','summary');add(quote,field('Nilai barang (Rp)','subtotal','number','100000',{min:'0',max:'1000000000',step:'1',required:''}),selectField('Metode','pickup',[['false','Kurir'],['true','Ambil sendiri']],'false'));
 submit(quote,'Hitung simulasi',async b=>{const model=await api('/admin/quote','POST',{subtotal:Number(b.subtotal),pickup:b.pickup==='true',store_id:scope==='global'?null:scope});out.replaceChildren();for(const [key,label] of [['total','Total customer'],['seller_net','Pendapatan penjual'],['courier_fee','Jasa kurir'],['commission','Komisi'],['platform_net','Pendapatan platform']])out.append(add(el('div'),h('span',label),h('strong',rp(model.quote[key]))));});
 main.append(panel('Simulasi berdasarkan tarif tersimpan',quote,out));}
async function profileView(main){const isSeller=role==='seller', data=await api(isSeller?'/seller/store':'/courier/profile'), p=isSeller?data.store:data.profile;
 user.status=data.status;top(main,isSeller?'Toko saya':'Profil kurir',isSeller?'Pengaturan toko online Anda.':'Informasi kurir dan wilayah layanan.');
 main.append(el('div',data.status==='active'?'alert ok':'alert',data.status==='active'?'Akun sudah disetujui.':'Akun menunggu persetujuan Super Admin.'));
 const f=el('form');add(f,...profileFields(role,p));submit(f,'Simpan perubahan',async b=>{await api(isSeller?'/seller/stores/'+p.id:'/courier/profile','PATCH',b);toast('Profil tersimpan.');await render();});main.append(panel(isSeller?'Profil toko':'Data kurir',f));
 if(isSeller)main.append(panel('Tarif toko',feeDetails(data.fee)));
 else if(data.status==='active')main.append(panel('Ketersediaan',h('p',p.available?'Tersedia':'Tidak tersedia','status-line'),btn(p.available?'Jadikan tidak tersedia':'Jadikan tersedia',async()=>{await api('/courier/availability','POST',{available:!p.available});await render();})));
}
async function audit(main){top(main,'Riwayat aktivitas','Perubahan akun, profil, dan tarif.');const data=await api('/admin/audit'),list=el('div','list');
 const actions={register:'Pendaftaran','account.status':'Perubahan status akun','fee.save':'Tarif disimpan','fee.inherit':'Kembali ke tarif umum','store.update':'Profil toko diperbarui','courier.update':'Profil kurir diperbarui'};
 for(const a of data.items){let d={};try{d=JSON.parse(a.detail)}catch{}const detail=a.action==='account.status'?statusText[d.from]+' → '+statusText[d.to]:a.action==='fee.save'?(modeText[d.mode]||'Tarif')+' · '+d.commission_bps/100+'%':a.actor_role;list.append(add(el('div','item'),h('h3',actions[a.action]||a.action),h('p',new Date(a.created_at).toLocaleString('id-ID')+' · '+detail),h('p',a.target_type+' '+a.target_id)));}
 if(!data.items.length)list.append(empty('Belum ada aktivitas.'));main.append(panel('100 aktivitas terbaru',list));}
async function render(){if(!user){showLogin();return;}try{financeEnabled=(await api('/v11/health')).ok===true;}catch{financeEnabled=false;}if(!financeEnabled&&section.startsWith('finance-'))section=role==='superadmin'?'overview':'profile';if(role!=='superadmin'&&user.status!=='active')section='profile';const main=shell();if(section.startsWith('finance-'))return financeUI(main,section,{api,btn,field,submit,panel,top,toast,render,user,offset,setOffset:n=>offset=n});if(section.startsWith('dispatch-'))return dispatchUI(main,section,{api,btn,field,submit,panel,top,toast,render,offset,setOffset:n=>offset=n});if(['products','orders','commerce-report'].includes(section))return commerceSeller(main,section,{api,btn,field,selectField,submit,panel,top,toast,render,user,offset,setOffset:n=>offset=n,download:async(path)=>{const r=await fetch('/api/market'+path,{headers:{authorization:'Bearer '+token},cache:'no-store'});if(!r.ok)throw new Error('Foto tidak tersedia.');return r.blob();},upload:async(path,blob)=>{const r=await fetch('/api/market'+path,{method:'POST',headers:{authorization:'Bearer '+token,'content-type':blob.type},body:blob});if(!r.ok)throw new Error((await r.json()).error||'Foto gagal disimpan.');}});if(role!=='superadmin')return section==='overview'&&user.status==='active'?roleOverview(main).catch(e=>{if(user&&main.isConnected)main.append(panel('Ringkasan belum tersedia',h('p',e.message,'muted'),btn('Coba lagi',render,'secondary'),btn('Buka profil',()=>navigate('profile'),'secondary')));}):profileView(main);if(section==='overview')return overview(main);if(section==='seller'||section==='courier')return accounts(main);if(section==='fees')return fees(main);return audit(main);}
(async()=>{if(!token){showLogin();return;}try{const r=await api('/auth/me');if(r.user.role!==role)throw new Error('Peran tidak sesuai.');user=r.user;section=role==='superadmin'||user.status==='active'?'overview':'profile';await render();}catch{clearSession();showLogin();}})();
