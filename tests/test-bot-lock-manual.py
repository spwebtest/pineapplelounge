"""Exercise the real Lock In editor and manual host on one offline fixture origin."""
import shutil
from pathlib import Path
from urllib.parse import parse_qs, unquote_plus, urlsplit

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parent.parent
ORIGIN = 'https://fixture.invalid'
HOST = ORIGIN + '/game-format-builder.html'
BANK = ORIGIN + '/bot-lock-in.html'
TICKET = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
ITEMS = [
    dict(id='movie-01', game='lock-in-movie', answer='Hidden Indigo', used=False),
    dict(id='song-01', game='lock-in-song', answer='Hidden Amber', used=False),
    dict(id='song-02', game='lock-in-song', answer='Already Played', used=True),
]
INDIRECT = [f'Private riddle number {n}' for n in range(10)]
DIRECT = [f'Private hint number {n}' for n in range(6)]
EDIT = 'A personally edited opening clue'
SESSION = """
export async function lockRequest(payload) {
  const result = await globalThis.fixtureRequest(payload);
  if (result.error) throw new Error(result.error);
  if (payload.op === 'manualPlayed') globalThis.historySaved = true;
  return result;
}
"""
FILES = {
    'game-format-builder.html': 'text/html; charset=utf-8',
    'bot-lock-in.html': 'text/html; charset=utf-8',
    'bot-lock-in.css': 'text/css',
    'bot-lock-in.js': 'application/javascript',
    'bot-lock-in-games.mjs': 'application/javascript',
    'bot-game-voice.mjs': 'application/javascript',
    'bot-lock-bank.js': 'application/javascript',
    'bot-lock-manual.js': 'application/javascript',
}


