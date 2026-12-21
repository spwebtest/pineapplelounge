"""Offline Creative Hub routing rehearsal. Uses synthetic data and no credentials."""
import shutil
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parent.parent
SITE = 'https://fixture.invalid'
GALLERY = SITE + '/game-media-lab.html?artwork=gallery'
PAGES = ['game-media-lab.html', 'game-format-builder.html', 'square-reveal-host.html', 'pineapple-match-lab.html', 'screenshot-game-host.html']
MOCK = """
const rounds=[
 ['location','lockin',"Where's Scotty"],['movie','lockin','Guess the Movie'],
 ['movie-grid','square','Guess the Movie'],['scotty-grid','square',"Where's Scotty"],
 ['singer','lockin','Guess the Celebrity'],['star','square','Mystery Celebrity']
].map(([id,game,variant])=>({game_id:id,rounds:[{title:id,status:'Draft',format:{
 game,variant,theme:'pineapple',title:'Fixture',answer:'Fixture answer',items:['one','two','three','four','five','six'],
 grid:12,shape:'Landscape',pictureNote:'Synthetic'
}}]}));
// Synthetic metadata covers every active saved format and variant without using private answers.
for(const [id,game,variant,n] of [
 ['ladder','ladder','Classic',1],['mayhem','memory','Memory Mayhem',1],
 ['missing','memory',"What's Missing?",1],['wordle','wordle','5 letters',1],
 ['scramble','wordplay','Word Scramble',13],['letter','wordplay','Missing Letters',1],
 ['emoji','screenshot','Emoji Decoder',10],['drop','screenshot','Drop a Letter',10]
]){
 for(let i=0;i<n;i++)rounds.push({game_id:id+i,rounds:[{status:'Draft',title:'Synthetic '+id+i,format:{game,variant,
   theme:'pineapple',items:[{question:'Synthetic '+id+i,answer:'Hidden reply'}]}}]});
}
window.PineMedia={
 standardSlots:[],catalogue:async()=>[],prepared:async()=>rounds,
 status:async()=>({state:'missing'}),url:async()=>{throw Error('No saved header')},
 artworkFiles:async()=>[],inboxList:async()=>[],audioLibraryUpload:async()=>null,audioLibraryList:async()=>[]
};
"""


def route(r):
    url = urlsplit(r.request.url)
    name = url.path[1:]
    if url.netloc != 'fixture.invalid' or r.request.method != 'GET':
        return r.abort()
    if name in PAGES:
        return r.fulfill(path=ROOT / name, content_type='text/html; charset=utf-8')
    if name == 'game-media-storage.js':
        return r.fulfill(body=MOCK, content_type='application/javascript')
    if name == 'master-games.js':
        return r.fulfill(path=ROOT / name, content_type='application/javascript')
    if name == 'assets/members.json':
        return r.fulfill(json={'members': []})
    return r.abort()


