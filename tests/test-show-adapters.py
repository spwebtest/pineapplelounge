"""Offline regression of the three real host pages with synthetic media and session flags.
No real sign-in, storage, uploads, CDN fetching, group messages or screenshot export."""
from pathlib import Path
from tempfile import TemporaryDirectory
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
import os, shutil, subprocess
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parent.parent
pages=('polo-game-host.html','pineapple-catchphrase.html','pineapple-fortunes.html')
assets=('game-show-media.js','prepared-game-library.js','presentation-share.js','presentation-common.css')
with TemporaryDirectory() as temp:
    fixture=Path(temp)
    for name in pages+assets:
        shutil.copy(root/name,fixture/name)
    (fixture/'game-media-storage.js').write_text("""
    window.PineMedia={
      status:async(g,k)=>({state:['intro','closing-video','winner-video','background'].includes(k)?'saved':'missing'}),
      url:async(g,k)=>{if(k==='header')throw Error('No fixture header');return k==='background'?'sound.wav':'clip.webm';}
    };
    """)
    (fixture/'hidden-games.html').write_text('<p>Locked fixture</p>')
    subprocess.run(['ffmpeg','-loglevel','error','-f','lavfi','-i','color=c=blue:s=160x90:r=25','-t','1','-c:v','libvpx','-pix_fmt','yuv420p',str(fixture/'clip.webm')],check=True)
    subprocess.run(['ffmpeg','-loglevel','error','-f','lavfi','-i','sine=frequency=440','-t','0.5',str(fixture/'sound.wav')],check=True)
    server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=temp))
    Thread(target=server.serve_forever,daemon=True).start()
    base=f'http://127.0.0.1:{server.server_port}'
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get('PINE_CHROMIUM') or None,args=['--no-sandbox'])
        for width,height in [(390,844),(1280,900)]:
            for name in pages:
                ctx=browser.new_context(viewport={'width':width,'height':height})
                external=[]
                def route_request(route):
                    if route.request.url.startswith(base+'/'): route.continue_()
                    else:
                        external.append(route.request.url)
                        # CDN screenshot library is not exercised; all other remote requests blocked.
                        if route.request.url.startswith('https://cdn.jsdelivr.net/') and route.request.resource_type=='script':
                            route.fulfill(status=200,content_type='application/javascript',body='/* offline fixture */')
                        else: route.abort()
                ctx.route('**/*',route_request)
                ctx.add_init_script("""sessionStorage.setItem('pineappleHostUnlocked','yes');
                    localStorage.setItem('pineappleHostPin','fixture-only');
                    // Count media cleanup without creating extra audio or changing the playback implementation.
                    window.fixturePauses=0;
                    const pause=HTMLMediaElement.prototype.pause;
                    HTMLMediaElement.prototype.pause=function(){window.fixturePauses++;return pause.call(this)};""")
                page=ctx.new_page()
                errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
                page.goto(base+'/'+name)
                panel=page.locator('.pine-show-media')
                assert panel.count()==1,(name,'missing or duplicate panel')
                panel.locator('summary').first.click()
                panel.get_by_role('button',name='Check saved media').click()
                page.wait_for_function("document.querySelector('.pine-show-media [data-status]').textContent.includes('4 media files')")
                panel.get_by_text('Preview and playback settings').click()
                panel.get_by_role('button',name='Preview intro').click()
                assert page.locator('.pine-show-overlay video').count()==1
                page.get_by_role('button',name='Close preview').click()
                assert page.locator('.pine-show-overlay').count()==0
                if name==pages[0]:
                    page.locator('#bulk').fill('Test Pal One, Test Pal Two, Test Pal Three')
                    page.locator('#import').click()
                    page.locator('#start').click()
                    assert page.locator('#controls .pine-show-media').count()==1
                    assert page.evaluate('phase')=='allocate'
                    page.locator('#lock').click()
                    assert page.evaluate('phase')=='guess'
                    old=page.locator('#heading').inner_text()
                    back='#back'
                    is_show="document.querySelector('#controls').hidden && !document.querySelector('#back').hidden"
                    state=lambda: page.locator('#heading').inner_text()
                elif name==pages[1]:
                    page.locator('#player').fill('Test Pal')
                    page.locator('#add').click()
                    page.locator('#scores').get_by_role('button',name='+3',exact=True).click()
                    old=page.locator('#scores').inner_text()
                    back='#back'
                    is_show="document.body.classList.contains('show')"
                    state=lambda: page.locator('#scores').inner_text()
                else:
                    page.locator('#player').fill('Test Pal')
                    page.locator('#addScore').click()
                    page.locator('#answerControls button').first.click()
                    old=(page.locator('#scores').inner_text(),page.locator('#total').inner_text())
                    back='#backHost'
                    is_show="document.body.classList.contains('boardOnly')"
                    state=lambda: (page.locator('#scores').inner_text(),page.locator('#total').inner_text())
                panel.get_by_role('button',name='Play opening intro').click()
                page.get_by_role('button',name='Continue / skip').click()
                page.wait_for_function(is_show)
                assert not panel.is_visible(),(name,'host media tools visible in presentation')
                before=page.evaluate('fixturePauses')
                page.locator(back).click()
                page.wait_for_function('!('+is_show+')')
                assert page.evaluate('fixturePauses')>before,(name,'no media cleanup')
                assert panel.is_visible() and state()==old,(name,'state changed on return')
                panel.get_by_role('button',name='Preview outro').click()
                page.get_by_role('button',name='Cancel',exact=True).click()
                assert state()==old and page.locator('.pine-show-overlay').count()==0
                panel.get_by_role('button',name='Closing screen').click()
                page.get_by_role('button',name='Continue / skip').click()
                page.wait_for_function(is_show)
                page.locator(back).click()
                page.wait_for_function('!('+is_show+')')
                assert state()==old
                assert not errors,(name,width,errors)
                assert all(u.startswith('https://cdn.jsdelivr.net/') for u in external),(name,external)
                print(f'PASS real host adapter: {name} {width}x{height}; preview, intro, return, outro, game state')
                ctx.close()
        # Access gate check in a fresh context, without the fixture host flags.
        ctx=browser.new_context()
        ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
        page=ctx.new_page();page.goto(base+'/'+pages[0])
        assert page.locator('#gate').is_visible() and page.locator('.pine-show-media').count()==0
        for name in pages[1:]:
            page.goto(base+'/'+name)
            page.wait_for_url('**/hidden-games.html')
            assert page.locator('.pine-show-media').count()==0
        ctx.close();browser.close()
    server.shutdown()
print('PASS: locked routes do not show the host media panel (local fixture flags, not real auth)')
