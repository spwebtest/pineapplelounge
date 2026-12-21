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
    'bot-lock-bank.js': 'application/javascript',
    'bot-lock-in-games.mjs': 'application/javascript',
    'bot-game-voice.mjs': 'application/javascript',
}
SESSION = """
export async function lockRequest(payload) {
  const result = await globalThis.fixtureRequest(payload);
  if (result.error) throw new Error(result.error);
  if (payload.op === 'preferences') globalThis.savedRevision = result.preferences.revision;
  return result;
}
"""
GAMES = {
    'lock-in-movie', 'lock-in-scotty', 'lock-in-celebrity', 'lock-in-mystery-monday',
    'lock-in-mystery-member', 'lock-in-song', 'lock-in-custom'
}
ITEMS = [
    dict(id='movie-01', game='lock-in-movie', answer='Fixture Film', used=False),
    dict(id='song-01', game='lock-in-song', answer='Fixture Song', used=False),
    dict(id='celebrity-01', game='lock-in-celebrity', answer='Fixture Star', used=False),
    dict(id='scotty-01', game='lock-in-scotty', answer='Fixture Town', used=False),
    dict(id='monday-01', game='lock-in-mystery-monday', answer='Fixture Mystery', used=False),
]
USED = dict(id='movie-02', game='lock-in-movie', answer='Earlier Film', used=True)
INDIRECT = [f'Puzzle hint number {n}' for n in range(10)]
DIRECT = [f'Straight hint number {n}' for n in range(6)]


