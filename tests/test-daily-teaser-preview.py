"""Browser tests of disposable loopback teaser fixture. No real credentials or network."""
import json, os, subprocess
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
from playwright.sync_api import sync_playwright, expect
root = Path(__file__).resolve().parent.parent
server = subprocess.Popen(['node', 'tests/fixtures/daily-teaser-preview-server.mjs'], cwd=root, stdout=subprocess.PIPE, text=True)
static = ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=root))
Thread(target=static.serve_forever,daemon=True).start()
try:
    info=json.loads(server.stdout.readline())
    base=f"http://127.0.0.1:{info['port']}"
    static_base=f"http://127.0.0.1:{static.server_port}"
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get('PINE_CHROMIUM') or None,args=['--no-sandbox'])
        for i,(width,height) in enumerate([(390,844),(1280,900)]):
            ctx=browser.new_context(viewport={'width':width,'height':height}); errors=[]; external=[]
            def route(r):
                if r.request.url.startswith(base+'/') or r.request.url.startswith(static_base+'/'):r.continue_()
                else:external.append(r.request.url);r.abort()
            ctx.route('**/*',route)
            page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
            page.goto(static_base+'/daily-teaser-preview.html')
            assert page.locator('#example').is_visible()
            assert page.locator('#workspace').is_hidden()
            page.goto(base+'/daily-teaser-preview.html')
            day=f'2026-12-{20+i}'
            page.locator('#day').fill(day)
            page.locator('#preview').click()
            expect(page.locator("#status")).to_contain_text("Could not")
            page.evaluate("(token)=>sessionStorage.setItem('pine.teaser.fixture',token)",info['token'])
            page.reload()
            page.locator('#day').fill(day)
            page.locator('#preview').click()
            expect(page.locator("#selection")).to_contain_text("Proposed")
            assert page.locator('#reserve').is_visible()
            assert page.locator('#clue').inner_text() in ['I have keys but no locks. What am I?','I travel around the world while staying in a corner.']
            assert '07:00' in page.locator('#timeline').inner_text() and 'Host-controlled' in page.locator('#timeline').inner_text()
            page.locator('#reserve').click()
            expect(page.locator("#selection")).to_contain_text("saved")
            page.reload();page.locator('#day').fill(day);page.locator('#preview').click()
            expect(page.locator("#selection")).to_contain_text("saved")
            page.once('dialog',lambda d:d.accept())
            page.locator('#cancel').click()
            expect(page.locator("#selection")).to_have_text("Cancelled")
            page.locator('#preview').click()
            expect(page.locator("#status")).to_have_text("Preview ready.")
            assert page.locator('#reserve').is_hidden()
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
            assert not errors and not external,(errors,external)
            assert not any(x in page.locator('body').inner_text() for x in ['piano','stamp','UNAPPROVED TEST CLUE','I can play music.'])
            # Inspect API payloads directly rather than relying on Chromium retaining
            # response bodies after navigation. A different date avoids UI side effects.
            api_date=f'2027-01-{10+i}'
            headers={'Authorization':'Bearer '+info['token'],'Origin':base,'Content-Type':'application/json'}
            def api(action,body):
                response=ctx.request.post(base+'/fixture/'+action,data=body,headers=headers)
                assert response.ok, response.status
                result=response.json()
                raw=json.dumps(result)
                assert not any(x in raw for x in ['piano','stamp','UNAPPROVED TEST CLUE','I can play music.','"answer"','"variants"'])
                return result
            suggestion=api('preview',{'date':api_date})
            assert suggestion['status']=='proposed'
            expected={k:suggestion[k] for k in ['teaserId','revision']}
            assert api('reserve',{'date':api_date,'expected':expected})['status']=='reserved'
            assert api('cancel',{'date':api_date})['status']=='cancelled'
            ctx.close()
            print(f'PASS {width}x{height}: static example, auth denied, preview, save, reload, cancel, no disclosure/overflow/external requests')
        browser.close()
finally:
    static.shutdown()
    server.terminate();server.wait(timeout=10)