def check(browser, width):
    page = browser.new_page(viewport={'width': width, 'height': 840}, service_workers='block')
    page.set_default_timeout(8000)
    page.route('**/*', route)
    page.add_init_script("""
      if(location.origin==='https://fixture.invalid'){
       sessionStorage.setItem('pineappleHostUnlocked','yes');
       localStorage.setItem('pineappleHostPin','fixture');
       const key='pineappleBuilderDraft:lock:resume';
       if(!localStorage.getItem(key))localStorage.setItem(key,'{"fixture":"original"}');
      }
    """)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))

    def card(game):
        return page.locator('[data-artwork-game="' + game + '"]')

    def manage(game):
        item = card(game)
        expect(item).to_have_count(1)
        item.locator(':scope > details > summary').click()
        return item

    def direct(game):
        return manage(game).get_by_role('link', name='Open game / host controls', exact=True)

    def check_rounds(game, wanted):
        picker = card(game).locator('select[aria-label^="Prepared rounds"]')
        expect(picker).to_have_count(1)
        values = picker.evaluate('e=>Array.from(e.options,x=>x.value).filter(Boolean)')
        assert sorted(values) == sorted(wanted), (game, values)

    page.goto(GALLERY)
    expect(card('lock-in-movie')).to_have_count(1)
    for key in ('guess-the-movie-lock-in-or-pass', 'celebrity-lock-in', 'the-polo-game-kiss-or-miss',
                'horse-racing-sweepstake', 'crack-the-code'):
        expect(card(key)).to_have_count(0)
    for key in ('lock-in-movie', 'lock-in-mystery-member', 'lock-in-song', 'lock-in-celebrity',
                'lock-in-mystery-monday', 'lock-in-scotty', 'lock-in-custom'):
        expect(card(key)).to_have_count(1)
        expect(card(key).locator('a[href*="host=manual"]')).to_have_count(
            0 if key in ('lock-in-mystery-member', 'lock-in-custom') else 1)
    check_rounds('lock-in-movie', ['movie'])
    for game, key, n in [('word-ladder','ladder',1),('memory-mayhem','mayhem',1),('whats-missing','missing',1),
                         ('wordle','wordle',1),('word-scramble','scramble',13),('missing-letters','letter',1),
                         ('emoji-decoder','emoji',10),('drop-a-letter','drop',10)]:
        check_rounds(game, [key+str(i) for i in range(n)])
    check_rounds('lock-in-scotty', ['location'])
    check_rounds('guess-the-movie-by-squares', ['movie-grid'])
    check_rounds('celebrity-guess-by-squares', ['star'])
    check_rounds('square-reveal', ['movie-grid', 'scotty-grid', 'star'])
    expect(card('wheres-scotty-hot-cold').locator('a[href="wheres-scotty-hot-cold.html"]')).to_have_count(1)
    expect(card('wheres-scotty-hot-cold').locator('select[aria-label^="Prepared rounds"]')).to_have_count(0)
    item = manage('lock-in-scotty')
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    item.locator('select[aria-label^="Prepared rounds"]').select_option('location')
    item.get_by_role('button', name='Load prepared game', exact=True).click()
    page.wait_for_url('**/game-format-builder.html?variant=*')
    expect(page.locator('#version')).to_have_value('Where’s Scotty?')
    expect(page.locator('#answer')).to_have_value('Fixture answer')
    assert page.evaluate("sessionStorage.getItem('pineapple.format.import')") is None

    page.goto(GALLERY)
    direct('lock-in-celebrity').click()
    page.wait_for_url('**/game-format-builder.html?variant=*')
    expect(page.locator('#version')).to_have_value('Guess the Celebrity')
    prior = page.evaluate("localStorage.getItem('pineappleBuilderDraft:lock:resume')")
    page.goto(GALLERY)
    direct('lock-in-movie').click()
    page.wait_for_url('**/game-format-builder.html?variant=*')
    expect(page.locator('#version')).to_have_value('Guess the Movie')
    assert page.evaluate("localStorage.getItem('pineappleBuilderDraft:lock:resume')") == prior

    page.goto(GALLERY)
    direct('guess-the-movie-by-squares').click()
    page.wait_for_url('**/square-reveal-host.html?variant=*')
    expect(page.locator('#version')).to_have_value('Guess the Movie')
    page.goto(GALLERY)
    for game, variant, key in [('emoji-decoder','Emoji Decoder','emoji7'),('drop-a-letter','Drop a Letter','drop3')]:
        item = manage(game)
        item.locator('select[aria-label^="Prepared rounds"]').select_option(key)
        item.get_by_role('button', name='Load prepared game', exact=True).click()
        page.wait_for_url('**/screenshot-game-host.html?variant=*')
        expect(page.locator('#sample')).to_have_value(variant)
        expect(page.locator('#question')).to_have_text('Synthetic '+key)
        expect(page.locator('#answer')).to_be_hidden()
        expect(page.locator('.puzzleContent')).to_be_visible()
        page.locator('#present').click()
        expect(page.locator('#question')).to_be_visible()
        expect(page.locator('#answer')).to_be_hidden()
        page.locator('#exit').click()
        expect(page.locator('#present')).to_be_visible()
        assert page.evaluate("sessionStorage.getItem('pineapple.format.import')") is None
        page.goto(GALLERY)
    manage('opposites-attract').get_by_role('link', name='Open Match Lab demo', exact=True).click()
    page.wait_for_url('**/pineapple-match-lab.html?variant=*')
    expect(page.locator('#game')).to_have_value('4')
    assert 'DEMO' in page.inner_text('body')
    assert not errors, errors
    page.close()
    print('PASS host routing, variant-specific prepared rounds, manual bank, resume and Match Lab demo', width)


with sync_playwright() as api:
    browser = api.chromium.launch(executable_path=shutil.which('google-chrome') or shutil.which('chromium'),
                                  args=['--no-sandbox'])
    for viewport in [390, 1280]:
        check(browser, viewport)
    browser.close()
