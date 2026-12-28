export const orderStatus={placed:'Pesanan baru',accepted:'Diproses',ready:'Siap diambil / diantar',completed:'Selesai',cancelled:'Dibatalkan'};
export const money=n=>'Rp'+Number(n||0).toLocaleString('id-ID');
export const node=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
export const add=(p,...children)=>{for(const c of children)if(c)p.append(c);return p;};
export function orderCard(o,showFees=false){
 const box=node('article','item order-card'),head=add(node('div','row between'),node('h3','',o.store_name),node('span','badge '+o.status,orderStatus[o.status]));
 add(box,head,node('p','',o.id.slice(0,8)+' · '+new Date(o.created_at).toLocaleString('id-ID')),node('p','',o.fulfillment==='pickup'?'Ambil sendiri':o.dispatch?'Pengantaran kurir':'Pengantaran manual'),node('p','',o.buyer_name+' · '+o.buyer_phone),o.address?node('p','',o.address):null);
 if(o.dispatch)box.append(node('p','status-line','Kurir: '+({waiting:'Menunggu barang siap',open:'Mencari kurir',assigned:'Kurir mengambil tugas',collected:'Dalam pengantaran',problem:'Ada kendala',delivered:'Barang diterima',cancelled:'Dibatalkan'}[o.dispatch.state]||o.dispatch.state)));
 for(const i of o.items)box.append(add(node('div','row between'),node('span','',i.name+' × '+i.quantity),node('strong','',money(i.price*i.quantity))));
 const bill=node('div','summary');for(const [k,l] of [['subtotal','Barang'],['shipping_fee','Ongkir'],['total','Total COD'],...(showFees?[['commission','Komisi'],['seller_net','Bagian toko']]:[])])bill.append(add(node('div'),node('span','',l),node('strong','',money(o[k]))));add(box,bill,node('p','status-line',o.payment_status==='paid'?'COD dicatat sudah diterima':'COD belum dibayar'));return box;
}
let sellerQuery='',sellerQueryOwner='';
export async function commerceSeller(main,section,ctx){
 const {api,btn,field,selectField,submit,panel,top,toast,render,user,offset,setOffset,upload,download}=ctx;
 const page=(items,size)=>{const prev=btn('Sebelumnya',()=>{setOffset(Math.max(0,offset-size));return render();},'secondary'),next=btn('Berikutnya',()=>{setOffset(offset+size);return render();},'secondary');prev.disabled=offset===0;next.disabled=items.length<size;return add(node('div','pager'),prev,node('span','muted','Halaman '+(1+offset/size)),next);};
 if(section==='products'){
   if(sellerQueryOwner!==user.id){sellerQueryOwner=user.id;sellerQuery='';}
   top(main,'Produk toko','Atur katalog, harga, foto dan persediaan.');
   const {items}=await api('/v08/seller/products?offset='+offset+'&q='+encodeURIComponent(sellerQuery));
   let editor;
   function edit(p={}){
     editor?.remove();
     const form=node('form','product-editor-form');
     const preview=node('canvas','upload-preview');preview.hidden=true;preview.setAttribute('aria-label','Pratinjau foto produk');
     const placeholder=node('div','upload-placeholder',p.has_image?'Memuat foto tersimpan…':'Pilih foto produk dari galeri');
     const message=node('p','muted','JPEG, PNG, atau WebP · maksimal 15 MB sebelum kompresi.');message.setAttribute('role','status');
     const pic=field('Pilih / ganti foto produk','photo','file','',{accept:'image/jpeg,image/png,image/webp'});
     const imagePanel=add(node('div','upload-panel'),preview,placeholder,pic,message);
     const info=add(node('div','editor-fields'),field('Nama produk','name','text',p.name||'',{required:'',maxlength:'100'}),field('Kategori','category','text',p.category||'',{required:'',maxlength:'80',placeholder:'Contoh: Makanan, Pakaian, Elektronik'}),field('Deskripsi','description','textarea',p.description||'',{maxlength:'600'}),add(node('div','split'),field('Harga (Rp)','price','number',p.price||'',{min:'1',max:'100000000',step:'1',required:''}),field('Stok','stock','number',p.stock??0,{min:'0',max:'1000000',step:'1',required:''})),selectField('Tampilan','active',[['true','Tampil di katalog'],['false','Disembunyikan']],p.active===0?'false':'true'));
     add(form,add(node('div','editor-grid'),imagePanel,info));
     const modal=add(node('section','panel product-editor'),add(node('div','row between editor-heading'),node('h2','',p.id?'Edit produk':'Produk baru'),btn('Kembali',render,'secondary')),form);editor=modal;
     let generation=0;
     async function showPhoto(blob,g,text){
       const bitmap=await createImageBitmap(blob);
       try{if(g!==generation||!modal.isConnected)return;const scale=Math.min(1,480/Math.max(bitmap.width,bitmap.height));preview.width=Math.max(1,Math.round(bitmap.width*scale));preview.height=Math.max(1,Math.round(bitmap.height*scale));preview.getContext('2d').drawImage(bitmap,0,0,preview.width,preview.height);preview.hidden=false;placeholder.hidden=true;message.textContent=text;}finally{bitmap.close();}
     }
     async function storedPhoto(g){
       if(!p.has_image||!p.id)return;
       try{await showPhoto(await download('/v08/seller/products/'+p.id+'/image'),g,'Foto tersimpan. Pilih file baru untuk menggantinya.');}catch{if(g===generation&&modal.isConnected){placeholder.textContent='Foto tersimpan, pratinjau tidak tersedia.';}}
     }
     form.elements.photo.addEventListener('change',async()=>{
       const g=++generation,file=form.elements.photo.files[0];preview.hidden=true;placeholder.hidden=false;
       if(!file){placeholder.textContent='Pilih foto produk dari galeri';message.textContent='Tidak ada foto baru dipilih.';await storedPhoto(g);return;}
       placeholder.textContent='Menyiapkan foto…';
       try{const image=await compress(file);await showPhoto(image,g,'Foto siap disimpan · '+Math.ceil(image.size/1024)+' KB');}
       catch(e){if(g===generation&&modal.isConnected){placeholder.textContent='Foto tidak bisa digunakan';message.textContent=e.message;}}
     });
     submit(form,'Simpan produk',async b=>{
       const file=form.elements.photo.files[0],data={name:b.name,category:b.category,description:b.description,price:Number(b.price),stock:Number(b.stock),active:b.active==='true'};
       const image=file?await compress(file):null;
       let id=p.id;if(id)await api('/v08/seller/products/'+id,'PATCH',{...data,revision:p.revision});else{id=(await api('/v08/seller/products','POST',data)).id;}
       if(image){try{await upload('/v08/seller/products/'+id+'/image',image);}catch(e){sellerQuery='';setOffset(0);toast('Produk tersimpan; foto belum tersimpan. Edit produk untuk coba lagi.');await render();return;}}
       sellerQuery='';setOffset(0);toast('Produk tersimpan.');await render();
     });
     main.replaceChildren(modal);window.scrollTo(0,0);storedPhoto(generation);
   }
   const list=node('div','product-grid seller-product-grid');
   for(const p of items){
     const card=node('article','product-card'),photo=node('div','product-frame');
     if(p.has_image&&p.active){const im=node('img','product-photo');im.src='/api/market/v08/catalog/images/'+p.id+'?v='+p.updated_at;im.alt=p.name;im.loading='lazy';im.onerror=()=>photo.replaceChildren(node('div','product-placeholder','Foto tidak tersedia'));photo.append(im);}else photo.append(node('div','product-placeholder',p.has_image?'Foto tersimpan · buka Edit':'Belum ada foto'));
     add(card,photo,add(node('div','product-body'),node('p','catalog-category',p.category),node('h3','',p.name),node('strong','product-price',money(p.price)),node('p','stock-line','Stok '+p.stock),node('p','product-visibility '+(p.active?'in-stock':'out-stock'),p.active?'Tampil di katalog':'Disembunyikan'),btn('Edit produk',()=>edit(p),'secondary')));list.append(card);
   }
   const search=node('form','searchbar seller-search'),input=node('input');input.type='search';input.name='q';input.value=sellerQuery;input.maxLength=80;input.placeholder='Cari nama atau kategori';input.setAttribute('aria-label','Cari produk toko');search.append(input);submit(search,'Cari',async b=>{sellerQuery=b.q.trim();setOffset(0);await render();});
   const tools=add(node('div','product-toolbar'),search,btn('Tambah produk',()=>edit(),'new-product'));
   add(main,tools,panel('Katalog produk',items.length?list:node('p','empty',sellerQuery?'Produk tidak ditemukan.':'Belum ada produk. Tambahkan produk pertama Anda.'),page(items,48)));return;
 }
 if(section==='orders'){
   top(main,'Pesanan toko','COD. Siapkan barang; pesanan baru dengan pengantaran akan tersedia untuk kurir setelah siap.');
   const {items}=await api('/v08/seller/orders?offset='+offset);const list=node('div','list');
   const actions={placed:[['accepted','Terima pesanan'],['cancelled','Batalkan']],accepted:[['ready','Barang siap'],['cancelled','Batalkan']],ready:[['completed','Terima COD & selesaikan'],['cancelled','Batalkan']]};
   for(const o of items){const card=orderCard(o,true),row=node('div','row');for(const [s,label] of actions[o.status]||[]){if(o.dispatch&&s==='completed'&&o.dispatch.state!=='delivered')continue;if(o.dispatch&&s==='cancelled'&&['collected','problem','delivered'].includes(o.dispatch.state))continue;row.append(btn(label,async()=>{if(s==='completed'&&!confirm('Pastikan barang sudah diterima dan uang COD benar-benar diterima. Catat pembayaran?'))return;if(s==='cancelled'&&!confirm('Batalkan dan kembalikan stok?'))return;await api('/v08/seller/orders/'+o.id+'/status','POST',{status:s,revision:o.revision,...(s==='completed'?{cash_received:true}:{})});toast('Status pesanan diperbarui.');await render();},s==='cancelled'?'danger':''));}add(card,row);list.append(card);}
   main.append(panel('Pesanan terbaru',btn('Muat ulang',render,'secondary'),items.length?list:node('div','empty','Belum ada pesanan.'),page(items,25)));return;
 }
 if(section==='commerce-report'){
   const admin=user.role==='superadmin';top(main,'Laporan marketplace','Hanya transaksi selesai dan COD yang dicatat sudah diterima.');
   const {totals,pending}=await api('/v08/'+(admin?'admin':'seller')+'/report');
   const metrics=node('div','metrics');for(const [k,title] of [['completed','Pesanan selesai'],['subtotal','Nilai barang'],['commission','Komisi'],['shipping_fee','Ongkir pelanggan'],['seller_net','Bagian toko'],...(admin?[['courier_fee','Jasa kurir'],['platform_net','Bagian platform']]:[['received','Total COD dicatat']])])metrics.append(add(node('div','metric'),node('small','',title),node('strong','',k==='completed'?totals[k]:money(totals[k]))));
   add(main,metrics,panel('Rekonsiliasi',node('p','muted','Laporan merupakan catatan manual. Belum ada pencairan saldo, transfer otomatis atau pembayaran online.'),pending?node('p','',pending.orders+' pesanan berjalan · '+money(pending.total)):null,btn('Muat ulang',render,'secondary')));return;
 }
}
async function compress(file){
 if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw new Error('Pilih foto JPEG, PNG atau WebP.');
 if(file.size>15*1024*1024)throw new Error('Foto awal maksimal 15 MB.');
 let bitmap;try{bitmap=await createImageBitmap(file);}catch{throw new Error('Foto tidak bisa dibaca.');}
 try{const canvas=document.createElement('canvas');let size=900;for(let i=0;i<5;i++){const scale=Math.min(1,size/Math.max(bitmap.width,bitmap.height));canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));const c=canvas.getContext('2d');c.fillStyle='#fff';c.fillRect(0,0,canvas.width,canvas.height);c.drawImage(bitmap,0,0,canvas.width,canvas.height);for(const quality of [.8,.65,.5]){const b=await new Promise(r=>canvas.toBlob(r,'image/jpeg',quality));if(b&&b.size<=98304)return b;}size=Math.floor(size*.75);}throw new Error('Foto terlalu besar. Pilih gambar yang lebih kecil.');}finally{bitmap.close();}
}
