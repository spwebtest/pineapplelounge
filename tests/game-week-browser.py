"""Rehearse the weekly planner offline. The only owner API is an in-memory fixture."""
import shutil
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parent.parent
UK = ZoneInfo('Europe/London')
MONDAY = date(2027, 3, 22)
GAMES = ['lock-in-mystery-monday', 'lock-in-song', 'lock-in-scotty', 'lock-in-celebrity',
         'lock-in-movie', 'showdown', 'box']
FILES = {
    'bot-game-week.html': 'text/html; charset=utf-8',
    'bot-game-week.css': 'text/css',
    'bot-lock-in.css': 'text/css',
    'bot-game-week.js': 'application/javascript',
    'bot-game-voice.mjs': 'application/javascript',
    'bot-lock-bank.js': 'application/javascript',
    'bot-lock-in-games.mjs': 'application/javascript',
}
SESSION = """
export async function lockRequest(payload) {
  const result = await globalThis.fixtureRequest(payload);
  if (result.error) throw new Error(result.error);
  return result;
}
"""


def day(i):
    return (MONDAY + timedelta(days=i)).isoformat()


def epoch(iso, clock):
    return int(datetime.fromisoformat(iso + 'T' + clock).replace(tzinfo=UK).timestamp() * 1000)


def make_card(game, n):
    key = f'{game.removeprefix("lock-in-")}-{n:02}'
    card = dict(id=key, game=game, answer='Secret answer ' + key, aliases=['Secret alias ' + key])
    if game == 'showdown':
        card.update(answer='Secret question ' + key + '?', options=['First choice', 'Second choice'],
                    aliases=[], clues=[])
    elif game == 'box':
        card.update(clues=[f'Secret box hint {i}' for i in range(6)], options=[])
    else:
        card.update(indirect=[f'Secret riddle {i} for {key}' for i in range(10)],
                    direct=[f'Secret hint {i} for {key}' for i in range(6)])
    return card


