"""Browser rehearsal with local files and a simulated owner session. No delivery."""
import shutil
from datetime import datetime, timedelta
from pathlib import Path
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parent.parent
ORIGIN = 'https://fixture.invalid'
UK = ZoneInfo('Europe/London')
FILES = {
    'bot-lock-in.html': 'text/html; charset=utf-8',
    'bot-lock-in.css': 'text/css',
    'bot-lock-in.js': 'application/javascript',
    'bot-lock-in-games.mjs': 'application/javascript',
}
SESSION = """
export async function lockRequest(payload) {
  const result = await globalThis.fixtureRequest(payload);
  if (result.error) throw new Error(result.error);
  return result;
}
"""
GAMES = {
    'lock-in-movie', 'lock-in-scotty', 'lock-in-celebrity', 'lock-in-mystery-monday',
    'lock-in-mystery-member', 'lock-in-song', 'lock-in-custom'
}


def check(browser, width):
    page = browser.new_page(viewport={'width': width, 'height': 850},
                            timezone_id='America/New_York', service_workers='block')
    page.set_default_timeout(6000)
    errors, requests, rounds = [], [], []
    page.on('pageerror', lambda exc: errors.append(str(exc)))

    def route(r):
        url = urlsplit(r.request.url)
        name = url.path.removeprefix('/')
        if url.netloc == 'fixture.invalid' and r.request.method == 'GET':
            if name == 'bot-lock-session.js':
                return r.fulfill(body=SESSION, content_type='application/javascript')
            if name in FILES:
                return r.fulfill(path=ROOT / name, content_type=FILES[name])
        if r.request.resource_type in ('fetch', 'xhr'):
            errors.append('Unexpected network request outside owner fixture')
        r.abort()

    def request(payload):
        requests.append(payload)
        if len(requests) == 1 and payload['op'] == 'list':
            return {'error': 'signin'}
        if payload['op'] == 'schedule':
            start = datetime.fromisoformat(payload['date'] + 'T' + payload['time']).replace(tzinfo=UK)
            ms = int(start.timestamp() * 1000)
            rounds.append(dict(roundId='lock-browser-fixture', game=payload['game'],
                               opensAt=ms, closesAt=ms + payload['minutes'] * 6 * 60000,
                               minutes=payload['minutes'], phase='draft', published=0))
        elif payload['op'] == 'cancel':
            rounds[:] = [r for r in rounds if r['roundId'] != payload['roundId']]
        elif payload['op'] != 'list':
            return {'error': 'invalid'}
        return {'ok': True, 'rounds': rounds}

    page.expose_function('fixtureRequest', request)
    page.route('**/*', route)
    page.goto(ORIGIN + '/bot-lock-in.html')

    def fits():
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), width

    def writes():
        return [payload for payload in requests if payload['op'] != 'list']

    def private(text):
        for secret in ('quietblue', 'hiddenpurple'):
            assert secret not in text.lower()

    expect(page.locator('#status')).to_contain_text('Sign in')
    expect(page.locator('#connect')).to_be_enabled()
    expect(page.locator('#editor')).to_be_hidden()
    page.click('#connect')
    expect(page.locator('#editor')).to_be_visible()
    values = page.locator('#game option').evaluate_all('opts=>opts.map(o=>o.value).filter(Boolean)')
    assert len(values) == 7 and set(values) == GAMES, values
    fits()
    page.select_option('#game', 'lock-in-mystery-member')
    expect(page.locator('#consent')).to_be_visible()
    assert not page.is_checked('#consent')
    date = (datetime.now(UK) + timedelta(days=14)).date().isoformat()
    page.fill('#date', date)
    page.fill('#time', '21:07')
    page.select_option('#minutes', '2')
    clues = [f'Fixture hint number {n}' for n in range(1, 7)]
    for i, clue in enumerate(clues, 1):
        page.fill(f'#clue{i}', clue)
    page.fill('#answer', 'QuietBlue')
    page.fill('#aliases', 'HiddenPurple')
    page.click('#review')
    expect(page.locator('#status')).to_contain_text('permission')
    expect(page.locator('#preview')).to_be_hidden()
    assert not writes()
    page.select_option('#game', 'lock-in-song')
    expect(page.locator('#consent')).to_be_hidden()
    page.click('#review')
    preview = page.locator('#preview')
    expect(preview).to_be_visible()
    expect(preview).to_contain_text(clues[0])
    expect(page.locator('#previewTitle')).to_contain_text('Guess the Song')
    expect(page.locator('#reviewTime')).to_contain_text('21:07 UK time')
    assert page.locator('#timeline time').all_inner_texts() == ['21:09', '21:11', '21:13', '21:15', '21:17', '21:19']
    private(preview.inner_html())
    assert preview.evaluate('dialog=>dialog.scrollWidth <= dialog.clientWidth + 1')
    assert not writes()
    page.click('#edit')
    expect(preview).to_be_hidden()
    assert not writes()
    page.click('#review')
    page.click('#schedule')
    expect(page.locator('[data-cancel]')).to_be_visible()
    expect(page.locator('#rounds')).to_contain_text('21:19')
    assert writes() == [dict(op='schedule', game='lock-in-song', date=date, time='21:07',
                             minutes=2, clues=clues, answer='QuietBlue', aliases=['HiddenPurple'])]
    private(page.inner_html('#rounds'))
    private(page.evaluate('JSON.stringify(localStorage) + JSON.stringify(sessionStorage)'))
    fits()
    page.click('[data-cancel]')
    expect(page.locator('[data-confirm-cancel]')).to_be_visible()
    assert len(writes()) == 1
    page.click('[data-confirm-cancel]')
    expect(page.locator('[data-confirm-cancel]')).to_have_count(0)
    expect(page.locator('#status')).to_contain_text('cancelled')
    expect(page.locator('[data-cancel]')).to_have_count(0)
    assert len(writes()) == 2 and writes()[1] == dict(op='cancel', roundId='lock-browser-fixture')
    assert not rounds and not errors, errors
    page.close()
    print('PASS', width, 'seven variants, consent, private preview, explicit scheduling and cancellation')


with sync_playwright() as api:
    browser = api.chromium.launch(executable_path=shutil.which('google-chrome') or shutil.which('chromium'),
                                  args=['--no-sandbox'])
    for viewport in (390, 1280):
        check(browser, viewport)
    browser.close()
