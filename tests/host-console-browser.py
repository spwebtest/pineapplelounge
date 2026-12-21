"""Rehearse host controls and voice editing on one offline, simulated owner account."""
import re
import shutil
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
ORIGIN = 'https://fixture.invalid'
NOW = datetime(2027, 7, 9, 13, 21, tzinfo=timezone.utc)  # Friday 14:21 in London
FILES = {
    'bot-host-console.html': 'text/html; charset=utf-8',
    'bot-lock-in.css': 'text/css',
    'bot-host-console.css': 'text/css',
    'bot-host-console.js': 'application/javascript',
    'bot-lock-in-games.mjs': 'application/javascript',
    'bot-game-voice.mjs': 'application/javascript',
}
SESSION = """
export async function lockRequest(payload) {
  const result = await globalThis.fixtureRequest(payload);
  if (result.error) throw new Error(result.error);
  return result;
}
"""


def ms(utc):
    return int(datetime.fromisoformat(utc + '+00:00').timestamp() * 1000)


def slot(number, kind, start, minutes, phase, actions=()):
    game = 'lock-in-movie' if kind == 'lock' else 'lock-in-custom' if kind in ('box', 'showdown') else kind
    opens = ms(start)
    end = opens + (minutes * 6 or 60) * 60000
    return dict(roundId=f'lock-00000000-0000-4000-8000-{number:012}', game=game,
                kind=kind, tone='cheeky', phase=phase, opensAt=opens, closesAt=end,
                minutes=minutes, published=0, players=0, locks=0, correct=0, passes=0,
                nextAt=opens if phase == 'draft' else None, version=8, actions=list(actions))


