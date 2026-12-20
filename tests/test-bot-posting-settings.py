"""Isolated browser fixture: draft settings never publish or contact APIs."""
from pathlib import Path
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from threading import Thread
from playwright.sync_api import sync_playwright
import os

root=Path(__file__).resolve().parents[1]
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=str(root)))
Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/bot-posting-settings.html'
try:
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox'])
        page=browser.new_page(viewport={'width':1280,'height':900})
        external=[]
        page.on('request',lambda req: external.append(req.url) if not req.url.startswith(f'http://127.0.0.1:{server.server_port}/') else None)
        page.goto(url)
        assert page.locator('article').count()==6
        assert page.locator('input[type=checkbox]:checked').count()==0
        teaser=page.locator('article').filter(has_text='Daily Teaser')
        teaser.get_by_text('Include in draft plan').click()
        teaser.get_by_label('Posting time (UK)').fill('08:15')
        teaser.get_by_label('Reveal time (UK)').fill('21:00')
        page.get_by_role('button',name='Save draft plan').click()
        assert 'No Telegram settings changed' in page.locator('#status').inner_text()
        page.reload()
        teaser=page.locator('article').filter(has_text='Daily Teaser')
        assert teaser.locator('input[type=checkbox]').is_checked()
        assert teaser.get_by_label('Posting time (UK)').input_value()=='08:15'
        page.get_by_role('button',name='Pause draft plan').click()
        assert teaser.locator('.next').inner_text()=='Draft paused'
        page.get_by_role('button',name='Resume draft plan').click()
        assert 'Proposed next:' in teaser.locator('.next').inner_text()
        for width in [1280,390]:
            page.set_viewport_size({'width':width,'height':850})
            assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
        assert len(external)==0,external
        browser.close()
finally:
    server.shutdown()
print('PASS compact desktop/mobile, device-local save/reload, draft pause/resume, no external requests.')
