"""Exercise the actual artwork picker with fixture storage and no network."""
import shutil
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parent.parent
SITE = 'https://fixture.invalid'
MOCK = """
const sample='data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
window.saves=[];
window.PineMedia={standardSlots:[],catalogue:async()=>[],prepared:async()=>[],artworkFiles:async(id,cue)=>{
 if(cue==='thumbnail'&&id==='daily-teaser'||id==='lock-in-movie')return [];
 return [{artworkGame:id,name:'1797000000000-test.png'}];
},artworkFileUrl:async()=>sample,assignArtwork:async(id,cue,file)=>{saves.push([id,cue]);return {url:sample}},inboxList:async()=>[],audioLibraryUpload:async()=>null,audioLibraryList:async()=>[]};
"""

def route(r):
    url=urlsplit(r.request.url)
    name=url.path[1:]
    if url.netloc!='fixture.invalid':
        return r.abort()
    if name=='game-media-storage.js':
        return r.fulfill(body=MOCK,content_type='application/javascript')
    if name in ('game-media-lab.html','game-artwork-library.html','master-games.js'):
        return r.fulfill(path=ROOT/name,content_type='text/html; charset=utf-8' if name.endswith('.html') else 'application/javascript')
    r.abort()

def check(browser, width):
    p=browser.new_page(viewport={'width':width,'height':850})
    p.set_default_timeout(6000)
    errors=[]
    p.on('pageerror',lambda e: errors.append(str(e)))
    p.route('**/*',route)
    p.goto(SITE+'/game-artwork-library.html')
    p.get_by_role('link', name='Bot posters', exact=True).click()
    p.wait_for_url('**/game-media-lab.html?artwork=bot')
    cards=p.locator('#thumbCards .art-game-card')
    expect(cards).to_have_count(3)
    expect(cards.nth(2)).to_contain_text('Text only')
    expect(p.locator('#thumbVersion')).to_have_value('thumbnail')
    expect(p.locator('#thumbCards img')).to_have_count(2)
    print('Loaded',width,errors,flush=True)
    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),p.evaluate('document.documentElement.scrollWidth')
    for cue,label,n in [('thumbnail-alternative','Save alternative',3),('thumbnail','Save original',2)]:
        p.select_option('#thumbVersion',cue)
        expect(p.locator('#thumbCards img')).to_have_count(n)
        daily=cards.nth(2)
        daily.locator('summary').click()
        daily.locator('input[type=file]').set_input_files({'name':'test.png','mimeType':'image/png','buffer':b'fixture'})
        daily.get_by_role('button',name=label,exact=True).click()
        assert p.evaluate('saves.at(-1)')==['daily-teaser',cue]
    p.goto(SITE+'/game-media-lab.html')
    assert p.evaluate("async()=> (await PineArtworkGames()).games.filter(g=>g.id==='daily-teaser').length")==1
    assert not errors,errors
    p.close()
    print('PASS poster picker at',width,flush=True)

with sync_playwright() as api:
    browser=api.chromium.launch(executable_path=shutil.which('google-chrome') or shutil.which('chromium'),args=['--no-sandbox'])
    for viewport in [390,1280]:
        check(browser,viewport)
    browser.close()
