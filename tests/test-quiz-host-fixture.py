"""End-to-end loopback-only host/public UI test against real composed Node domain."""
from pathlib import Path
import json, subprocess
from playwright.sync_api import sync_playwright, expect

root=Path(__file__).resolve().parent.parent
with sync_playwright() as p:
    browser=p.chromium.launch(args=['--no-sandbox'])
    for width,height in [(390,844),(1280,900)]:
        server=subprocess.Popen(['node',str(root/'tests/fixtures/quiz-host-server.mjs')],stdout=subprocess.PIPE,text=True)
        try:
            info=json.loads(server.stdout.readline());base=f"http://127.0.0.1:{info['port']}"
            context=browser.new_context(viewport={'width':width,'height':height})
            external=[]
            def route(r):
                if r.request.url.startswith(base+'/'):r.continue_()
                else:external.append(r.request.url);r.abort()
            context.route('**/*',route)
            host=context.new_page();public=context.new_page();errors=[]
            for page in [host,public]:page.on('pageerror',lambda e:errors.append(str(e)))
            host.goto(base+'/host.html');public.goto(base+'/host.html?view=public')
            expect(host.locator('#phase')).to_have_text('ready')
            expect(public.locator('#hostControls')).to_be_hidden()
            assert public.request.post(base+'/host',data={'action':'start'}).status==403
            assert public.request.get(base+'/components/server/quiz-host-controller.mjs').status==404
            # Authenticate a permitted owner and restricted host; reject everyone else.
            def auth(index):
                return {'Authorization':'Bearer '+info['tokens'][index]}
            for i in [2,3,4,5]:
                assert host.request.post(base+'/host',headers={**auth(i),'X-Fixture-Owner':'00000000-0000-0000-0000-000000000001'},data={'action':'start','sessionId':'fixture-quiz-1','quizScope':'clue-lock-in'}).status==403
                assert host.request.post(base+'/host',headers=auth(i),data={'action':'view'}).status==403
                assert host.request.post(base+'/simulate',headers=auth(i),data={'playerId':101,'roundId':'fruit','guess':'pear'}).status==403
            assert host.request.post(base+'/host',headers={'X-Fixture-Host':info['token']},data={'action':'start'}).status==403
            assert host.request.post(base+'/host',headers={'Authorization':'Bearer invalid'},data={'action':'start'}).status==403
            assert host.request.post(base+'/host',headers=auth(0),data={'action':'view'}).status==200
            assert host.request.post(base+'/host',headers=auth(1),data={'action':'view'}).status==200
            assert host.request.get(base+'/public').json()['quiz']['phase']=='ready'
            host.locator('#token').fill(info['tokens'][1])
            host.get_by_role('button',name='Start quiz').click()
            expect(host.locator('#phase')).to_have_text('Round 1 of 2 · open')
            host.get_by_role('button',name='Next clue').click()
            expect(host.locator('#clues')).to_contain_text('Green and grows on trees')
            host.locator('#guess').fill('pear')
            host.get_by_role('button',name='Simulate private guess').click()
            expect(host.locator('#counts')).to_contain_text('Correct: 1')
            public.get_by_role('button',name='Refresh view').click()
            expect(public.locator('#suspense')).to_contain_text('Someone has the correct answer!')
            expect(public.locator('#answer')).to_be_empty()
            expect(public.locator('#publicScores')).to_have_text('Final scores not published.')
            assert not public.locator('.results-table').count()
            host.get_by_role('button',name='Close guesses').click()
            expect(host.locator('#phase')).to_contain_text('closed')
            for i in [2,3,4,5]:
                assert public.request.post(base+'/host',headers=auth(i),data={'action':'reveal','roundId':'fruit'}).status==403
            assert not public.request.get(base+'/public').json()['quiz']['round'].get('answer')
            host.get_by_role('button',name='Reveal answer').click()
            expect(host.locator('#answer')).to_have_text('pear')
            expect(host.locator('#hostScores .results-points').first).to_have_text('1')
            public.get_by_role('button',name='Refresh view').click()
            expect(public.locator('#answer')).to_have_text('pear')
            expect(public.locator('#publicScores')).to_have_text('Final scores not published.')
            host.get_by_role('button',name='Next round / finish').click()
            expect(host.locator('#phase')).to_have_text('Round 2 of 2 · open')
            host.locator('#guess').fill('blue')
            host.get_by_role('button',name='Simulate private guess').click()
            expect(host.locator('#counts')).to_contain_text('Correct: 1')
            host.get_by_role('button',name='Close guesses').click()
            expect(host.locator('#phase')).to_contain_text('closed')
            host.get_by_role('button',name='Reveal answer').click()
            expect(host.locator('#answer')).to_have_text('blue')
            host.get_by_role('button',name='Next round / finish').click()
            expect(host.locator('#phase')).to_have_text('complete')
            public.get_by_role('button',name='Refresh view').click()
            expect(public.locator('#publicScores')).to_have_text('Final scores not published.')
            for i in [2,3,4,5]:
                assert public.request.post(base+'/host',headers=auth(i),data={'action':'publish-results','mode':'individual'}).status==403
            assert public.request.get(base+'/public').json()['published'] is None
            host.locator('#token').fill(info['token'])
            host.get_by_role('button',name='Publish final scores').click()
            expect(host.locator('#publicScores .results-winner')).to_contain_text('Pine Star · 2 pts')
            public.get_by_role('button',name='Refresh view').click()
            expect(public.locator('#publicScores .results-winner')).to_contain_text('Pine Star · 2 pts')
            assert public.locator('#publicScores .results-points').all_inner_texts()==['2','0']
            assert not errors and not external,(errors,external)
            for page in [host,public]:assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
            context.close()
            print(f'PASS full fixture host/public flow {width}x{height}: private intake, suspense, explicit reveal and final publication, no network or private source')
        finally:
            server.terminate();server.wait(timeout=10)
    browser.close()
