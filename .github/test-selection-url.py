"""Read-only browser regression for shareable floor/layout URLs.
Run from repo root: python .github/test-selection-url.py [https://www.rezidencealexandra.cz/]
"""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit, parse_qs
import sys
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
class QuietHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)
    def log_message(self, *args):
        pass

server = None
base = sys.argv[1].rstrip('/') + '/' if len(sys.argv)>1 else None
if not base:
    server=ThreadingHTTPServer(('127.0.0.1',0),QuietHandler)
    Thread(target=server.serve_forever,daemon=True).start()
    base=f'http://127.0.0.1:{server.server_port}/'

def params(page):
    return parse_qs(urlsplit(page.url).query)

def ready(page):
    page.wait_for_function("document.querySelector('#floor-explorer').getAttribute('aria-busy') === 'false' && !!window.AlexandraSelectionURL && !!window.AlexandraPicker")
def mode(page,view):
    assert page.locator('#byty').get_attribute('data-purchase-mode') == view
    assert page.locator(f'[data-purchase-view="{view}"]').get_attribute('aria-pressed') == 'true'
def map_state(page,layout,ids):
    mode(page,'model')
    assert page.locator('#floor-explorer').get_attribute('data-step') == '2'
    assert page.locator('#floor-explorer').get_attribute('data-floor') == '6'
    assert page.locator(f'[data-plan-layout="{layout}"]').get_attribute('aria-pressed') == 'true'
    got = page.locator('[data-map-unit][data-filtered="false"]').evaluate_all("(els)=>els.map(e=>+e.dataset.mapUnit).sort((a,b)=>a-b)")
    assert got == ids, got
def catalog_state(page,layout,floor,ids):
    mode(page,'catalog')
    assert page.locator(f'[data-layout="{layout}"]').get_attribute('aria-pressed') == 'true'
    assert page.locator('#floor-filter').input_value() == floor
    got = page.locator('#unit-rows [data-unit]').evaluate_all("(els)=>els.map(e=>+e.dataset.unit).sort((a,b)=>a-b)")
    assert got == ids, got

one=[44,45,47,48,49,50]
two=[42,43,46]
all_six=sorted(one+two+[41])
with sync_playwright() as p:
    chrome=Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')
    browser=p.chromium.launch(headless=True, executable_path=str(chrome) if chrome.exists() else None)
    try:
        context=browser.new_context(viewport={'width':1366,'height':900}, reduced_motion='reduce')
        origin=urlsplit(base).netloc
        context.route("**/*", lambda route: route.continue_() if urlsplit(route.request.url).netloc == origin else route.abort())
        page=context.new_page()
        errors=[]
        page.on('pageerror',lambda e: errors.append(str(e)))
        def open_url(suffix=''):
            page.goto(base+suffix,wait_until='domcontentloaded')
            ready(page)
        open_url()
        mode(page,'model')
        assert page.locator('#floor-explorer').get_attribute('data-step')=='1'
        open_url('?podlazi=6&dispozice=1%2Bkk&utm_source=ads#vyber-v-dome')
        map_state(page,'1+kk',one)
        page.locator('[data-plan-layout="2+kk"]').click()
        map_state(page,'2+kk',two)
        assert params(page)['dispozice']==['2+kk'] and params(page)['utm_source']==['ads']
        page.go_back(); map_state(page,'1+kk',one)
        page.go_forward(); map_state(page,'2+kk',two)
        page.reload(wait_until='domcontentloaded'); ready(page); map_state(page,'2+kk',two)
        page.locator('[data-purchase-view="catalog"]').click()
        catalog_state(page,'2+kk','6',two)
        assert params(page)['zobrazeni']==['prehled-cen'] and page.url.endswith('#cenik')
        page.locator('[data-layout="2,5+kk"]').click()
        catalog_state(page,'2,5+kk','6',[41])
        assert params(page)['dispozice']==['2,5+kk']
        page.go_back(); catalog_state(page,'2+kk','6',two)
        page.go_forward(); catalog_state(page,'2,5+kk','6',[41])
        page.locator('[data-purchase-view="model"]').click(); map_state(page,'2,5+kk',[41])
        assert 'zobrazeni' not in params(page) and params(page)['utm_source']==['ads']
        page.locator('[data-plan-layout="all"]').click(); map_state(page,'all',all_six)
        assert 'dispozice' not in params(page)
        # Native hidden step changes must not lose layout. Select another floor.
        page.locator('#plan-floor-buttons [data-map-floor="5"]').click()
        assert params(page)['podlazi']==['5']
        page.go_back(); map_state(page,'all',all_six)
        # Raw + compatibility, explicit mode with a different fragment, no-mode legacy anchors.
        open_url('?podlazi=6&dispozice=1+kk#vyber-v-dome'); map_state(page,'1+kk',one)
        open_url('?zobrazeni=prehled-cen&podlazi=6&dispozice=2%2C5%2Bkk#vyber-v-dome')
        catalog_state(page,'2,5+kk','6',[41])
        page.locator('#clear-all-filters').click()
        mode(page,'catalog')
        assert page.locator('#unit-rows [data-unit]').count()==51
        assert 'dispozice' not in params(page) and 'podlazi' not in params(page)
        open_url('?podlazi=6&dispozice=2%2Bkk#cenik'); catalog_state(page,'2+kk','6',two)
        open_url('?zobrazeni=prehled-cen&dispozice=invalid&podlazi=99')
        mode(page,'catalog'); assert page.locator('#unit-rows [data-unit]').count()==51
        open_url('?podlazi=99&dispozice=#vyber-v-dome')
        mode(page,'model'); assert page.locator('#floor-explorer').get_attribute('data-step')=='1'
        open_url('?byt=53#vyber-v-dome')
        mode(page,'model')
        assert page.locator('#floor-explorer').get_attribute('data-picked-unit')=='51'
        assert params(page)['byt']==['51']
        assert page.locator('link[rel="canonical"]').get_attribute('href') == 'https://www.rezidencealexandra.cz/'
        assert not errors, errors
        print('Desktop: PASS (default, maps, catalogue, mode switching, history, reload, clear, raw plus, old #cenik, byt=53, UTM, canonical)')
        # Mobile keyboard interaction uses same controls and URL contract.
        mobile=browser.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,device_scale_factor=2,reduced_motion='reduce')
        mobile.route("**/*",lambda route: route.continue_() if urlsplit(route.request.url).netloc==origin else route.abort())
        pg=mobile.new_page()
        pg.goto(base+'?podlazi=6&dispozice=1%2Bkk#vyber-v-dome',wait_until='domcontentloaded'); ready(pg)
        map_state(pg,'1+kk',one)
        target=pg.locator('[data-plan-layout="2+kk"]'); target.focus(); target.press('Enter')
        map_state(pg,'2+kk',two)
        pg.locator('[data-purchase-view="catalog"]').tap()
        catalog_state(pg,'2+kk','6',two)
        pg.locator('#floor-filter').select_option('1')
        catalog_state(pg,'2+kk','1',[])
        assert params(pg)['podlazi']==['1']
        print('Mobile: PASS (390 px, keyboard and touch, filter state)')
    finally:
        browser.close()
if server: server.shutdown()