def check(browser, width):
    page = browser.new_page(viewport={'width': width, 'height': 850},
                            timezone_id='Asia/Tokyo', service_workers='block')
    # It's Monday in Tokyo, Sunday in London. The following UK Sunday skips 01:00–01:59.
    page.clock.set_fixed_time(datetime(2027, 3, 21, 19, tzinfo=timezone.utc))
    page.set_default_timeout(6000)
    errors, calls, rounds = [], [], []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    fixtures = [make_card(game, i) for game in GAMES for i in range(3)]
    cards = {card['id']: card for card in fixtures}
    used = {key for key in cards if key.endswith('-00')}
    blocked = [dict(opensAt=epoch(day(0), '07:00'), until=epoch(day(0), '20:05'))]

    def route(r):
        url = urlsplit(r.request.url)
        name = url.path.removeprefix('/')
        if url.netloc == 'fixture.invalid' and r.request.method == 'GET':
            if name == 'bot-lock-session.js':
                return r.fulfill(body=SESSION, content_type='application/javascript')
            if name in FILES:
                return r.fulfill(path=ROOT / name, content_type=FILES[name])
        if r.request.resource_type in ('fetch', 'xhr') or r.request.method != 'GET':
            errors.append('Unexpected network request')
        r.abort()

    def overview():
        return dict(ok=True, items=[dict(id=key, game=c['game'], answer=c['answer'], used=key in used)
                                    for key, c in cards.items()], blocked=blocked, rounds=rounds,
                    preferences=dict(revision=3, difficulty='hard', indirect=True,
                                     byGame={'lock-in-song': 'expert'}))

    def writes():
        return [p for p in calls if p['op'] not in ('week', 'weekCards')]

    def request(payload):
        calls.append(payload)
        if payload == {'op': 'week'}:
            return {'error': 'signin'} if len(calls) == 1 else overview()
        if payload['op'] == 'weekCards':
            ids = payload['ids']
            if set(payload) != {'op', 'ids'} or not 1 <= len(set(ids)) == len(ids) <= 7 or used.intersection(ids):
                errors.append('Invalid selection or reused card')
                return {'error': 'invalid'}
            return dict(ok=True, cards=[cards[key] for key in ids])
        if payload['op'] != 'approveWeek':
            errors.append('Unexpected owner action')
            return {'error': 'invalid'}
        if len(writes()) == 1:
            return {'error': 'unavailable' if width == 390 else 'conflict'}
        for entry in payload['days']:
            game = entry['game']
            used.add(entry['id'])
            ms = epoch(entry['date'], entry['time'])
            end = ms + entry['minutes'] * 6 * 60000
            kind = game if game in ('showdown', 'box') else 'lock'
            rounds.append(dict(roundId=f'lock-00000000-0000-4000-8000-{len(rounds):012}',
                               game=game if kind == 'lock' else 'lock-in-custom', kind=kind,
                               opensAt=ms, closesAt=end, minutes=entry['minutes'], phase='draft',
                               published=0, tone=payload['tone']))
            blocked.append(dict(opensAt=ms, until=end + 300000))
        return overview()

    def fits():
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), width

    def private():
        assert 'secret' not in page.evaluate('JSON.stringify([localStorage,sessionStorage,location.href])').lower()
        assert 'secret' not in page.inner_html('#rounds').lower()
        assert 'secret' not in page.inner_html('#preview').lower()

    def row(i):
        return page.locator(f'#days article[data-game="{GAMES[i]}"]')

    page.expose_function('fixtureRequest', request)
    page.route('**/*', route)
    page.goto('https://fixture.invalid/bot-game-week.html')
    expect(page.locator('#status')).to_contain_text('Sign in')
    expect(page.locator('#gate')).to_be_visible()
    expect(page.locator('#planner')).to_be_hidden()
    expect(page.locator('#connect')).to_be_enabled()
    assert calls == [{'op': 'week'}]
    page.click('#connect')
    expect(page.locator('#planner')).to_be_visible()
    expect(page.locator('#monday')).to_have_value(day(0))
    expect(page.locator('#tone')).to_have_value('cheeky')
    assert 'Pineapple Games Test' in page.inner_text('body')
    fits()
    page.click('#generate')
    expect(page.locator('#days article[data-game]')).to_have_count(7)
    assert [p['op'] for p in calls] == ['week', 'week', 'weekCards']
    chosen = {cards[key]['game']: cards[key] for key in calls[-1]['ids']}
    assert set(chosen) == set(GAMES)
    assert not writes()
    for i, game in enumerate(GAMES):
        expect(row(i).locator('.include')).to_be_checked()
        expect(row(i).locator('.start')).to_have_value('20:30')
        row(i).locator('details > summary').click()
        expect(row(i).locator('.answer')).to_contain_text(chosen[game]['answer'])
        expect(row(i).locator('ol li')).to_have_count(2 if game == 'showdown' else 6)
    private()
    fits()

    # The day can be redrawn independently. Saved defaults remain untouched.
    row(0).locator('.swap').click()
    original = chosen[GAMES[0]]
    replacement = next(c for key, c in cards.items() if c['game'] == GAMES[0] and key not in used and c != original)
    expect(row(0).locator('.answer')).to_contain_text(replacement['answer'])
    assert calls[-1] == dict(op='weekCards', ids=[replacement['id']])
    chosen[GAMES[0]] = replacement
    voice = page.locator('#voice')
    cheeky = voice.inner_text()
    page.select_option('#tone', 'classic')
    classic = voice.inner_text()
    page.select_option('#tone', 'friendly')
    assert len({cheeky, classic, voice.inner_text()}) == 3
    assert not writes()

    review = page.locator('#review')
    page.check('#allDay')
    expect(row(0).locator('.error')).to_contain_text('overlaps')
    expect(review).to_be_disabled()
    for i in range(7):
        expect(row(i).locator('.start')).to_have_value('20:30' if i == 5 else '08:00')
    expect(row(5).locator('.dayToggle')).to_have_count(0)
    expect(row(6).locator('.start')).to_be_disabled()
    row(0).locator('.dayToggle').uncheck()
    expect(row(0).locator('.start')).to_have_value('20:30')
    expect(review).to_be_enabled()
    review.click()
    expect(page.locator('#summary')).to_contain_text('All day · Reveal 20:00')
    page.click('#edit')
    page.check('#allDay')
    page.uncheck('#allDay')
    expect(row(6).locator('.start')).to_be_enabled()
    assert not writes()
    row(0).locator('.start').fill('20:04')
    expect(row(0).locator('.error')).to_contain_text('overlaps')
    expect(review).to_be_disabled()
    row(0).locator('.start').fill('20:05')
    expect(review).to_be_enabled()
    row(6).locator('.start').fill('01:30')
    expect(row(6).locator('.error')).to_contain_text('UK time')
    expect(review).to_be_disabled()
    row(6).locator('.start').fill('21:15')
    row(1).locator('.dayToggle').check()
    fits()
    row(2).locator('.include').uncheck()
    if width == 1280:
        row(2).locator('.include').check()
    expected = []
    for i, game in enumerate(GAMES):
        if i == 2 and width != 1280:
            continue
        card = chosen[game]
        offset = 1 if game == 'lock-in-song' else 2
        expected.append(dict(id=card['id'], game=game, date=day(i), minutes=1 if game == 'showdown' else 120 if i == 1 else 5,
                             time={0: '20:05', 1:'08:00', 6: '21:15'}.get(i, '20:30'),
                             clues=card['indirect'][offset:offset + 6] if i < 5 else []))
    expected_write = dict(op='approveWeek', tone='friendly', days=expected)
    preview = page.locator('#preview')
    review.click()
    expect(preview).to_be_visible()
    expect(page.locator('#reviewInfo')).to_contain_text('Friendly')
    expect(page.locator('#summary .booking')).to_have_count(len(expected))
    expect(page.locator('#summary')).to_contain_text('20:05')
    expect(page.locator('#summary')).to_contain_text('21:15')
    expect(page.locator('#summary')).to_contain_text('Poll closes 20:36')
    assert preview.evaluate('dialog => dialog.scrollWidth <= dialog.clientWidth + 1')
    page.click('#edit')
    expect(preview).to_be_hidden()
    review.click()
    expect(preview).to_be_visible()
    assert not writes()
    private()

    # A stale or unconfirmed approval must fail safely. Refresh never retries a write.
    page.click('#approve')
    expect(page.locator('#status')).to_contain_text('confirm' if width == 390 else 'changed')
    expect(page.locator('#status')).to_contain_text('Refresh')
    expect(preview).to_be_hidden()
    expect(review).to_be_disabled()
    assert writes() == [expected_write] and not rounds
    page.click('#refresh')
    expect(review).to_be_enabled()
    review.click()
    expect(preview).to_be_visible()
    assert writes() == [expected_write]
    page.click('#approve')
    expect(page.locator('#status')).to_contain_text('scheduled')
    expect(preview).to_be_hidden()
    expect(page.locator('#draft')).to_be_hidden()
    expect(page.locator('#rounds')).to_contain_text('Showdown Saturday')
    expect(page.locator('#rounds')).to_contain_text('Mystery Box')
    expect(page.locator('#rounds')).to_contain_text('21:15')
    assert writes() == [expected_write, expected_write] and len(rounds) == len(expected)
    fits()
    private()
    page.click('#generate')
    expect(row(0).locator('.error')).to_contain_text('already booked')
    expect(review).to_be_disabled()
    assert writes() == [expected_write, expected_write]
    assert not errors, errors
    page.close()
    print('PASS', width, 'weekly planner, UK time, swaps, tone, conflict, explicit approval and privacy')


with sync_playwright() as api:
    browser = api.chromium.launch(executable_path=shutil.which('google-chrome') or shutil.which('chromium'),
                                  args=['--no-sandbox'])
    for viewport in (320, 390, 1280):
        check(browser, viewport)
    browser.close()
