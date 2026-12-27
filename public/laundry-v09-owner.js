(function(){
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const add=(p,...c)=>(p.append(...c),p);
const card=()=>{const n=el('div');n.className='card';return n;};
const input=(label,key,value,type='text')=>{const l=el('label',label),i=el('input');i.name=key;i.type=type;i.value=value??'';i.required=true;if(type==='number'){i.min='0';i.max='100000000';i.step='1';}return add(l,i);};
const button=(label)=>{const b=el('button',label);b.type='submit';b.className='btn';return b;};
const stages=['Dicuci','Dikeringkan','Disetrika'];
window.renderLaundryV09Settings=async function(root,api){
 let data;try{data=await api('/v09/config');}catch{return;}if(!data||data.error){root.replaceChildren();return;}
 root.replaceChildren();const c=data.config||{},box=card(),f=el('form');
 add(box,el('h3','Penjemputan & pengantaran'),el('p',data.config?'Alur layanan V09 aktif. Tarif yang diubah berlaku untuk pesanan baru.':'Isi pengaturan outlet untuk mengaktifkan alur layanan baru. Pesanan lama tetap sama.'));
 add(f,input('Nama outlet','outlet_name',c.outlet_name),input('Alamat outlet','address',c.address),input('Wilayah (harus sama dengan profil kurir)','region',c.region),input('Telepon outlet','phone',c.phone,'tel'),input('Ongkir jemput (Rp)','pickup_fee',c.pickup_fee,'number'),input('Jasa kurir jemput (Rp)','pickup_courier_fee',c.pickup_courier_fee,'number'),input('Ongkir antar (Rp)','delivery_fee',c.delivery_fee,'number'),input('Jasa kurir antar (Rp)','delivery_courier_fee',c.delivery_courier_fee,'number'),button('Simpan pengaturan outlet'));
 f.onsubmit=async e=>{e.preventDefault();const b=Object.fromEntries(new FormData(f));for(const k of ['pickup_fee','pickup_courier_fee','delivery_fee','delivery_courier_fee'])b[k]=Number(b[k]);b.revision=c.revision||0;const r=await api('/v09/config','PUT',b);if(r.error)return alert(r.error);alert('Pengaturan tersimpan.');await window.renderLaundryV09Settings(root,api);};
 add(root,add(box,f));const plans=card();add(plans,el('h3','Tahapan setiap layanan'),el('p','Pilih tahapan yang sesuai. Pelanggan tidak dapat memilih layanan yang belum diatur setelah outlet aktif.'));
 for(const s of data.services){const form=el('form'),plan=s.v09_plan,select=el('select');select.name='plan';select.required=true;for(const [v,l] of [['','Pilih tahapan'],['wet','Cuci basah'],['dry','Cuci kering'],['wash_iron','Cuci kering & setrika'],['iron','Setrika saja'],['custom','Tahapan khusus']]){const o=el('option',l);o.value=v;select.append(o);}select.value=plan.plan||'';select.style.cssText='width:100%;padding:10px;margin:8px 0';const checks=el('div');for(const stage of stages){const label=el('label',stage+' '),i=el('input');i.type='checkbox';i.name='steps';i.value=stage;i.checked=plan.steps.includes(stage);i.style.width='auto';label.prepend(i);label.style.display='block';checks.append(label);}
 const sync=()=>checks.hidden=select.value!=='custom';select.onchange=sync;sync();
 add(form,el('b',s.name),el('p',plan.steps.join(' → ')||'Belum ditentukan'),select,checks,button('Simpan tahapan'));form.style.marginBottom='18px';form.onsubmit=async e=>{e.preventDefault();const d=new FormData(form),r=await api('/v09/service/'+s.id,'PUT',{plan:d.get('plan'),steps:d.getAll('steps'),revision:plan.revision});if(r.error)return alert(r.error);await window.renderLaundryV09Settings(root,api);};plans.append(form);}
 root.append(plans);
};
})();
