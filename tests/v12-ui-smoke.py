"""Optional offline browser smoke test. Install Python playwright + Chromium, then run python tests/v12-ui-smoke.py. CHROMIUM_PATH optionally selects a local Chromium binary. All requests are intercepted, no production writes."""
from playwright.sync_api import sync_playwright,expect
from urllib.parse import urlparse,parse_qs
from pathlib import Path
import time, json, os, base64
PHOTO=base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAFoAAAA8CAIAAABpZzoSAAAAjUlEQVR4nO3QMRHAIADAQMBr/WABp506RAEd/hXkMp99Bp91O+Bf7Ag7wo6wI+wIO8KOsCPsCDvCjrAj7Ag7wo6wI+wIO8KOsCPsCDvCjrAj7Ag7wo6wI+wIO8KOsCPsCDvCjrAj7Ag7wo6wI+wIO8KOsCPsCDvCjrAj7Ag7wo6wI+wIO8KOsCPsCDviBeEhAg4dPOlIAAAAAElFTkSuQmCC")
BASE='http://127.0.0.1:8765'
now=int(time.time()*1000)
ORDER={'code':'TEST01','name':'Pelanggan contoh','phone':'0810000000','address':'Alamat uji','status':'Baru','created':now,'total':12000,'items':[{'qty':2,'unit':'kg','name':'Cuci basah','price':6000}]}
JOB={'id':'test-job','kind':'laundry','leg':'pickup','region':'Surabaya','state':'assigned','created_at':now,'courier_fee':8000,'revision':1,'order_ref':'TEST01','from_name':'Pelanggan contoh','from_address':'Alamat uji awal','from_phone':'0800000000','to_name':'Laundry contoh','to_address':'Alamat uji akhir','to_phone':'0800000000'}
TOTALS={'completed':5,'subtotal':150000,'commission':5000,'shipping_fee':30000,'seller_net':145000,'received':180000}
CFG={'name':'QR Laundry','color':'#245bd1','cats':[],'ships':[],'pays':[],'banners':[]}
def run(browser,role,path,width,height,native=False):
 page=browser.new_page(viewport={'width':width,'height':height},device_scale_factor=1,**({'user_agent':'Mozilla/5.0 (Linux; Android 15; wv) AppleWebKit/537.36 Chrome/135.0.0.0 Mobile Safari/537.36'} if native else {}))
 uploaded=[]
 errs=[]; page.on('pageerror', lambda e:errs.append(str(e)))
 violations=[]
 page.on('console',lambda m:violations.append(m.text) if 'Content Security Policy' in m.text else None)
 def route(r):
  url=urlparse(r.request.url);p=url.path
  if url.hostname!='127.0.0.1':return r.abort()
  if not p.startswith('/api/'):
   import mimetypes
   f=(Path(__file__).resolve().parents[1]/'public')/p.lstrip('/')
   if not f.is_file():return r.fulfill(status=404,body='')
   headers={}
   if path in ('seller','courier','superadmin','marketplace') and p.endswith('.html'):
    headers['content-security-policy']="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
   return r.fulfill(status=200,headers=headers,content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream',body=f.read_bytes())
  u={'role':role,'username':role,'status':'active','id':'fixture'}
  val={}
  if p in ('/api/market/auth/me','/api/auth/me'):val={'user':u}
  elif p in ('/api/market/auth/login','/api/auth/login'):val={'user':u,'token':'fixture'}
  elif p=='/api/market/v11/health':val={'ok':True}
  elif p=='/api/market/admin/overview':val={'counts':[{'role':'seller','status':'active','count':3},{'role':'courier','status':'active','count':2},{'role':'seller','status':'pending','count':1}],'available':2,'global_fee':{'mode':'combined','commission_bps':200,'shipping_fee':10000,'courier_fee':8000}}
  elif p=='/api/market/admin/accounts':val={'items':[],'total':0}
  elif p.endswith('/report') and '/v08/' in p:val={'totals':TOTALS,'pending':{'orders':3,'total':35000}}
  elif p=='/api/market/courier/profile':val={'status':'active','profile':{'available':True,'region':'Surabaya','name':'Kurir contoh','phone':'08000000'}}
  elif p=='/api/market/seller/store':val={'status':'active','store':{'id':'test','name':'Toko contoh','phone':'08000000','region':'Surabaya','address':'Alamat uji'}}
  elif p=='/api/market/v09/courier/available':val={'items':[{k:v for k,v in JOB.items() if not k.startswith(('from_','to_'))}|{'state':'open'}],'available':True,'region':'Surabaya'}
  elif p=='/api/market/v09/courier/jobs':val={'items':[JOB]}
  elif p=='/api/market/v09/admin/jobs':val={'items':[JOB|{'courier_name':'Kurir contoh'}]}
  elif p=='/api/market/v08/seller/products':
   if r.request.method=='POST':val={'id':'test-new'}
   else:val={'items':[{'id':'test','name':'Produk contoh','category':'Pakaian','price':20000,'stock':5,'active':1}]}
  elif p=='/api/market/v08/seller/products/test-new/image':
   assert r.request.headers['content-type']=='image/jpeg'
   assert 0<len(r.request.post_data_buffer)<=98304
   uploaded.append(True);val={'ok':True}

  elif p=='/api/market/v08/seller/orders':val={'items':[]}
  elif p=='/api/market/v08/catalog':
   products=[{'id':'p-1','name':'Produk contoh','store_id':'s-1','store_name':'Toko contoh','region':'Surabaya','price':20000,'stock':5,'category':'Barang','has_image':True,'updated_at':now},{'id':'p-2','name':'Kopi lokal','store_id':'s-2','store_name':'Toko kopi','region':'Surabaya','price':25000,'stock':3,'category':'Minuman'}]
   cat=parse_qs(url.query).get('category',[''])[0]
   val={'items':[x for x in products if not cat or x['category']==cat],'categories':['Barang','Minuman']}
  elif p=='/api/market/v08/catalog/images/p-1':return r.fulfill(status=200,content_type='image/png',body=PHOTO)

  elif p=='/api/shop':val={'shop':{'name':'QR Laundry','color':'#2563eb'},'services':[{'id':1,'name':'Cuci basah','price':6000,'unit':'kg'}]}
  elif p=='/api/admin/orders':val=[ORDER]
  elif p in ('/api/admin/services','/api/admin/expenses'):val=[]
  elif p=='/api/admin/report':val=[{'d':time.strftime('%Y-%m-%d'),'n':1,'done':12000}]
  elif p=='/api/admin/v09/config':val={'services':[]}
  elif p=='/api/toko/admin':val={'cfg':CFG,'orders':[],'products':[]}
  elif p=='/api/toko':val={'cfg':CFG,'products':[]}
  elif p=='/api/market/v11/admin/sandbox':val={'items':[],'configured':True,'offset':0,'limit':30,'total':0}
  elif p.endswith('/customer/me'):val={'user':u}
  return r.fulfill(status=200,content_type='application/json',body=json.dumps(val))
 page.route('**/*',route)
 if role in ['superadmin','seller','courier']:page.add_init_script("sessionStorage.setItem('qr-market-session-"+role+"','fixture')")
 page.goto(BASE+'/'+('index.html' if path=='index' else path+'.html'),wait_until='domcontentloaded')
 def no_overflow(label):
  page.wait_for_timeout(200)
  d=page.evaluate('({scroll:document.documentElement.scrollWidth,inner:innerWidth})')
  assert d['scroll']<=d['inner']+1,(label,d)
 if path in ['seller','courier','superadmin']:
  expect(page.locator('.top h1')).to_be_visible(timeout=5000)
  expect(page.locator('.metric').first).to_be_visible()
  no_overflow(path+' initial')
  page.screenshot(path=f'/tmp/qr-{path}-{width}.png',full_page=True)
  if width<=760:
   expect(page.locator('.mobile-nav')).to_be_visible()
   if path!='courier' or page.locator('.mobile-nav').get_by_text('Menu',exact=True).count():
    page.locator('.mobile-nav').get_by_text('Menu',exact=True).click()
    expect(page.locator('.side .nav')).to_be_visible()
  if path=='seller':
   page.locator('.side .nav').get_by_text('Produk',exact=True).click()
   expect(page.get_by_text('Produk contoh')).to_be_visible()
   page.get_by_role('button',name='Tambah produk').click()
   expect(page.get_by_text('Produk baru')).to_be_visible()
   page.locator('input[name=name]').fill('Produk uji baru')
   page.locator('input[name=category]').fill('Makanan')
   page.locator('input[name=price]').fill('25000')
   page.locator('input[name=stock]').fill('5')
   page.locator('input[name=photo]').set_input_files({'name':'foto-uji.png','mimeType':'image/png','buffer':PHOTO})
   expect(page.locator('.upload-preview')).to_be_visible()
   expect(page.get_by_text('Foto siap disimpan',exact=False)).to_be_visible()
   page.screenshot(path=f'/tmp/qr-seller-editor-{width}.png',full_page=True)
   no_overflow('seller editor')
   page.get_by_role('button',name='Simpan produk').click()
   expect(page.get_by_text('Produk tersimpan.')).to_be_visible()
   assert uploaded==[True]

  if path=='courier':
   scope=page.locator('.side .nav') if width>760 else page.locator('.mobile-nav')
   scope.get_by_text('Tugas saya' if width>760 else 'Tugas',exact=True).click()
   expect(page.get_by_text('Alamat uji awal')).to_be_visible()
   if native:expect(page.get_by_role('link',name='Buka rute di Maps')).to_have_count(0)
   else:expect(page.get_by_role('link',name='Buka rute di Maps')).to_have_attribute('href',__import__('re').compile('https://www.google.com/maps/dir/'))
   expect(page.get_by_role('button',name='Salin alamat antar')).to_be_visible()
   no_overflow('courier-route')
   page.screenshot(path=f'/tmp/qr-courier-route-{width}.png',full_page=True)
  if path=='superadmin':
   page.locator('.side .nav').get_by_text('Pembayaran uji',exact=True).click()
   expect(page.get_by_text('Buat sesi pembayaran uji')).to_be_visible()
 elif path=='admin':
  expect(page.locator('#ordersList')).to_contain_text('TEST01',timeout=5000)
  expect(page.locator('#orderNew')).to_have_text('1')
  no_overflow(path+' initial')
  page.screenshot(path=f'/tmp/qr-admin-{role}-{width}.png',full_page=True)
  if role=='cashier':
   expect(page.locator('#navReport')).to_be_hidden()
   expect(page.locator('[data-sec=secStaff]')).to_be_hidden()
  else:
   page.locator('#navReport').click()
   expect(page.get_by_text('Omzet selesai · 7 hari (WIB)')).to_be_visible()
   page.locator('#navHome').click()
   expect(page.locator('#secOrders')).to_be_visible()
  page.locator('#navPrinter').click()
  expect(page.locator('#secPrinter')).to_be_visible()
 elif path=='marketplace':
  expect(page.get_by_text('Produk contoh')).to_be_visible()
  page.screenshot(path=f'/tmp/qr-marketplace-{width}.png',full_page=True)
  page.get_by_role('button',name='Minuman',exact=True).click()
  expect(page.get_by_text('Kopi lokal',exact=True)).to_be_visible()
  expect(page.get_by_text('Produk contoh',exact=True)).to_have_count(0)
  page.get_by_role('button',name='Semua',exact=True).click()
  expect(page.get_by_text('Produk contoh',exact=True)).to_be_visible()
  page.locator('.product-card').first.get_by_role('button',name='Tambah ke keranjang').click()
  page.get_by_role('button',name='Keranjang (1)').click()
  expect(page.get_by_text('Keranjang belanja')).to_be_visible()
 elif path=='laundry':
  expect(page.get_by_text('Cuci basah')).to_be_visible()
  page.get_by_role('button',name='+',exact=True).click()
  expect(page.locator('#tot')).to_contain_text('Rp6.000')
 elif path=='kasir':
  expect(page.locator('#pos')).to_be_visible()
  page.get_by_role('button',name='Pesanan',exact=True).click()
  expect(page.locator('#ord')).to_be_visible()
 elif path=='index':
  expect(page.get_by_text('Belum ada produk yang cocok')).to_be_visible()
  expect(page.get_by_role('link',name='Jelajahi marketplace →')).to_be_visible()
  expect(page.locator('#market-preview')).to_be_visible()
  expect(page.locator('#market-preview-grid').get_by_text('Produk contoh')).to_be_visible()
  if width<=760: expect(page.locator('.home-bottom-nav')).to_be_visible()
  page.locator('#cari').fill('Beras')
  expect(page.locator('#market-search')).to_have_attribute('href', '/marketplace.html?q=Beras')
  page.screenshot(path=f'/tmp/qr-home-{width}.png',full_page=True)
 no_overflow(path+' final')
 assert not errs,(path,errs)
 assert not violations,(path,violations)
 print('PASS',role,path,width,'WebView' if native else 'Web',flush=True)
 page.close()
with sync_playwright() as p:
 for w,h in [(390,844),(1440,900)]:
  for role,path in [('owner','admin'),('cashier','admin'),('superadmin','superadmin'),('seller','seller'),('courier','courier'),('customer','marketplace'),('customer','laundry'),('owner','kasir'),('customer','index')]:
   b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-zygote','--single-process'])
   try:run(b,role,path,w,h)
   finally:b.close()

 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-zygote','--single-process'])
 try:run(b,'courier','courier',390,844,native=True)
 finally:b.close()
 for role,path,w in [('seller','seller',320),('customer','marketplace',320),('seller','seller',390)]:
  b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-zygote','--single-process'])
  try:run(b,role,path,w,844,native=True)
  finally:b.close()
