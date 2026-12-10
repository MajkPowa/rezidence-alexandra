"""Synthetic apartment and parking-state UI tests. No authentication or production writes.
Run from repo root: python .github/test-negotiation-state.py
"""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit
import json
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)
    def log_message(self, *a): pass

server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
Thread(target=server.serve_forever, daemon=True).start()
base = f'http://127.0.0.1:{server.server_port}/'
units = json.loads((ROOT/'data/units.json').read_text(encoding='utf8'))
parking = json.loads((ROOT/'data/parking.json').read_text(encoding='utf8'))['spaces']
def entry(status='available'):
    return dict(status=status, revision=1, updatedAt=1796810000000)
unit_records = {f"byt{u['id']:02}":entry() for u in units}
unit_records['byt42']=entry('reserved')
unit_records['byt43']=entry('sold')
park_records = {p['id']:entry() for p in parking}
admin_records = {str(u['id']):unit_records[f"byt{u['id']:02}"] for u in units} | park_records
mock_service = '''
const data = RECORDS;
export const watchSession = cb => setTimeout(() => cb({uid:'synthetic', email:'test@example.test'}), 0);
export const canEdit = async () => true;
export const listenConnection = cb => { cb(true); return () => {}; };
export const read = async () => structuredClone(data);
export const saveStatus = async (id, status, previous) => {
  data[id] = { ...previous, status, revision: previous.revision+1 };
  return {conflict:false};
};
'''.replace('RECORDS', json.dumps(admin_records))
admin_doc = (ROOT/'administrace/index.html').read_text(encoding='utf8').replace(
    'name="firebase-web-api-key" content=""', 'name="firebase-web-api-key" content="synthetic-test"')
def handler(route):
    url = urlsplit(route.request.url)
    if url.netloc == urlsplit(base).netloc:
        if url.path == '/administrace/':
            return route.fulfill(status=200, content_type='text/html; charset=utf-8', body=admin_doc)
        if url.path == '/administrace/service.js':
            return route.fulfill(status=200, content_type='text/javascript', body=mock_service)
        return route.continue_()
    if url.netloc == 'rezidence-alexandra-sprava-default-rtdb.europe-west1.firebasedatabase.app':
        assert route.request.method == 'GET', "No live writes"
        if url.path == '/units.json':
            return route.fulfill(status=200, content_type='application/json', body=json.dumps(unit_records))
        if url.path == '/parking.json':
            return route.fulfill(status=200, content_type='application/json', body=json.dumps(park_records))
    return route.abort()

