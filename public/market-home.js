// Read-only preview: the legacy shop and marketplace keep their own cart and checkout.
(async()=>{
 const root=document.querySelector('#market-preview'),grid=document.querySelector('#market-preview-grid');
 if(!root||!grid||new URLSearchParams(location.search).has('kode'))return;
 try{
   const response=await fetch('/api/market/v08/catalog',{cache:'no-store'});if(!response.ok)throw Error('catalog');
   const {items}=await response.json();if(!Array.isArray(items))throw Error('catalog');
   const empty=document.querySelector('#market-preview-empty');if(!items.length){empty.textContent='Belum ada produk agen yang aktif.';return;}empty.hidden=true;
   for(const p of items.slice(0,4)){
     const a=document.createElement('a');a.className='p market-preview-card';a.href='/marketplace.html?q='+encodeURIComponent(p.name);
     if(p.has_image){const im=document.createElement('img');im.src='/api/market/v08/catalog/images/'+encodeURIComponent(p.id)+'?v='+encodeURIComponent(p.updated_at);im.alt=p.name;im.loading='lazy';a.append(im);}else{const empty=document.createElement('div');empty.className='no';empty.textContent='Belum ada foto';a.append(empty);}
     for(const [tag,value] of [['small',p.store_name],['span',p.name],['b','Rp'+Number(p.price).toLocaleString('id-ID')],['small',p.stock>0?'Lihat produk':'Stok habis']]){const n=document.createElement(tag);n.textContent=value;a.append(n);}
     grid.append(a);
   }
   root.hidden=false;
 }catch{const empty=document.querySelector("#market-preview-empty");if(empty)empty.textContent="Katalog agen belum dapat dimuat. Buka QR Market untuk mencoba lagi.";}
})();
