"""Browser smoke test against the standalone manager; no production I/O."""
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
import os
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parent.parent
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=root))
Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_port}'
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('PINE_CHROMIUM') or None,args=['--no-sandbox'])
    for width,height in [(390,844),(1280,900)]:
        ctx=browser.new_context(viewport={'width':width,'height':height})
        external=[]
        def route(r):
            if r.request.url.startswith(base+'/'):r.continue_()
            else:external.append(r.request.url);r.abort()
        ctx.route('**/*',route)
        page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(base+'/game-component-manager.html')
        assert page.locator('#draftCount').inner_text()=='0'
        assert page.locator('#games .game').count()>100
        assert 'master catalogue entries' in page.locator('#catalogueInfo').inner_text()
        page.locator('#category').select_option('Results')
        assert page.locator('#components .prototype').count()==4
        assert page.locator('#components .tested').count()==0
        page.locator('#category').select_option('Players')
        assert page.locator('#components .prototype').count()==3
        assert page.locator('#components .tested').count()==0
        page.locator('#category').select_option('all')
        page.locator('#gameScope').select_option('pilot')
        assert page.locator('#games .game').count()==8
        page.locator('#gameScope').select_option('historical')
        assert page.locator('#games .game').count()>0
        assert not page.get_by_role('checkbox',name='Select Polo – Kiss or Miss',exact=True).count()
        page.locator('#gameScope').select_option('current')
        assert page.locator('#add').is_disabled()
        page.get_by_role('checkbox',name='Select Polo – Kiss or Miss',exact=True).check()
        page.get_by_role('checkbox',name='Select Pineapple Catchphrase',exact=True).check()
        page.get_by_role('checkbox',name='Select Intro video',exact=True).check()
        page.get_by_role('button',name='Add to draft').click()
        assert page.locator('#draftCount').inner_text()=='2' and page.locator('#testedCount').inner_text()=='2'
        page.get_by_role('button',name='Add to draft').click()
        assert page.locator('#draftCount').inner_text()=='2'
        assert page.evaluate("localStorage.getItem('pineapple.component-manager.drafts.v1')") is None
        page.get_by_role('button',name='Save draft on device').click()
        page.reload()
        assert page.locator('#draftCount').inner_text()=='2'
        page.get_by_role('checkbox',name='Select Polo – Kiss or Miss',exact=True).check()
        page.get_by_role('checkbox',name='Select Intro video',exact=True).check()
        page.get_by_role('button',name='Remove from draft').click()
        assert page.locator('#draftCount').inner_text()=='1'
        page.locator('#gameSearch').fill('Toybox')
        assert page.locator('#selectedCount').inner_text()=='0'
        page.get_by_role('button',name='Select all shown').click()
        page.locator('#category').select_option('Participation')
        page.get_by_role('checkbox',name='Select Secret Guess',exact=True).check()
        page.get_by_role('button',name='Add to draft').click()
        assert page.locator('#draftCount').inner_text()=='2'
        assert page.locator('#testedCount').inner_text()=='1'
        page.locator('#statusFilter').select_option('planned')
        assert page.locator('#add').is_disabled()
        page.get_by_role('button',name='Save draft on device').click()
        assert page.evaluate("JSON.parse(localStorage.getItem('pineapple.component-manager.drafts.v1')).assignments['concept-toybox']")==['secret-guess']
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"),'horizontal overflow'
        # An existing local draft for a removed catalogue row is retained, not overwritten.
        page.evaluate("const k='pineapple.component-manager.drafts.v1';const d=JSON.parse(localStorage.getItem(k));d.assignments['catalogue:Retired%20Game']=['intro'];localStorage.setItem(k,JSON.stringify(d));")
        page.reload()
        assert 'unavailable draft keys retained' in page.locator('#catalogueInfo').inner_text()
        page.locator('#gameSearch').fill('Christmas Quiz')
        page.get_by_role('checkbox',name='Select Christmas Quiz',exact=True).check()
        page.get_by_role('checkbox',name='Select Intro video',exact=True).check()
        page.get_by_role('button',name='Add to draft').click()
        page.get_by_role('button',name='Save draft on device').click()
        assert page.evaluate("JSON.parse(localStorage.getItem('pineapple.component-manager.drafts.v1')).assignments['catalogue:Retired%20Game']")==['intro']
        assert page.evaluate("JSON.parse(localStorage.getItem('pineapple.component-manager.drafts.v1')).assignments['catalogue:Christmas%20Quiz']")==['intro']
        assert not errors and not external,(errors,external)
        print(f'PASS component manager {width}x{height}: select, bulk add, idempotence, save/reload, scoped remove, filters, test status, no overflow or external requests')
        ctx.close()
    browser.close()
server.shutdown()

