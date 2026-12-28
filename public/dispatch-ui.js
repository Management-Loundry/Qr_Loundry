import {node,add,money} from './commerce-ui.js?v=12.1';
const states={waiting:'Menunggu barang siap',open:'Tersedia',assigned:'Tugas diambil',collected:'Dalam perjalanan',problem:'Kendala serah terima',delivered:'Diterima',cancelled:'Dibatalkan'};
const title=j=>j.kind==='marketplace'?'Antar pesanan toko':j.leg==='pickup'?'Jemput laundry':'Antar laundry';
export async function dispatchUI(main,section,ctx){
 const {api,btn,field,submit,panel,top,toast,render,offset,setOffset}=ctx;
 const admin=section==='dispatch-admin',available=section==='dispatch-available',base=admin?'/v09/admin/jobs':'/v09/courier/jobs';
 const route=available?'/v09/courier/available':base;
 top(main,admin?'Pengiriman':available?'Tugas tersedia':'Tugas saya',admin?'Pantau pengiriman dan kendala. Kurir mengambil sendiri tugas yang tersedia.':available?'Ambil tugas yang tersedia di wilayah profil Anda.':'Catat pengambilan dan serah terima barang.');
 const {items,region,available:online}=await api(route+'?offset='+offset);
 const list=node('div','list');
 const action=async(j,name,data={})=>{await api(base+'/'+j.id+'/'+name,'POST',{revision:j.revision,...data});toast('Tugas diperbarui.');await render();};
 const noteAction=(j,name,label,promptText)=>btn(label,async()=>{const note=prompt(promptText);if(note!==null)await action(j,name,{note});},'secondary');
 for(const j of items){
  const item=node('article','item'),actions=node('div','row');add(item,add(node('div','row between'),node('h3','',title(j)),node('span','badge '+j.state,states[j.state]||j.state)),node('p','muted',j.region+' · '+new Date(j.created_at).toLocaleString('id-ID')),node('strong','', 'Jasa kurir '+money(j.courier_fee)));
  if(!available){
   if(j.order_ref)item.append(node('p','muted','Pesanan '+j.order_ref));
   if(j.courier_name)item.append(node('p','','Kurir: '+j.courier_name));
   if(j.from_address){
    const routeCard=node('div','route-card');for(const [label,name,address,phone,symbol] of [['Ambil',j.from_name,j.from_address,j.from_phone,'●'],['Antar',j.to_name,j.to_address,j.to_phone,'→']]){
     const stop=node('div','route-stop'),mark=node('span','nav-icon',symbol);mark.setAttribute('aria-hidden','true');
     add(stop,mark,add(node('div'),node('small','',label),node('strong','',name),node('span','',address),node('small','',phone)));routeCard.append(stop);
    }
    if(!admin&&['assigned','collected','problem'].includes(j.state)&&j.to_address){
     const native=/\bwv\b/i.test(navigator.userAgent);
     const copyAddress=async(address)=>{try{if(!navigator.clipboard)throw Error();await navigator.clipboard.writeText(address);toast('Alamat disalin.');}catch{prompt('Salin alamat secara manual:',address);}};
     if(!native){const a=node('a','btn secondary','Buka rute di Maps');const params=new URLSearchParams({api:'1',origin:j.from_address,destination:j.to_address,travelmode:'driving'});a.href='https://www.google.com/maps/dir/?'+params;a.target='_blank';a.rel='noopener noreferrer';routeCard.append(a);}
     routeCard.append(add(node('div','row'),btn('Salin alamat jemput',()=>copyAddress(j.from_address),'secondary'),btn('Salin alamat antar',()=>copyAddress(j.to_address),'secondary')),node('small','muted',native?'Tempel alamat di aplikasi peta HP. APK lama membatasi pembukaan situs luar.':'Maps dibuka dengan alamat jemput dan antar; bukan pelacakan GPS langsung.'));
    }
    item.append(routeCard);
   }
   if(j.kind==='marketplace')item.append(node('p','','COD '+money(j.cod_due)+(j.cod_received?' · dicatat diterima':'')));
   if(j.recipient)item.append(node('p','','Penerima: '+j.recipient+' · '+new Date(j.delivered_at).toLocaleString('id-ID')),node('p','muted',j.proof_note||''));
   if(j.event_note)item.append(node('p','muted',j.event_note));
  }
  if(available)actions.append(btn('Ambil tugas',async()=>{if(confirm('Ambil tugas ini?'))await action(j,'claim');}));
  else if(admin&&j.state==='assigned')actions.append(noteAction(j,'release','Buka ulang tugas','Alasan membuka kembali tugas (barang belum diambil):'));
  else if(!admin&&j.state==='assigned')actions.append(btn('Barang sudah diambil',async()=>{if(confirm('Barang sudah diterima secara fisik?'))await action(j,'collect');}),noteAction(j,'release','Lepas tugas','Alasan melepas sebelum mengambil barang:'));
  else if(!admin&&j.state==='collected'){
    actions.append(btn('Catat serah terima',()=>{if(item.querySelector('form'))return;const f=node('form');add(f,field('Nama penerima','recipient','text','',{required:'',minlength:'2',maxlength:'100'}),field('Catatan','note','textarea','',{maxlength:'300'}));if(j.kind==='marketplace'){const label=node('label','','Uang COD sudah diterima secara fisik '),check=node('input');check.type='checkbox';check.required=true;check.name='cod';label.prepend(check);f.append(label);}submit(f,'Simpan bukti serah terima',async b=>{await action(j,'deliver',{recipient:b.recipient,note:b.note||'',...(j.kind==='marketplace'?{cod_received:true}:{})});});item.append(f);}),noteAction(j,'problem','Laporkan kendala','Jelaskan kendala pengantaran:'));
  }else if(!admin&&j.state==='problem')actions.append(noteAction(j,'resume','Lanjutkan pengantaran','Catat penyelesaian kendala:'));
  item.append(actions);list.append(item);
 }
 if(!items.length)list.append(node('p','empty',available&&!online?'Aktifkan ketersediaan dari Profil saya.':'Belum ada tugas.'));
 const prev=btn('Sebelumnya',()=>{setOffset(Math.max(0,offset-30));return render();},'secondary'),next=btn('Berikutnya',()=>{setOffset(offset+30);return render();},'secondary');prev.disabled=offset===0;next.disabled=items.length<30;
 main.append(panel(available?'Wilayah: '+region:'Daftar tugas',btn('Muat ulang',render,'secondary'),list,add(node('div','pager'),prev,node('span','muted','Halaman '+(1+offset/30)),next)));
}
