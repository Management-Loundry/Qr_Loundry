import {node,add,money,orderCard} from './commerce-ui.js?v=12.2';
const app=document.querySelector('#app'),notice=document.querySelector('#notice'),key='qr-market-customer-v08';
let token=sessionStorage.getItem(key)||'',user=null,view='catalog',query=(new URLSearchParams(location.search).get('q')||'').slice(0,80),category='',offset=0,busy=false,cart={},timer;
try{cart=JSON.parse(sessionStorage.getItem('qr-market-cart-v08')||'{}');if(!cart||typeof cart!=='object')cart={};}catch{}
const persist=()=>sessionStorage.setItem('qr-market-cart-v08',JSON.stringify(cart));
function toast(s){notice.textContent=s;notice.hidden=false;clearTimeout(timer);timer=setTimeout(()=>notice.hidden=true,6500);}
const h=(tag,t,c)=>node(tag,c,t);
async function api(path,method='GET',data){
 const r=await fetch('/api/market/v08'+path,{method,cache:'no-store',headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},...(data===undefined?{}:{body:JSON.stringify(data)})});let j;try{j=await r.json();}catch{throw Error('Marketplace belum tersedia.');}
 if(!r.ok){if(r.status===401&&token){token='';user=null;sessionStorage.removeItem(key);}const e=Error(j.error||'Permintaan gagal.');e.status=r.status;throw e;}return j;
}
function btn(t,fn,cls=''){const b=h('button',t,'btn '+cls);b.type='button';b.onclick=()=>run(fn,b);return b;}
async function run(fn,b){if(busy)return;busy=true;if(b)b.disabled=true;try{await fn();}catch(e){toast(e.message||'Koneksi terganggu. Coba lagi.');}finally{busy=false;if(b)b.disabled=false;}}
function f(label,name,type='text',value='',attrs={}){const i=node(type==='textarea'?'textarea':'input');if(type!=='textarea')i.type=type;i.name=name;i.value=value;for(const [k,v] of Object.entries(attrs))i.setAttribute(k,v);return add(node('label','field'),h('span',label),i);}
function submit(form,label,fn){const b=h('button',label,'btn');b.type='submit';form.onsubmit=e=>{e.preventDefault();run(()=>fn(Object.fromEntries(new FormData(form))),b);};form.append(b);return form;}
const panel=(title,...items)=>add(node('section','panel'),h('h2',title),...items);
const count=()=>Object.values(cart).reduce((s,p)=>s+p.quantity,0);
const go=async(v)=>{view=v;offset=0;await render();};
function pager(items,size){const prev=btn('Sebelumnya',async()=>{offset=Math.max(0,offset-size);await render();},'secondary'),next=btn('Berikutnya',async()=>{offset+=size;await render();},'secondary');prev.disabled=offset===0;next.disabled=items.length<size;return add(node('div','pager'),prev,h('span','Halaman '+(1+offset/size),'muted'),next);}
function nav(){const bar=add(node('nav','shop-nav'),btn('Belanja',()=>go('catalog'),view==='catalog'?'':'secondary'),btn('Keranjang ('+count()+')',()=>go('cart'),view==='cart'?'':'secondary'),btn('Pesanan',()=>go('orders'),view==='orders'?'':'secondary'),btn(user?'Keluar':'Masuk',async()=>{if(user){try{await api('/customer/logout','POST');}finally{token='';user=null;sessionStorage.removeItem(key);await go('catalog');}}else await go('login');},'secondary'));bar.setAttribute('aria-label','Menu pembeli');for(const [i,b] of [...bar.children].entries()){const symbol=h('span',['⌂','▣','≡','◎'][i],'nav-icon');symbol.setAttribute('aria-hidden','true');b.prepend(symbol);if(!b.classList.contains('secondary'))b.setAttribute('aria-current','page');}return bar;}
async function render(){app.replaceChildren(nav());if(view==='login'||view==='register')return account();if(view==='cart')return cartView();if(view==='orders')return orders();return catalog();}
async function catalog(){
 const search=node('form','searchbar');const inp=node('input');inp.placeholder='Cari barang atau nama toko';inp.setAttribute('aria-label','Cari barang atau nama toko');inp.name='q';inp.value=query;inp.type='search';inp.maxLength=80;
 add(search,inp);submit(search,'Cari',async b=>{query=b.q.trim();offset=0;await render();});
 const hero=add(node('section','catalog-intro'),add(node('div','catalog-heading'),h('h1','Belanja lokal'),h('p','Pilih produk dari toko sekitar. Bayar COD atau ambil sendiri.','muted')),search);
 app.append(hero);
 const {items,categories=[]}=await api('/catalog?q='+encodeURIComponent(query)+'&category='+encodeURIComponent(category)+'&offset='+offset);
 const cats=[...new Set([...categories,...(category?[category]:[]),...items.map(p=>p.category)].filter(Boolean))];
 const chips=node('div','category-strip');chips.setAttribute('aria-label','Kategori produk');
 for(const c of ['',...cats]){const chip=btn(c||'Semua',async()=>{category=c;offset=0;await render();},c===category?'category-chip selected':'category-chip secondary');chip.setAttribute('aria-pressed',String(c===category));chips.append(chip);}
 app.append(add(node('section','category-block'),h('h2','Kategori'),chips));
 const grid=node('div','product-grid catalog-grid');
 for(const p of items){
   const card=node('article','product-card');
   const photo=node('div','product-frame');
   if(p.has_image){const im=node('img','product-photo');im.src='/api/market/v08/catalog/images/'+p.id+'?v='+p.updated_at;im.alt=p.name;im.loading='lazy';im.onerror=()=>photo.replaceChildren(h('div','Foto tidak tersedia','product-placeholder'));photo.append(im);}else photo.append(h('div','Belum ada foto','product-placeholder'));
   card.append(photo);
   const b=btn('Tambah ke keranjang',()=>{const old=cart[p.id]?.quantity||0;if(old>=Math.min(p.stock,100))throw Error('Stok tidak mencukupi.');cart[p.id]={...p,quantity:old+1};persist();app.firstChild.replaceWith(nav());toast('Ditambahkan ke keranjang.');},'add-cart');b.disabled=p.stock<1;if(p.stock<1)b.textContent='Stok habis';
   const details=p.description?add(node('details','product-details'),h('summary','Detail produk'),h('p',p.description)):null;
   add(card,add(node('div','product-body'),h('p',p.category,'catalog-category'),h('h3',p.name),h('strong',money(p.price),'product-price'),h('p',p.store_name+' · '+p.region,'store-line'),h('p',p.stock>0?'Stok '+p.stock:'Habis','stock-line '+(p.stock>0?'in-stock':'out-stock')),details,b));grid.append(card);
 }
 const title=add(node('div','row between catalog-title'),h('h2',category||'Semua produk'),query||category?btn('Reset filter',async()=>{query='';category='';offset=0;await render();},'secondary'):null);
 add(app,title,items.length?grid:h('div',query||category?'Tidak ada produk yang cocok.':'Belum ada produk yang tersedia.','empty'),pager(items,48));
}
function account(){
 const register=view==='register',form=node('form');
 add(form,f('Username','username','text','',{required:'',minlength:'3',maxlength:'32',autocomplete:'username'}),f('Sandi (minimal 12 karakter)','password','password','',{required:'',minlength:'12',maxlength:'128',autocomplete:register?'new-password':'current-password'}));
 if(register)add(form,f('Nama','name','text','',{required:'',maxlength:'100'}),f('Nomor telepon','phone','tel','',{required:'',maxlength:'24'}));
 submit(form,register?'Daftar':'Masuk',async b=>{if(register){await api('/customer/register','POST',b);toast('Akun berhasil dibuat. Silakan masuk.');await go('login');}else{const r=await api('/customer/login','POST',b);token=r.token;user=r.user;sessionStorage.setItem(key,token);await go(count()?'cart':'catalog');}});
 app.append(add(node('section','auth'),h('h1',register?'Daftar pembeli':'Masuk pembeli'),form,btn(register?'Sudah punya akun':'Daftar akun baru',()=>go(register?'login':'register'),'secondary')));
}
const draftKey=id=>'qr-market-checkout-'+(user?.id||'guest')+'-'+id;
function cartView(){
 add(app,h('h1','Keranjang belanja'),h('p','Setiap toko mempunyai checkout dan ongkir tersendiri.','muted'));
 const groups={};for(const p of Object.values(cart))(groups[p.store_id]??=[]).push(p);
 if(!Object.keys(groups).length){app.append(h('div','Keranjang masih kosong.','empty'));return;}
 for(const [id,products] of Object.entries(groups)){
   let quote=null,preview=node('div','summary'),form=node('form'),list=node('div','list');
   const pending=user?sessionStorage.getItem(draftKey(id)):null;
   async function finish(d){
     // Preserve the exact request and UUID across transport failures and reloads.
     sessionStorage.setItem(draftKey(id),JSON.stringify(d));
     let result;try{result=await api('/customer/orders','POST',d);}catch(e){if([400,403,404,409,415].includes(e.status))sessionStorage.removeItem(draftKey(id));else await render();throw e;}
     sessionStorage.removeItem(draftKey(id));for(const i of d.items)delete cart[i.product_id];persist();toast('Pesanan '+result.order.id.slice(0,8)+' diterima. Bayar COD saat barang diterima.');await go('orders');
   }
   if(pending){app.append(panel(products[0].store_name,h('p','Pesanan sebelumnya belum diketahui hasilnya. Coba kirim ulang dengan kunci yang sama agar tidak ganda.','alert'),btn('Periksa / kirim ulang',()=>finish(JSON.parse(pending)))));continue;}
   for(const p of products){const row=node('div','row between');add(row,add(node('div'),h('strong',p.name),h('p',money(p.price)+' × '+p.quantity,'muted')),add(node('div','row'),btn('−',async()=>{if(--p.quantity<=0)delete cart[p.id];persist();await render();},'secondary'),h('span',p.quantity),btn('+',async()=>{if(p.quantity>=Math.min(p.stock,100))throw Error('Stok tidak mencukupi.');p.quantity++;persist();await render();},'secondary')));list.append(row);}
   const select=node('select');select.name='fulfillment';for(const [v,l] of [['pickup','Ambil sendiri di toko'],['delivery','Pengantaran']]){const o=h('option',l);o.value=v;select.append(o);}
   const address=f('Alamat pengantaran','address','textarea','',{maxlength:'400'});address.hidden=true;select.onchange=()=>{address.hidden=select.value==='pickup';quote=null;preview.replaceChildren();};address.oninput=()=>{quote=null;preview.replaceChildren();};
   add(form,add(node('label','field'),h('span','Metode pesanan'),select),address);
   const cartData=()=>({store_id:id,fulfillment:select.value,items:products.map(p=>({product_id:p.id,quantity:p.quantity}))});
   submit(form,'Periksa biaya COD',async()=>{if(!user){await go('login');return;}quote=await api('/customer/quote','POST',cartData());preview.replaceChildren();for(const [k,l] of [['subtotal','Barang'],['shipping_fee','Ongkir'],['total','Total COD']])preview.append(add(node('div'),h('span',l),h('strong',money(quote[k]))));if(select.value==='pickup')preview.append(h('p','Alamat toko: '+quote.pickup_address,'muted'));preview.append(btn('Buat pesanan COD',async()=>{if(!quote)throw Error('Periksa biaya lagi.');const addr=form.elements.address.value.trim();if(select.value==='delivery'&&addr.length<5)throw Error('Masukkan alamat lengkap.');if(!confirm('Buat pesanan dan bayar COD '+money(quote.total)+'?'))return;await finish({...cartData(),address:addr,quote_hash:quote.quote_hash,idem_key:crypto.randomUUID()});}));});
   app.append(panel(products[0].store_name,list,form,preview));
 }
}
async function orders(){
 add(app,h('h1','Pesanan saya'));if(!user){app.append(panel('Masuk untuk melihat pesanan',btn('Masuk',()=>go('login'))));return;}
 const {items}=await api('/customer/orders?offset='+offset);const list=node('div','list');
 for(const o of items){const card=orderCard(o);if(o.status==='placed')card.append(btn('Batalkan pesanan',async()=>{if(!confirm('Batalkan pesanan ini?'))return;await api('/customer/orders/'+o.id+'/cancel','POST',{revision:o.revision});await render();},'danger'));list.append(card);}
 app.append(panel('Riwayat pesanan',btn('Muat ulang',render,'secondary'),items.length?list:h('div','Belum ada pesanan.','empty'),pager(items,25)));
}
(async()=>{try{if(token){try{user=(await api('/customer/me')).user;}catch{token='';sessionStorage.removeItem(key);}}await render();}catch(e){app.append(h('div',e.message,'alert'));}})();
