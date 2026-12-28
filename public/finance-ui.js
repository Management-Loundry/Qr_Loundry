const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const rp=n=>'Rp'+Number(n||0).toLocaleString('id-ID');
const date=n=>new Date(n).toLocaleString('id-ID');
const states={creating:'Membuat sesi',awaiting:'Menunggu pembayaran uji',pending:'Tertunda',captured:'Terotorisasi; menunggu settlement',paid:'Simulasi berhasil',failed:'Gagal',expired:'Kedaluwarsa',cancelled:'Dibatalkan',refund:'Refund / chargeback uji',review:'Perlu diperiksa',unknown:'Status belum diketahui'};
function info(entries){const d=el('dl');for(const [name,value] of entries){d.append(el('dt',name,'muted'),el('dd',String(value)));}return d;}
function pager(main,ctx,data,total){const div=el('div',undefined,'actions');if(data.offset>0)div.append(ctx.btn('Sebelumnya',async()=>{ctx.setOffset(Math.max(0,data.offset-30));await ctx.render();},'secondary'));if(data.offset+data.limit<total)div.append(ctx.btn('Berikutnya',async()=>{ctx.setOffset(data.offset+data.limit);await ctx.render();},'secondary'));main.append(div);}
export async function financeUI(main,section,ctx){
 const {api,btn,field,submit,panel,top,toast,render,offset,user}=ctx;
 if(section==='finance-sandbox'){
  top(main,'Pembayaran uji Midtrans','SANDBOX · Bukan transaksi uang asli dan tidak terkait pesanan pelanggan.');
  const data=await api('/v11/admin/sandbox?offset='+offset);
  if(!data.configured)main.append(panel('Belum dikonfigurasi',el('p','Masukkan dua secret Midtrans Sandbox pada Worker: MIDTRANS_SANDBOX_SERVER_KEY dan MIDTRANS_SANDBOX_SIGNATURE_SECRET_KEY. Jangan gunakan kunci production.')));
  else {
   const f=el('form');let requestId=crypto.randomUUID();
   f.append(field('Nominal uji (Rp)','amount','number','10000',{required:'',min:'1000',max:'10000000',step:'1'}));
   submit(f,'Buat sesi pembayaran uji',async b=>{const r=await api('/v11/admin/sandbox','POST',{amount:Number(b.amount),request_id:requestId});toast('Sesi uji: '+states[r.payment.state]+(r.diagnostic?' ('+r.diagnostic+')':''));await render();});
   main.append(panel('Sesi baru',f));
  }
  for(const p of data.items){
   const detail=info([['Nominal',rp(p.amount)],['Status',states[p.state]||p.state],['ID uji',p.provider_order_id],['Diperbarui',date(p.updated_at)]]);
   const box=panel('Pembayaran sandbox',detail);
   if(p.redirect_url&&['awaiting','pending'].includes(p.state)){
    const a=el('a','Buka halaman Midtrans Sandbox','btn');a.href=p.redirect_url;a.target='_blank';a.rel='noopener noreferrer';box.append(a);
   }
   if(data.configured)box.append(btn('Periksa status',async()=>{await api('/v11/admin/sandbox/'+p.id+'/refresh','POST',{});toast('Status diperiksa.');await render();},'secondary'));
   main.append(box);
  }
  if(!data.items.length)main.append(panel('Riwayat uji',el('p','Belum ada sesi pembayaran uji.')));
  pager(main,ctx,data,data.total);return;
 }
 const kind=section==='finance-courier'?'courier':'seller';
 top(main,kind==='seller'?'Keuangan marketplace':'Pendapatan kurir','Pencatatan berdasarkan transaksi COD dan tugas selesai. Bukan saldo rekening.');
 const data=await api('/v11/ledger?kind='+kind+'&offset='+offset),s=data.summary;
 const summary=kind==='seller'?[['Penjualan selesai',s.count],['Nilai barang',rp(s.subtotal)],['Komisi',rp(s.commission)],['Ongkir',rp(s.shipping_fee)],['Imbalan kurir dialokasikan',rp(s.courier_fee)],['Hak penjual setelah komisi',rp(s.seller_net)],['Bagian platform (estimasi)',rp(s.platform_net)],['Biaya platform + ongkir',rp(s.platform_due)],['Ongkir kurir belum teratribusi',rp(s.unallocated_courier_fee)]]:[['Tugas terkirim',s.count],['Imbalan tercatat',rp(s.accrued)],['Dari marketplace',rp(s.marketplace)],['Dari owner laundry',rp(s.laundry)],['Menunggu konfirmasi COD',rp(s.awaiting_cod)]];
 main.append(panel('Ringkasan',info(summary)),panel('Pencairan',el('p','Belum ada pencairan otomatis atau saldo tersedia untuk ditarik. Fitur pencairan akan dibuat setelah akun merchant dan prosedur resmi siap.')));
 for(const r of data.items){
  const d=kind==='seller'?[['Toko',r.store_name],['Pesanan',r.id],['Total COD',rp(r.total)],['Komisi',rp(r.commission)],['Ongkir',rp(r.shipping_fee)],['Hak toko',rp(r.seller_net)],['Bagian platform (estimasi)',rp(r.platform_net)],['Selesai',date(r.recorded_at)]]:[['Kurir',r.courier_name],['Jenis',r.kind==='laundry'?'Laundry':'Marketplace'],['Pesanan',r.order_ref],['Tugas',r.leg==='pickup'?'Penjemputan':'Pengantaran'],['Imbalan',rp(r.courier_fee)],['Status',r.eligible?'Tercatat, belum dilacak pencairannya':'Menunggu COD dikonfirmasi'],['Sumber biaya',r.payer==='owner_laundry'?'Owner laundry':'Marketplace'],['Terkirim',date(r.recorded_at)]];
  main.append(panel(kind==='seller'?'Penjualan COD':'Tugas selesai',info(d)));
 }
 if(!data.items.length)main.append(panel('Riwayat',el('p','Belum ada transaksi yang memenuhi syarat.')));
 pager(main,ctx,data,s.count);
}