def check(browser, width):
    page = browser.new_page(viewport={'width': width, 'height': 850},
                            timezone_id='America/New_York', service_workers='block')
    page.clock.install(time=NOW)
    page.set_default_timeout(6000)
    errors, calls = [], []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    active = slot(1, 'lock', '2027-07-09T07:00', 120, 'open', ['pause', 'advance', 'stop'])
    active.update(published=4, players=37, locks=20, correct=9, passes=56, nextAt=ms('2027-07-09T15:00'))
    poll = slot(2, 'showdown', '2027-07-10T19:30', 1, 'draft', ['cancel'])
    box = slot(3, 'box', '2027-07-11T19:30', 5, 'draft', ['cancel'])
    teaser = slot(4, 'teaser', '2027-07-08T06:00', 0, 'revealed')
    hot = slot(5, 'hot', '2027-07-08T18:00', 0, 'revealed')
    rounds = [active, poll, box, teaser, hot]
    original = 'A private voice fixture for Friendly.'
    edited = 'Private edit <b>plain text</b> & a wee joke.'
    voice = dict(ok=True, revision=7, lines={'friendly': {'winner': [original]}})

    def route(r):
        url = urlsplit(r.request.url)
        name = url.path.removeprefix('/')
        if url.netloc == 'fixture.invalid' and r.request.method == 'GET':
            if name == 'bot-lock-session.js':
                return r.fulfill(body=SESSION, content_type='application/javascript')
            if name in FILES:
                return r.fulfill(path=ROOT / name, content_type=FILES[name])
        if r.request.resource_type in ('fetch', 'xhr') or r.request.method != 'GET':
            errors.append('Unexpected network request outside the owner fixture')
        r.abort()

    def writes(op):
        return [p for p in calls if p['op'] == op]

    def request(payload):
        calls.append(payload)
        if len(calls) == 1:
            return {'error': 'signin'}
        if payload == {'op': 'dashboard'}:
            return dict(ok=True, rounds=rounds)
        if payload == {'op': 'banter'}:
            return voice
        if payload['op'] == 'control':
            action = payload.get('action')
            if payload != dict(op='control', roundId=active['roundId'], action=action,
                               published=active['published'], version=active['version']) or action not in active['actions']:
                errors.append('Stale or unexpected control')
                return {'error': 'conflict'}
            active['version'] += 1
            if action == 'pause':
                active.update(phase='paused', nextAt=None, actions=['resume', 'stop'])
                # The pause took effect but its response never arrived.
                return {'error': 'unavailable'}
            if action == 'resume':
                active.update(phase='open', nextAt=ms('2027-07-09T15:01'), actions=['pause', 'advance', 'stop'])
                return dict(ok=True, rounds=rounds)
        if payload['op'] == 'saveBanter':
            if set(payload) != {'op', 'revision', 'lines'} or payload['revision'] != voice['revision']:
                errors.append('Stale or unexpected library update')
                return {'error': 'conflict'}
            voice.update(revision=voice['revision'] + 1, lines=payload['lines'])
            if width == 1280 and voice['revision'] == 8:
                return {'error': 'unavailable'}
            return voice
        errors.append('Unexpected owner action')
        return {'error': 'invalid'}

    def fits():
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), width

    def private():
        stored = page.evaluate('JSON.stringify([localStorage,sessionStorage,location.href])')
        for value in (original, edited, active['roundId']):
            assert value not in stored

    def card(data):
        return page.locator(f'article[data-round="{data["roundId"]}"]')

    def action(name):
        return card(active).locator(f'button[data-action="{name}"]')

    def confirm(target, apply=True):
        target.click()
        dialog = page.locator('#confirm')
        expect(dialog).to_be_visible()
        assert dialog.evaluate('d => d.scrollWidth <= d.clientWidth + 1')
        page.click('#apply' if apply else '#back')
        expect(dialog).to_be_hidden()

    page.expose_function('fixtureRequest', request)
    page.route('**/*', route)
    page.goto(ORIGIN + '/bot-host-console.html')
    expect(page.locator('#status')).to_contain_text(re.compile(r'sign in', re.I))
    expect(page.locator('#gate')).to_be_visible()
    expect(page.locator('#console')).to_be_hidden()
    assert calls == [{'op': 'dashboard'}]
    page.click('#connect')
    expect(page.locator('#console')).to_be_visible()
    expect(card(active)).to_contain_text('Guess the Movie')
    expect(card(active)).to_contain_text('16:00')
    expect(card(poll)).to_contain_text('Showdown Saturday')
    expect(card(box)).to_contain_text('Mystery Box')
    for key in ('players', 'locks', 'correct', 'passes'):
        expect(card(active).locator(f'[data-metric="{key}"]')).to_contain_text(str(active[key]))
    for public in (teaser, hot):
        expect(card(public)).to_have_count(1)
        expect(card(public).locator('button[data-action]')).to_have_count(0)
    expect(card(poll).locator('button[data-action="cancel"]')).to_have_count(1)
    expect(action('resume')).to_have_count(0)
    assert 'Pineapple Games Test' in page.inner_text('body')
    fits()
    private()

    # Automatic refresh must update the counts without a write.
    active['players'] += 1
    page.clock.fast_forward(31000)
    expect(card(active).locator('[data-metric="players"]')).to_contain_text('38')
    confirm(action('stop'), apply=False)
    confirm(action('advance'), apply=False)
    confirm(card(poll).locator('button[data-action="cancel"]'), apply=False)
    assert not writes('control')
    confirm(action('pause'))
    expect(page.locator('#status')).to_contain_text(re.compile(r'refresh', re.I))
    expect(action('pause')).to_be_disabled()
    assert len(writes('control')) == 1
    page.clock.fast_forward(31000)
    expect(action('pause')).to_be_disabled()
    page.click('#refresh')
    expect(action('resume')).to_be_enabled()
    assert len(writes('control')) == 1
    confirm(action('resume'))
    expect(action('pause')).to_be_enabled()
    assert [p['action'] for p in writes('control')] == ['pause', 'resume']
    fits()

    # Preview changes are local, and saving a stage leaves the other tone intact.
    page.click('#toggleBanter')
    expect(page.locator('#banter')).to_be_visible()
    lines = page.locator('#lines')
    expect(lines).to_be_visible()
    expect(lines).to_be_enabled()
    expect(page.locator('#tone')).to_have_value('cheeky')
    expect(page.locator('#stage')).to_have_value('opening')
    defaults = lines.input_value()
    assert defaults and defaults != original
    lines.fill('one\ntwo\nthree\nfour\nfive\nsix')
    expect(page.locator('#save')).to_be_disabled()
    lines.fill('x' * 101)
    expect(page.locator('#save')).to_be_disabled()
    lines.fill(edited)
    expect(page.locator('#sample')).to_contain_text(edited)
    expect(page.locator('#sample b')).to_have_count(0)
    page.click('#toggleDashboard')
    page.click('#refresh')
    expect(page.locator('#refresh')).to_be_enabled()
    page.click('#toggleBanter')
    expect(lines).to_have_value(edited)
    fits()
    private()
    confirm(page.locator('#save'), apply=False)
    assert not writes('saveBanter')
    confirm(page.locator('#save'))
    expect(lines).to_be_enabled()
    if width == 1280:
        expect(page.locator('#banterStatus')).to_contain_text('Reload')
        expect(page.locator('#save')).to_be_disabled()
        confirm(page.locator('#reloadBanter'))
        expect(lines).to_be_enabled()
        expect(lines).to_have_value(edited)
    else:
        expect(page.locator('#banterStatus')).to_contain_text('Saved')
    assert voice['lines'] == {'friendly': {'winner': [original]}, 'cheeky': {'opening': [edited]}}
    page.click('#reset')
    expect(lines).to_have_value(defaults)
    assert len(writes('saveBanter')) == 1
    confirm(page.locator('#save'))
    expect(lines).to_be_enabled()
    assert not voice['lines'].get('cheeky') and voice['lines']['friendly']['winner'] == [original]
    assert [p['revision'] for p in writes('saveBanter')] == [7, 8]
    page.select_option('#tone', 'friendly')
    page.select_option('#stage', 'winner')
    expect(lines).to_have_value(original)
    private()
    page.evaluate("window.dispatchEvent(new StorageEvent('storage', {key:'pineapple.community.auth.v1',newValue:null}))")
    expect(page.locator('#gate')).to_be_visible()
    expect(page.locator('#console')).to_be_hidden()
    expect(page.locator('article[data-round]')).to_have_count(0)
    expect(lines).to_have_value('')
    expect(page.locator('#sample')).to_be_empty()
    assert not errors, errors
    page.close()
    print('PASS', width, 'host access, live counts, controls, ambiguous pause, voice editing, reset and privacy')


with sync_playwright() as api:
    browser = api.chromium.launch(executable_path=shutil.which('google-chrome') or shutil.which('chromium'),
                                  args=['--no-sandbox'])
    for viewport in (320, 390, 1280):
        check(browser, viewport)
    browser.close()
