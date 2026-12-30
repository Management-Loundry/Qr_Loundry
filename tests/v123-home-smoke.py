"""Read-only browser smoke test: intercept all traffic; use no real customer data."""
import base64
import mimetypes
import os
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect

PUBLIC = Path(__file__).resolve().parents[1] / "public"
ORIGIN = "http://qr-market.test"
# Use a generated 1x1 test image to exercise the image route, not real product photos.
PHOTO = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jH1sAAAAASUVORK5CYII=")
CFG = dict(name="QR Laundry & Toko", color="#ed5a22", logo="", side="", banners=[],
    cats=[{"n":"Sembako"},{"n":"Jajanan"},{"n":"Mainan"},{"n":"Lainnya"}],
    ships=[{"n":"Ambil di toko","fee":0}], pays=[{"n":"COD"}])
PRODUCTS = [
    dict(id=1,name="Beras contoh",cat="Sembako",price=10000,stock=3,img="/api/fixture-photo"),
    dict(id=2,name="Biskuit contoh",cat="Jajanan",price=5000,stock=5,img="")]
AGENT = dict(id="agent-product",name="Kopi agen contoh",store_name="Agen uji",
    price=25000,stock=2,has_image=True,updated_at=1)
OUT = Path(os.environ.get("QR_SMOKE_OUTPUT", "test-results/home"))
OUT.mkdir(parents=True, exist_ok=True)

def run(browser, width, height, empty=False):
    page = browser.new_page(viewport={"width":width,"height":height},device_scale_factor=1)
    errors, writes = [], []
    page.on("pageerror",lambda error: errors.append(str(error)))
    page.on("dialog", lambda dialog: dialog.accept())
    def route(r):
        u = urlparse(r.request.url)
        if u.netloc != "qr-market.test": return r.abort()
        path = u.path
        if path == "/api/toko": return r.fulfill(json={"cfg":CFG,"products":[] if empty else PRODUCTS})
        if path == "/api/market/v08/catalog":return r.fulfill(json={"items":[] if empty else [AGENT]})
        if path in ("/api/fixture-photo","/api/market/v08/catalog/images/agent-product"):return r.fulfill(content_type="image/png",body=PHOTO)
        if path == "/api/toko/order" and r.request.method == "POST":
            writes.append(r.request.post_data_json)
            return r.fulfill(json={"code":"UJI01","total":10000})
        if path == "/api/toko/order/UJI01": return r.fulfill(json={"status":"Baru","total":10000})
        if path.startswith("/api/"):return r.fulfill(status=404,json={"error":"Fixture unavailable"})
        f = PUBLIC / (path.lstrip("/") or "index.html")
        if not f.is_file():return r.fulfill(status=404,body="")
        return r.fulfill(body=f.read_bytes(),content_type=mimetypes.guess_type(f)[0] or "application/octet-stream")
    page.route("**/*",route)
    page.goto(ORIGIN+"/",wait_until="domcontentloaded")
    expect(page.get_by_role("heading",name="Belanja kebutuhan sehari-hari")).to_be_visible()
    expect(page.get_by_role("link",name="Jelajahi marketplace")).to_be_visible()
    expect(page.locator(".feature-services a").first).to_have_attribute("href","/laundry.html")
    if width<=760: expect(page.locator(".home-bottom-nav")).to_be_visible()
    else: expect(page.locator(".home-bottom-nav")).to_be_hidden()
    if empty:
        expect(page.locator("#market-preview-empty")).to_have_text("Belum ada produk agen yang aktif.")
        expect(page.get_by_text("Belum ada produk yang cocok")).to_be_visible()
    else:
        expect(page.locator("#market-preview-grid").get_by_text("Kopi agen contoh")).to_be_visible()
        expect(page.locator("#list").get_by_text("Beras contoh")).to_be_visible()
        expect(page.locator("#list").get_by_text("Biskuit contoh")).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),f"Overflow {width}"
    page.screenshot(path=str(OUT / f"home-{width}x{height}{'-empty' if empty else ''}.png"),full_page=True)
    if not empty:
        page.locator("#cats").get_by_role("button",name="Sembako").click()
        expect(page.locator("#list").get_by_text("Biskuit contoh")).to_have_count(0)
        page.locator("#cats").get_by_role("button",name="Semua").click()
        page.locator("#cari").fill("Beras")
        expect(page.locator("#market-search")).to_have_attribute("href","/marketplace.html?q=Beras")
        expect(page.locator("#list").get_by_text("Biskuit contoh")).to_have_count(0)
        page.locator("#list").get_by_role("button",name="Tambah").click()
        expect(page.locator("#jml")).to_have_text("Keranjang (1)")
        expect(page.locator("#cart")).to_contain_text("Beras contoh")
        page.locator("#n").fill("Pelanggan uji")
        page.locator("#t").fill("08000000000")
        page.locator("#a").fill("Alamat fiktif")
        page.locator("#go").click()
        expect(page.locator("#kd")).to_have_value("UJI01")
        assert len(writes)==1 and writes[0]["pay"]=="COD" and writes[0]["items"]==[{"id":"1","qty":1}], writes
        page.locator("#lc").click()
        expect(page.locator("#st")).to_contain_text("Baru")
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),f"Overflow after order {width}"
    assert not errors,errors
    print(f"PASS {width}x{height} {'empty' if empty else 'catalog + search + checkout'}",flush=True)
    page.close()

with sync_playwright() as p:
    browser=p.chromium.launch(args=["--no-sandbox","--disable-dev-shm-usage"])
    try:
        for width,height in [(320,640),(390,844),(844,390),(1440,900)]:run(browser,width,height)
        run(browser,390,844,empty=True)
    finally:browser.close()