def check(browser, width):
    page = browser.new_page(viewport={'width': width, 'height': 850}, service_workers='block')
    page.set_default_timeout(7000)
    errors, requests, transfers, used = [], [], {}, set()
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    page.add_init_script("""
        if (location.origin === 'https://fixture.invalid') {
          if (new URLSearchParams(location.search).has('guest')) {
            sessionStorage.removeItem('pineappleHostUnlocked');
            sessionStorage.setItem('pineappleGuestGameHost','yes');
          } else {
            sessionStorage.removeItem('pineappleGuestGameHost');
            sessionStorage.setItem('pineappleHostUnlocked','yes');
          }
          globalThis.arrivalStorage = JSON.stringify([localStorage, sessionStorage]);
        }
    """)

    def route(r):
        url = urlsplit(r.request.url)
        name = url.path.removeprefix('/')
        if url.netloc == 'fixture.invalid' and r.request.method == 'GET':
            if name == 'bot-lock-session.js':
                return r.fulfill(body=SESSION, content_type='application/javascript')
            if name in FILES:
                return r.fulfill(path=ROOT / name, content_type=FILES[name])
            if name == 'game-media-storage.js':
                return r.fulfill(body='window.PineMedia = {url: async (game, cue) => {window.testHeader = [game, cue];return "data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=";}};',
                                 content_type='application/javascript')
            if name == 'presentation-common.css':
                return r.fulfill(body='', content_type='text/css')
            if name == 'presentation-share.js':
                return r.fulfill(body='', content_type='application/javascript')
        if r.request.resource_type in ('fetch', 'xhr') or r.request.method != 'GET':
            errors.append('Unexpected network request outside manual host fixture')
        r.abort()

    def request(payload):
        requests.append(payload)
        op = payload['op']
        if payload == {'op': 'list'}:
            return dict(ok=True, rounds=[])
        if payload == {'op': 'bank'}:
            return dict(ok=True, items=[dict(x, used=x['used'] or x['id'] in used) for x in ITEMS],
                        preferences=dict(revision=0, difficulty='hard', indirect=True, byGame={}))
        if op == 'pick':
            item = next(x for x in ITEMS if x['id'] == payload['id'])
            return dict(ok=True, card=dict(id=item['id'], game=item['game'], answer=item['answer'],
                                           aliases=['Private alias'], direct=DIRECT, indirect=INDIRECT))
        if op == 'manualPrepare':
            transfers[TICKET] = {k: v for k, v in payload.items() if k != 'op'}
            return dict(ok=True, ticket=TICKET)
        if payload == dict(op='manualTake', ticket=TICKET) and TICKET in transfers:
            return dict(ok=True, round=transfers.pop(TICKET))
        if op == 'manualPlayed':
            used.add(payload['id'])
            return dict(ok=True, used=True)
        errors.append('Unexpected action ' + op)
        return dict(error='invalid')

    def private():
        storage = page.evaluate('arrivalStorage + JSON.stringify([localStorage, sessionStorage])')
        for value in [EDIT, 'Private alias', *INDIRECT, *DIRECT, *(x['answer'] for x in ITEMS)]:
            assert value.lower() not in unquote_plus(page.url + storage).lower(), 'Private round persisted'
        assert TICKET not in page.url

    def play(item, title, level, clues):
        expected = dict(id=item['id'], game=item['game'])
        page.click('#manualHost')
        page.wait_for_url('**/game-format-builder.html*')
        expect(page.locator('#cards .clue[data-locked="true"]')).to_have_count(6)
        expect(page.locator('#version')).to_have_value(title)
        expect(page.locator('#difficulty')).to_have_value(level.capitalize())
        expect(page.locator('#answer')).to_have_value(item['answer'])
        assert page.evaluate('window.testHeader') == [item['game'], 'header']
        assert page.locator('#fields textarea').evaluate_all('ts=>ts.map(t=>t.value)') == clues
        assert not transfers
        assert [r for r in requests if r['op'].startswith('manual')] == [
            dict(op='manualPrepare', **expected, difficulty=level, clues=clues, answer=item['answer']),
            dict(op='manualTake', ticket=TICKET),
        ]
        private()
        page.click('#quickPresent')
        expect(page.locator('#presentAnswer')).to_be_visible()
        stage = page.locator('#stage')
        assert all(value not in stage.inner_text() for value in [item['answer'], *clues])
        assert not any(r['op'] == 'manualPlayed' for r in requests)
        cards = page.locator('#cards .clue')
        cards.nth(0).click()
        expect(cards.nth(0)).to_contain_text(clues[0])
        page.wait_for_function('globalThis.historySaved === true')
        cards.nth(1).click()
        expect(cards.nth(1)).to_contain_text(clues[1])
        assert item['answer'] not in stage.inner_text()
        private()
        page.click('#presentAnswer')
        expect(page.locator('#answerShow')).to_be_visible()
        expect(page.locator('#answerShow')).to_have_text(item['answer'])
        page.click('#back')
        expect(page.locator('#quickPresent')).to_be_visible()
        assert [r for r in requests if r['op'] == 'manualPlayed'] == [dict(op='manualPlayed', **expected)]
        assert not errors, errors
        requests.clear()

    page.expose_function('fixtureRequest', request)
    page.route('**/*', route)
    page.goto(BANK)
    expect(page.locator('#bankItem')).to_be_visible()
    page.select_option('#bankItem', 'movie-01')
    page.select_option('#difficulty', 'nightmare')
    page.click('#loadRound')
    expect(page.locator('#answer')).to_have_value(ITEMS[0]['answer'])
    page.fill('#clue1', EDIT)
    play(ITEMS[0], 'Guess the Movie', 'nightmare', [EDIT, *INDIRECT[1:6]])

    # Enter through the ordinary builder. Random selection has one unused song available.
    page.goto(HOST)
    page.click('#openLockBank')
    page.wait_for_url('**/bot-lock-in.html*')
    assert parse_qs(urlsplit(page.url).query)['host'] == ['manual']
    expect(page.locator('#bankItem')).to_be_visible()
    for control in ('review', 'date', 'time'):
        expect(page.locator('#' + control)).to_be_hidden()
    page.select_option('#game', 'lock-in-song')
    page.select_option('#difficulty', 'easy')
    expect(page.locator('#bankItem')).to_have_value('')
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
    play(ITEMS[1], 'Guess the Song', 'easy', INDIRECT[4:])
    assert used == {'movie-01', 'song-01'}

    page.goto(BANK + '?host=manual&difficulty=easy')
    expect(page.locator('#bankItem')).to_be_visible()
    expect(page.locator('#difficulty')).to_have_value('easy')
    page.select_option('#game','lock-in-song')
    expect(page.locator('#difficulty')).to_have_value('easy')
    page.click('#useDefaults')
    expect(page.locator('#difficulty')).to_have_value('hard')
    assert requests == [dict(op='bank')]
    requests.clear()
    page.goto(HOST + '?from=bank')
    expect(page.locator('#manualBankNote')).to_contain_text('couldn’t be opened')
    expect(page.locator('#cards .clue')).to_have_count(0)

    for query in ('?mode=word', '?guest=1'):
        page.goto(HOST + query)
        expect(page.locator('#app')).to_be_visible()
        expect(page.locator('#openLockBank')).to_be_hidden()
    assert not requests and not errors, (requests, errors)
    page.close()
    print('PASS', width, 'edited and random manual rounds, locked clues, privacy, single history mark, guest isolation')


with sync_playwright() as api:
    browser = api.chromium.launch(executable_path=shutil.which('google-chrome') or shutil.which('chromium'),
                                  args=['--no-sandbox'])
    for viewport in (390, 1280):
        check(browser, viewport)
    browser.close()