try:
    with sync_playwright() as p:
        chrome = Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')
        browser = p.chromium.launch(headless=True, executable_path=str(chrome) if chrome.exists() else None)
        try:
            for width, height in [(1366,900),(390,844)]:
                context = browser.new_context(viewport={'width':width, 'height':height}, reduced_motion='reduce')
                context.route("**/*", handler)
                adm = context.new_page()
                errors = []
                adm.on('pageerror', lambda err: errors.append(str(err)))
                adm.goto(base+'administrace/', wait_until='domcontentloaded')
                adm.locator('#rows [data-edit="44"]').wait_for()
                assert adm.locator('#counts [data-status="all"] strong').inner_text() == '51'
                adm.locator('#rows [data-edit="44"]').click()
                adm.locator('#choices [value="in_negotiation"]').check()
                adm.locator('#save').click()
                adm.locator('#edit').wait_for(state='hidden')
                assert adm.locator('#counts [data-status="in_negotiation"] strong').inner_text() == '1'
                adm.locator('#counts [data-status="in_negotiation"]').click()
                assert adm.locator('#rows tr').count() == 1
                assert adm.locator('#rows tr .pill').inner_text() == 'V jednání'
                adm.locator('[data-collection="parking"]').click()
                assert adm.locator('#counts [data-status="in_negotiation"]').is_visible()
                assert adm.locator('#counts [data-status="in_negotiation"] strong').inner_text() == '0'
                for parking_id in ('P1', 'G1'):
                    adm.locator(f'#rows [data-edit="{parking_id}"]').click()
                    assert adm.locator('#negotiation-choice').is_visible()
                    assert adm.locator('#choices [value="in_negotiation"]').is_enabled()
                    adm.locator('#choices [value="in_negotiation"]').check()
                    adm.locator('#save').click()
                    adm.locator('#edit').wait_for(state='hidden')
                assert adm.locator('#counts [data-status="in_negotiation"] strong').inner_text() == '2'
                adm.locator('#counts [data-status="in_negotiation"]').click()
                assert adm.locator('#rows tr').count() == 2
                assert adm.locator('#rows tr .pill').all_inner_texts() == ['V jednání','V jednání']
                adm.locator('#rows [data-edit="P1"]').click()
                assert adm.locator('#choices [value="in_negotiation"]').is_checked()
                adm.locator('#choices [value="reserved"]').check()
                adm.locator('#save').click()
                adm.locator('#edit').wait_for(state='hidden')
                assert adm.locator('#counts [data-status="in_negotiation"] strong').inner_text() == '1'
                assert adm.locator('#rows tr').count() == 1
                assert adm.locator('#rows [data-edit="G1"]').is_visible()
                adm.locator('[data-collection="units"]').click()
                assert adm.locator('#counts [data-status="in_negotiation"]').is_visible()
                # Public read of the synthetic new state. No production state changes.
                unit_records['byt44']=entry('in_negotiation')
                page=context.new_page()
                page.on('pageerror', lambda err: errors.append(str(err)))
                page.goto(base+'?podlazi=6#vyber-v-dome', wait_until='domcontentloaded')
                page.wait_for_function("document.querySelector('#floor-explorer').getAttribute('aria-busy') === 'false' && window.AlexandraInventory.status({id:44}).key==='in_negotiation'")
                assert page.locator('[data-map-unit="44"]').get_attribute('data-status')=='in_negotiation'
                assert 'V jednání' in page.locator('[data-map-unit="44"]').get_attribute('aria-label')
                assert page.locator('#legend-in_negotiation').inner_text()=='1'
                page.locator('[data-purchase-view="catalog"]').click()
                page.locator('.advanced-filters summary').click()
                page.locator('#status-filter').select_option('in_negotiation')
                row = page.locator('#unit-rows tr')
                assert row.count()==1 and 'V jednání' in row.inner_text()
                row.locator('[data-unit="44"]').click()
                assert 'V jednání' in page.locator('#map-unit-card .status-badge').inner_text()
                page.locator('#map-unit-card button[aria-controls="unit-dialog"]').click()
                assert 'V jednání' in page.locator('#unit-dialog .detail-heading .status-badge').inner_text()
                assert page.locator('#inquire-unit').is_visible()  # Existing inquiry behaviour is unchanged.
                assert 'V jednání' in page.locator('#unit-dialog [data-detail-neighbor="44"]').get_attribute('aria-label')
                # Both parking types use the same live parser and presentation while other rows remain available.
                park_records['P1']=entry('in_negotiation')
                park_records['G1']=entry('in_negotiation')
                park_records['P2']=entry('reserved')
                park_records['P3']=entry('sold')
                for parking_id in ('P1','G1'):
                    public=context.new_page()
                    public.on('pageerror', lambda err: errors.append(str(err)))
                    public.goto(base+f'?parkovani={parking_id}#parkovani', wait_until='domcontentloaded')
                    public.wait_for_function(f"window.AlexandraInventory?.parkingStatus('{parking_id}').key==='in_negotiation'")
                    bay=public.locator(f'#parking-map [data-parking-id="{parking_id}"]')
                    assert bay.get_attribute('data-status')=='in_negotiation'
                    assert 'V jednání' in bay.get_attribute('aria-label')
                    assert bay.locator('.parking-bay').evaluate('(el)=>getComputedStyle(el).fill')=='rgb(49, 93, 139)'
                    assert public.locator('#parking-detail .status-badge').inner_text()=='V jednání'
                    assert 'V jednání' in public.locator('.parking-legend').inner_text()
                    assert public.locator('#parking-detail [data-parking-inquiry]').inner_text().startswith('Ověřit možnosti parkování')
                    public.close()
                assert not errors, errors
                print(f'PASS {width}px: admin apartment/parking/garage edit and filtering, parking map, color, detail, legend, existing CTA, apartment floor/list/detail')
                unit_records['byt44']=entry()
                for parking_id in ('P1','G1','P2','P3'):
                    park_records[parking_id]=entry()
                context.close()
        finally:
            browser.close()
finally:
    server.shutdown()

