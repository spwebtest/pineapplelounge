"""Fictional results board regression; no external network or real player data."""
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parent.parent
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=root))
Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_port}'
with sync_playwright() as p:
    browser=p.chromium.launch(args=['--no-sandbox'])
    for width,height in [(390,844),(1280,900)]:
        ctx=browser.new_context(viewport={'width':width,'height':height})
        external=[]
        def route(r):
            if r.request.url.startswith(base+'/'):r.continue_()
            else:external.append(r.request.url);r.abort()
        ctx.route('**/*',route)
        page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(base+'/game-results-preview.html')
        assert page.locator('.results-empty').is_visible()
        assert not page.locator('.results-table').count()
        page.get_by_role('button',name='Round 1').click()
        assert page.locator('.results-points').all_inner_texts()==['2','1','0']
        assert not page.locator('.results-winner').count()
        page.get_by_role('button',name='Final results').click()
        assert page.locator('.results-winner h2').inner_text()=='🏆 Joint winners'
        assert page.locator('.results-points').all_inner_texts()==['3','3','0']
        assert page.locator('tbody tr td:first-child').all_inner_texts()==['1','1','3']
        page.get_by_role('button',name='Team results').click()
        assert page.locator('.results-winner h2').inner_text()=='🏆 Winner'
        assert 'Sapphire' in page.locator('.results-winner').inner_text()
        assert page.locator('.results-points').all_inner_texts()==['8','7']
        assert page.locator('thead th').all_inner_texts()==['Rank','Team','Correct','Points']
        page.get_by_role('button',name='Round 1').click()
        assert page.locator('.results-points').all_inner_texts()==['3','2']
        assert not page.locator('.results-winner').count()
        page.get_by_role('button',name='Individual results').click()
        assert page.locator('.results-points').all_inner_texts()==['2','1','0']
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        page.evaluate("""PineResultsBoard.render(document.querySelector('#board'),{revealedRounds:1,rows:[{rank:1,alias:'<img src=x onerror=alert(1)>',correct:1,points:1,playerId:'SECRET',guess:'PRIVATE'}]},{final:true})""")
        assert page.locator('.results-alias').inner_text()=='<img src=x onerror=alert(1)>'
        assert not page.locator('#board img').count()
        assert 'SECRET' not in page.locator('#board').inner_text() and 'PRIVATE' not in page.locator('#board').inner_text()
        page.get_by_role('button',name='Before reveal').click()
        assert page.locator('.results-empty').is_visible()
        assert not errors and not external,(errors,external)
        assert page.evaluate("localStorage.length===0")
        print(f'PASS results preview {width}x{height}: reveal stages, joint winners, literal aliases, no private fields or external requests')
        ctx.close()
    browser.close()
server.shutdown()
