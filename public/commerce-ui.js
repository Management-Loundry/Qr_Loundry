export const orderStatus={placed:'Pesanan baru',accepted:'Diproses',ready:'Siap diambil / diantar',completed:'Selesai',cancelled:'Dibatalkan'};
export const money=n=>'Rp'+Number(n||0).toLocaleString('id-ID');
export const node=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
export const add=(p,...children)=>{for(const c of children)if(c)p.append(c);return p;};
export function orderCard(o,showFees=false){
 const box=node('article','item order-card'),head=add(node('div','row between'),node('h3','',o.store_name),node('span','badge '+(o.status==='completed'?'active':''),orderStatus[o.status]));
 add(box,head,node('p','',o.id.slice(0,8)+' · '+new Date(o.created_at).toLocaleString('id-ID')),node('p','',o.fulfillment==='pickup'?'Ambil sendiri':o.dispatch?'Pengantaran kurir':'Pengantaran manual'),node('p','',o.buyer_name+' · '+o.buyer_phone),o.address?node('p','',o.address):null);
 if(o.dispatch)box.append(node('p','status-line','Kurir: '+({waiting:'Menunggu barang siap',open:'Mencari kurir',assigned:'Kurir mengambil tugas',collected:'Dalam pengantaran',problem:'Ada kendala',delivered:'Barang diterima',cancelled:'Dibatalkan'}[o.dispatch.state]||o.dispatch.state)));
 for(const i of o.items)box.append(add(node('div','row between'),node('span','',i.name+' × '+i.quantity),node('strong','',money(i.price*i.quantity))));
 const bill=node('div','summary');for(const [k,l] of [['subtotal','Barang'],['shipping_fee','Ongkir'],['total','Total COD'],...(showFees?[['commission','Komisi'],['seller_net','Bagian toko']]:[])])bill.append(add(node('div'),node('span','',l),node('strong','',money(o[k]))));add(box,bill,node('p','status-line',o.payment_status==='paid'?'COD dicatat sudah diterima':'COD belum dibayar'));return box;
}
export async function commerceSeller(main,section,ctx){
 const {api,btn,field,selectField,submit,panel,top,toast,render,user,offset,setOffset,upload}=ctx;
 const page=(items,size)=>{const prev=btn('Sebelumnya',()=>{setOffset(Math.max(0,offset-size));return render();},'secondary'),next=btn('Berikutnya',()=>{setOffset(offset+size);return render();},'secondary');prev.disabled=offset===0;next.disabled=items.length<size;return add(node('div','pager'),prev,node('span','muted','Halaman '+(1+offset/size)),next);};
 if(section==='products'){
   top(main,'Produk toko','Atur katalog, harga, foto dan persediaan.');
   const {items}=await api('/v08/seller/products?offset='+offset);
   function edit(p={}){
     const form=node('form');add(form,field('Nama produk','name','text',p.name||'',{required:'',maxlength:'100'}),field('Kategori','category','text',p.category||'',{required:'',maxlength:'80'}),field('Deskripsi','description','textarea',p.description||'',{maxlength:'600'}),add(node('div','split'),field('Harga (Rp)','price','number',p.price||'',{min:'1',max:'100000000',step:'1',required:''}),field('Stok','stock','number',p.stock??0,{min:'0',max:'1000000',step:'1',required:''})),selectField('Tampilan','active',[['true','Tampil di katalog'],['false','Disembunyikan']],p.active===0?'false':'true'));
     const pic=field('Foto produk (opsional)','photo','file','',{accept:'image/jpeg,image/png,image/webp'});form.append(pic);
     const modal=panel(p.id?'Edit produk':'Produk baru',form,btn('Tutup',()=>{modal.remove();},'secondary'));
     submit(form,'Simpan produk',async b=>{
       const file=form.elements.photo.files[0],data={name:b.name,category:b.category,description:b.description,price:Number(b.price),stock:Number(b.stock),active:b.active==='true'};
       // Convert before saving, so image decode failure never creates a product.
       const image=file?await compress(file):null;
       let id=p.id;if(id)await api('/v08/seller/products/'+id,'PATCH',{...data,revision:p.revision});else{id=(await api('/v08/seller/products','POST',data)).id;}
       if(image){try{await upload('/v08/seller/products/'+id+'/image',image);}catch(e){toast('Produk tersimpan; foto belum tersimpan. Edit produk untuk coba lagi.');await render();return;}}
       toast('Produk tersimpan.');await render();
     });
     main.prepend(modal);modal.scrollIntoView({behavior:'smooth',block:'start'});
   }
   const list=node('div','product-grid');for(const p of items){const card=node('article','product-card');if(p.has_image&&p.active){const im=node('img','product-photo');im.src='/api/market/v08/catalog/images/'+p.id+'?v='+p.updated_at;im.alt=p.name;im.loading='lazy';card.append(im);}else card.append(node('div','product-placeholder',p.has_image?'Foto tersimpan':'Belum ada foto'));add(card,add(node('div','product-body'),node('p','muted',p.category),node('h3','',p.name),node('strong','product-price',money(p.price)),node('p','muted','Stok '+p.stock+' · '+(p.active?'Tampil':'Disembunyikan')),btn('Edit produk',()=>edit(p),'secondary')));list.append(card);}
   add(main,panel('Katalog produk',btn('Tambah produk',()=>edit()),items.length?list:node('p','empty','Belum ada produk.'),page(items,48)));return;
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
 if(file.size>15*1024*1024)throw new Error('Foto awal maksimal 15 MB.');
 let bitmap;try{bitmap=await createImageBitmap(file);}catch{throw new Error('Foto tidak bisa dibaca.');}
 try{const canvas=document.createElement('canvas');let size=900;for(let i=0;i<5;i++){const scale=Math.min(1,size/Math.max(bitmap.width,bitmap.height));canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));const c=canvas.getContext('2d');c.fillStyle='#fff';c.fillRect(0,0,canvas.width,canvas.height);c.drawImage(bitmap,0,0,canvas.width,canvas.height);for(const quality of [.8,.65,.5]){const b=await new Promise(r=>canvas.toBlob(r,'image/jpeg',quality));if(b&&b.size<=98304)return b;}size=Math.floor(size*.75);}throw new Error('Foto terlalu besar. Pilih gambar yang lebih kecil.');}finally{bitmap.close();}
}
