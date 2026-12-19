"""Actual manager UI with fictional owner gateway and disposable PostgreSQL only."""
from pathlib import Path
import json, subprocess
from playwright.sync_api import sync_playwright, expect
root=Path(__file__).resolve().parent.parent
server=subprocess.Popen(['node',str(root/'tests/fixtures/component-manager-server.mjs')],stdout=subprocess.PIPE,text=True)
try:
    info=json.loads(server.stdout.readline());base=f"http://127.0.0.1:{info['port']}"
    with sync_playwright() as p:
        browser=p.chromium.launch(args=['--no-sandbox'])
        external=[];errors=[]
        def context(token,width,height):
            ctx=browser.new_context(viewport={'width':width,'height':height})
            ctx.add_init_script(script=f"sessionStorage.setItem('pine.fixture.host',{json.dumps(token)})")
            def route(r):
                if r.request.url.startswith(base+'/'):r.continue_()
                else:external.append(r.request.url);r.abort()
            ctx.route('**/*',route)
            return ctx
        def page(ctx):
            p=ctx.new_page();p.on('pageerror',lambda e:errors.append(str(e)))
            p.goto(base+'/game-component-manager.html')
            expect(p.locator('#status')).to_contain_text('Test draft loaded')
            return p
        def add(p,game,component):
            p.get_by_role('checkbox',name='Select '+game,exact=True).check()
            p.get_by_role('checkbox',name='Select '+component,exact=True).check()
            p.get_by_role('button',name='Add to draft').click()
        a=context(info['tokens'][0],390,844);first=page(a);stale=page(a)
        b=context(info['tokens'][1],1280,900);other=page(b)
        expect(first.locator('#draftCount')).to_have_text('0')
        add(first,'Polo – Kiss or Miss','Intro video')
        expect(first.locator('#draftCount')).to_have_text('1')
        first.get_by_role('button',name='Save test draft').click()
        expect(first.locator('#status')).to_contain_text('Test draft saved.')
        add(stale,'Pineapple Catchphrase','Outro video')
        stale.get_by_role('button',name='Save test draft').click()
        expect(stale.locator('#status')).to_contain_text('A newer test draft exists')
        expect(stale.locator('#draftCount')).to_have_text('1')
        stale.once('dialog',lambda d:d.accept())
        stale.get_by_role('button',name='Reload saved draft').click()
        expect(stale.locator('#status')).to_contain_text('Test draft loaded')
        expect(stale.locator('#draftCount')).to_have_text('1')
        # Separate host cannot read the first host's draft (and can save their own).
        expect(other.locator('#draftCount')).to_have_text('0')
        add(other,'Pineapple Fortunes','Background music')
        other.get_by_role('button',name='Save test draft').click()
        expect(other.locator('#status')).to_contain_text('Test draft saved.')
        first.reload();expect(first.locator('#status')).to_contain_text('Test draft loaded')
        expect(first.locator('#draftCount')).to_have_text('1')
        headers={'Authorization':'Bearer '+info['tokens'][0]}
        saved=first.request.get(base+'/fixture/draft',headers=headers).json()
        assert saved['plan']['assignments']['polo-game']==['intro']
        assert saved['plan']['assignments']['pineapple-fortunes']==[]
        assert first.request.get(base+'/fixture/draft').status==403
        restricted={'Authorization':'Bearer '+info['tokens'][2]}
        assert first.request.get(base+'/fixture/draft',headers=restricted).status==403
        assert first.request.post(base+'/fixture/draft',headers=restricted,data={'revision':0,'plan':{'version':1,'assignments':{}}}).status==403
        assert first.request.get(base+'/fixture/draft',headers={'X-Fixture-Host':info['tokens'][0]}).status==403
        assert first.request.get(base+'/fixture/draft',headers={'Authorization':'Bearer invalid'}).status==403
        # Browser cannot select another owner's identity by sending an extra header.
        spoofed=first.request.get(base+'/fixture/draft',headers={**headers,'X-Fixture-Owner':'00000000-0000-0000-0000-000000000002'}).json()
        assert spoofed==saved
        denied=context(info['tokens'][2],390,844)
        dp=denied.new_page();dp.goto(base+'/game-component-manager.html')
        expect(dp.locator('#status')).to_contain_text('Test storage unavailable')
        expect(dp.locator('#save')).to_be_disabled()
        denied.close()
        assert first.request.get(base+'/tests/fixtures/component-manager-server.mjs').status==404
        for plan in [
            {'version':1,'assignments':{'polo-game':['not-a-component']}},
            {'version':1,'assignments':{'invented-id':['intro']}},
            {'version':1,'assignments':{'polo-game':['intro','intro']}},
            {'version':1,'assignments':{},'publish':True}]:
            assert first.request.post(base+'/fixture/draft',headers=headers,data={'revision':saved['revision'],'plan':plan}).status==400
        for p in [first,stale,other]:
            assert p.evaluate("localStorage.getItem('pineapple.component-manager.drafts.v1')===null")
            assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
        assert not external and not errors,(external,errors)
        a.close();b.close();browser.close()
        print('PASS actual manager database UI: portrait/desktop, explicit save/reload, stale-tab safety, owner isolation, invalid plan and anonymous denial, no local draft overwrite or external requests')
finally:
    server.terminate();server.wait(timeout=10)
