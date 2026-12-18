"""Local Chromium smoke test of PineShow with fixture media (no account or network)."""
from pathlib import Path
from tempfile import TemporaryDirectory
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
import os, shutil, subprocess
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parent
player=root/'game-show-media.js'
if not player.exists(): player=root.parent/'game-show-media.js'
with TemporaryDirectory() as temp:
    fixture=Path(temp)
    shutil.copy(player,fixture/'game-show-media.js')
    subprocess.run(['ffmpeg','-loglevel','error','-f','lavfi','-i','color=c=blue:s=160x90:r=25','-t','0.6','-c:v','libvpx','-pix_fmt','yuv420p',str(fixture/'clip.webm')],check=True)
    subprocess.run(['ffmpeg','-loglevel','error','-f','lavfi','-i','sine=frequency=440','-t','0.5',str(fixture/'sound.wav')],check=True)
    (fixture/'index.html').write_text("""<main id="host"></main><script>
    let enters=0, mode='full', checks=0;
    window.PineMedia={status:async(g,k)=>{checks++;return {state:mode==='missing'?'missing':(['intro','closing-video','background','winner-video'].includes(k)?'saved':'missing')}},url:async(g,k)=>k==='background'?'sound.wav':mode==='bad'?'invalid.webm':'clip.webm'};
    </script><script src="game-show-media.js"></script><script>window.show=PineShow({game:'test',title:'Test Game',host:document.querySelector('main'),enter:()=>enters++,winners:()=> 'Test Pal'});show.panel.open=true;</script>""")
    server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=temp))
    Thread(target=server.serve_forever,daemon=True).start()
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get('PINE_CHROMIUM') or None,args=['--no-sandbox'])
        page=browser.new_page(viewport={'width':390,'height':844})
        errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(f'http://127.0.0.1:{server.server_port}')
        page.get_by_role('button',name='Play opening intro').click()
        assert 'Check saved media' in page.locator('[data-status]').inner_text()
        page.get_by_role('button',name='Check saved media').click()
        page.wait_for_function("document.querySelector('[data-status]').textContent.includes('4 media files')")
        page.get_by_text('Preview and playback settings').click()
        page.get_by_role('button',name='Preview intro').click()
        page.locator('.pine-show-overlay video').wait_for(timeout=5000)
        page.wait_for_timeout(900)
        assert page.evaluate('enters')==0
        assert page.locator('.pine-show-overlay').count()==1
        page.get_by_role('button',name='Close preview').click()
        page.get_by_role('button',name='Play opening intro').click()
        page.wait_for_function('enters===1')
        assert page.locator('.pine-show-overlay').count()==0
        page.get_by_role('button',name='Preview outro').click()
        assert page.locator('.pine-show-overlay video').count()==1
        assert page.locator('.pine-show-overlay').bounding_box()['width']==390
        page.keyboard.press('Escape')
        assert page.evaluate('enters')==1
        page.get_by_role('button',name='Closing screen').click()
        page.get_by_role('button',name='Continue / skip').click()
        assert page.evaluate('enters')==2
        page.evaluate("mode='missing'")
        page.get_by_role('button',name='Check saved media').click()
        page.wait_for_function("document.querySelector('[data-status]').textContent.includes('0 media files')")
        page.get_by_role('button',name='Play opening intro').click()
        assert 'No media assigned' in page.locator('.pine-show-overlay').inner_text()
        page.get_by_role('button',name='Cancel',exact=True).click()
        assert page.evaluate('enters')==2
        page.evaluate("mode='bad'")
        page.get_by_role('button',name='Check saved media').click()
        page.wait_for_function("document.querySelector('[data-status]').textContent.includes('4 media files')")
        page.get_by_role('button',name='Play opening intro').click()
        page.wait_for_function("document.querySelector('.pine-show-overlay').textContent.includes('No media assigned')")
        page.evaluate('show.stop()')
        assert page.locator('.pine-show-overlay').count()==0
        assert page.evaluate('enters')==2
        assert not errors,errors
        browser.close()
    server.shutdown()
print('PASS: portrait preview, manual/natural completion, cancellation, missing/broken media, stop, no page errors')