def check(browser, width):
    page = browser.new_page(viewport={'width': width, 'height': 850},
                            timezone_id='America/New_York', service_workers='block')
    page.set_default_timeout(6000)
    errors, requests, rounds = [], [], []
    preferences = dict(revision=0, difficulty='hard', indirect=True, byGame={})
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
        nonlocal preferences
        requests.append(payload)
        if len(requests) == 1 and payload['op'] == 'list':
            return {'error': 'signin'}
        if payload == {'op': 'bank'}:
            return dict(ok=True, preferences=preferences, items=[USED, *ITEMS])
        if payload == {'op': 'pick', 'id': 'movie-01'}:
            return dict(ok=True, card=dict(id='movie-01', game='lock-in-movie', answer='Fixture Film',
                                           aliases=['SecretAlias'], indirect=INDIRECT, direct=DIRECT))
        if payload['op'] == 'preferences':
            proposed = payload['preferences']
            if proposed['revision'] != preferences['revision']:
                return {'error': 'conflict'}
            preferences = dict(proposed, revision=preferences['revision'] + 1)
            return dict(ok=True, preferences=preferences)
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
        return [payload for payload in requests if payload['op'] not in ('list', 'bank', 'pick')]

    def private(text):
        for secret in ('quietblue', 'hiddenpurple', 'secretalias', 'fixture film', 'fixture song'):
            assert secret not in text.lower()

    def check_clues(expected):
        assert len(expected) == 6
        for i, value in enumerate(expected, 1):
            expect(page.locator(f'#clue{i}')).to_have_value(value)

    expect(page.locator('#status')).to_contain_text('Sign in')
    expect(page.locator('#connect')).to_be_enabled()
    expect(page.locator('#editor')).to_be_hidden()
    expect(page.locator('#bankItem')).to_be_hidden()
    assert requests == [{'op': 'list'}]
    page.click('#connect')
    expect(page.locator('#editor')).to_be_visible()
    values = page.locator('#game option').evaluate_all('opts=>opts.map(o=>o.value).filter(Boolean)')
    assert len(values) == 7 and set(values) == GAMES, values
    expect(page.locator('#bankItem')).to_be_visible()
    expect(page.locator('#tone')).to_have_value('classic')
    page.select_option('#tone', 'friendly')
    expect(page.locator('#toneHint')).to_contain_text('Built-in example')
    page.select_option('#tone', 'cheeky')
    expect(page.locator('#toneHint')).to_contain_text('Built-in example')
    expect(page.locator('#botNav a[href="bot-game-week.html"]')).to_be_visible()
    fits()
    page.select_option('#game', 'lock-in-custom')
    expect(page.locator('#bankItem')).to_be_hidden()
    page.select_option('#game', 'lock-in-mystery-member')
    expect(page.locator('#bankItem')).to_be_hidden()
    expect(page.locator('#consent')).to_be_visible()
    assert not page.is_checked('#consent')
    date = (datetime.now(UK) + timedelta(days=14)).date().isoformat()
    page.fill('#date', date)
    page.fill('#time', '21:07')
    page.select_option('#minutes', '120')
    expect(page.locator('#time')).to_have_value('08:00')
    expect(page.locator('#time')).to_be_disabled()
    expect(page.locator('#timing')).to_contain_text('20:00')
    fits()
    page.select_option('#minutes', '2')
    expect(page.locator('#time')).to_have_value('21:07')
    expect(page.locator('#time')).to_be_enabled()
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
    expect(page.locator('#reviewTime')).to_contain_text('Cheeky')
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
                             minutes=2, tone='cheeky', clues=clues, answer='QuietBlue', aliases=['HiddenPurple'])]
    expect(page.locator('#tone')).to_have_value('classic')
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

    # A bank pick fills the existing editor. Round-only controls never save settings or book a game.
    page.reload()
    bank, difficulty = page.locator('#bankItem'), page.locator('#difficulty')
    expect(bank).to_be_visible()
    for item in ITEMS:
        page.select_option('#game', item['game'])
        expect(bank.locator(f'option[value="{item["id"]}"]')).to_have_count(1)
        if item['game'] != 'lock-in-movie':
            expect(bank.locator('option[value="movie-01"]')).to_have_count(0)
    page.select_option('#game', 'lock-in-movie')
    expect(difficulty).to_have_value('hard')
    expect(page.locator('#indirect')).to_be_checked()
    assert set(difficulty.locator('option').evaluate_all('opts=>opts.map(o=>o.value)')) == {
        'easy', 'medium', 'hard', 'expert', 'nightmare', 'random'
    }
    bank.select_option('movie-01')
    page.click('#loadRound')
    expect(page.locator('#answer')).to_have_value('Fixture Film')
    expect(page.locator('#aliases')).to_have_value('SecretAlias')
    check_clues(INDIRECT[2:8])
    difficulty.select_option('nightmare')
    check_clues(INDIRECT[:6])
    difficulty.select_option('easy')
    check_clues(INDIRECT[4:])
    page.uncheck('#indirect')
    check_clues(DIRECT)
    page.fill('#date', date)
    page.fill('#time', '21:07')
    page.click('#review')
    expect(preview).to_be_visible()
    expect(preview).to_contain_text(DIRECT[0])
    private(preview.inner_html())
    private(page.inner_html('#rounds'))
    private(page.evaluate('JSON.stringify(localStorage) + JSON.stringify(sessionStorage)'))
    page.click('#edit')
    assert len(writes()) == 2 and not rounds
    bank.select_option('movie-02')
    page.click('#review')
    expect(preview).to_be_hidden()
    expect(page.locator('#status')).to_contain_text('different round')
    bank.select_option('')
    page.click('#loadRound')
    expect(bank).to_have_value('movie-01')
    assert [p['id'] for p in requests if p['op'] == 'pick'] == ['movie-01', 'movie-01']
    page.fill('#clue1', 'My edited clue')
    difficulty.select_option('random')
    expect(page.locator('#clue1')).to_have_value('My edited clue')
    expect(page.locator('#pickStatus')).to_contain_text('unchanged')
    page.once('dialog', lambda d: d.dismiss())
    page.click('#loadRound')
    expect(page.locator('#clue1')).to_have_value('My edited clue')
    assert len(writes()) == 2 and not rounds

    # A fresh page should show saved defaults, not the last temporary overrides.
    page.reload()
    expect(bank).to_be_visible()
    expect(difficulty).to_have_value('hard')
    expect(page.locator('#indirect')).to_be_checked()
    expect(page.locator('#answer')).to_have_value('')
    page.click('summary#bankDefaults, #bankDefaults summary')
    expect(page.locator('#defaultDifficulty')).to_have_value('hard')
    expect(page.locator('#defaultIndirect')).to_be_checked()
    expect(page.locator('#gameDifficulty')).to_have_value('')
    fits()
    page.select_option('#defaultDifficulty', 'medium')
    page.wait_for_function('globalThis.savedRevision === 1')
    page.select_option('#gameDifficulty', 'expert')
    page.wait_for_function('globalThis.savedRevision === 2')
    page.uncheck('#defaultIndirect')
    page.wait_for_function('globalThis.savedRevision === 3')
    assert preferences == dict(revision=3, difficulty='medium', indirect=False,
                               byGame={'lock-in-movie': 'expert'})
    page.reload()
    expect(bank).to_be_visible()
    expect(difficulty).to_have_value('expert')
    expect(page.locator('#indirect')).not_to_be_checked()
    page.select_option('#game', 'lock-in-song')
    expect(difficulty).to_have_value('medium')
    expect(page.locator('#indirect')).not_to_be_checked()
    assert [p['op'] for p in writes()] == ['schedule', 'cancel', 'preferences', 'preferences', 'preferences']
    assert not rounds and not errors, errors
    page.close()
    print('PASS', width, 'seven games, consent, privacy, scheduling, cancellation, bank picks and saved defaults')


with sync_playwright() as api:
    browser = api.chromium.launch(executable_path=shutil.which('google-chrome') or shutil.which('chromium'),
                                  args=['--no-sandbox'])
    for viewport in (320, 390, 1280):
        check(browser, viewport)
    browser.close()
