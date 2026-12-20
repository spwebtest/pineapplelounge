"""Local-only browser rehearsal. All requests, including authentication, are fixtures."""
import mimetypes, os, shutil
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parent.parent
origin='https://thepineapplelounge.co.uk'
def check(browser,width):
    page=browser.new_page(viewport={'width':width,'height':850},timezone_id='America/New_York')
    page.set_default_timeout(4000)
    errors=[]; requests=[]; results=[409,503,200]; dates=[]
    page.on("pageerror",lambda e: errors.append(str(e)))
    def route(r):
        url=r.request.url
        if url.startswith(origin+'/bot-'):
            path=root/url.split('/')[-1].split('?')[0]
            return r.fulfill(path=path,content_type=mimetypes.guess_type(path)[0])
        headers={'access-control-allow-origin':origin,'access-control-allow-headers':'authorization,content-type,apikey','access-control-allow-methods':'POST'}
        if r.request.method=='OPTIONS':return r.fulfill(status=204,headers=headers)
        if '/auth/v1/token?' in url:
            return r.fulfill(json={'access_token':'mock','refresh_token':'rotated'},headers=headers)
        if url.endswith('/functions/v1/pineapple-calendar-owner'):
            req=r.request.post_data_json
            if req['op']=='dates':return r.fulfill(json={'ok':True,'dates':dates},headers=headers)
            assert req['op']=='saveDraft' and 'enabled' not in req
            requests.append(req)
            status=results.pop(0)
            return r.fulfill(status=status,headers=headers,json={'ok':status==200,'schedule':[dict(date=x['date'],revision=x['revision'],enabled=False,releaseAt=1900000000000,closeAt=1900046800000) for x in req['entries']]})
        r.abort()
    page.route('**/*',route)
    page.goto(origin+'/bot-posting-settings.html')
    page.locator('a[href="bot-teaser-week.html"]').click()
    page.wait_for_selector('#status:not(:empty)')
    assert page.locator('#planner').is_hidden()
    first=datetime.fromisoformat(page.input_value('#first')).replace(tzinfo=ZoneInfo('Europe/London'))
    def locked(offset):
        day=first+timedelta(days=offset)
        return dict(date=day.date().isoformat(),revision=1,locked=True,
                    releaseAt=int(day.replace(hour=8,minute=15).timestamp()*1000),
                    closeAt=int(day.replace(hour=21,minute=45).timestamp()*1000))
    dates.append(locked(2))
    page.evaluate("""localStorage.setItem('pineapple.community.auth.v1',JSON.stringify({refreshToken:'synthetic'}))""")
    page.click('#connect')
    page.wait_for_selector('#days button')
    assert page.locator('#days button').count()==7
    assert page.input_value('#release')=='07:00'
    assert 'Posting off' not in page.inner_text('nav')
    assert 'start or stop' in page.inner_text('footer')
    def fits():
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'),width
    fits()
    page.fill('#question','What gets wetter as it dries?')
    page.fill('#answer','A towel')
    page.click('summary')
    page.fill('#variants','Towel\nBath towel')
    page.fill('#hint','You might find one beside the bath.')
    page.fill('#hintTime','21:30')
    page.click('#review')
    assert 'hint must follow' in page.inner_text('#status')
    page.fill('#hintTime','13:00')
    page.click('#next')
    page.fill('#question','What has keys but no locks?')
    page.fill('#answer','A piano')
    page.click('#next')
    assert page.inner_text('#state')=='Locked' and page.is_hidden('#editor')
    assert page.is_disabled('#question') and page.is_hidden('#clear') and page.is_hidden('#message')
    assert 'UK' in page.inner_text('#previewTitle')
    assert page.locator('#timeline time').all_inner_texts()==['08:15','21:45']
    assert page.locator('#timeline span').all_inner_texts()==['Question','Reveal']
    assert 'towel' not in page.inner_text('#planner').lower()
    assert 'piano' not in page.inner_text('#planner').lower()
    fits()
    page.click('#next')
    assert page.is_visible('#editor') and page.is_visible('#message') and page.is_enabled('#question')
    page.locator('#days button').first.click()
    assert page.input_value('#answer')=='A towel'
    assert 'towel' not in page.inner_text('aside').lower()
    fits()
    if os.getenv('CAPTURE'):page.screenshot(path='/tmp/week-'+str(width)+'.png',full_page=True)
    page.click('#review')
    assert not page.is_enabled('#save')
    assert page.locator('#summary article').count()==2
    assert page.evaluate("document.querySelector('dialog').scrollWidth<=document.querySelector('dialog').clientWidth")
    for text in ['version has changed','Could not confirm',None]:
        page.check('#approved');page.click('#save')
        if text:
            page.wait_for_function("s=>document.getElementById('notice').textContent.includes(s)",arg=text)
            assert page.is_visible('#confirm')
        else:page.wait_for_selector('#confirm',state='hidden')
    assert len(requests)==3 and requests[0]==requests[1]==requests[2]
    assert requests[0]['entries'][0]['variants']==['Towel','Bath towel']
    assert page.inner_text('#progress')=='3 of 7 saved · 1 locked'
    assert 'Scheduled games are unchanged' in page.inner_text('#status')
    assert [e['date'] for e in requests[0]['entries']]==[locked(i)['date'] for i in (0,1)]
    dates[:]=[locked(i) for i in range(7)]
    page.click('#connect')
    page.wait_for_function("document.getElementById('progress').textContent==='7 of 7 saved · 7 locked'")
    assert page.locator('#days small').all_inner_texts()==['Locked']*7
    assert page.is_disabled('#review') and page.is_hidden('#editor')
    page.locator('#days button').last.click()
    assert page.is_disabled('#next') and len(requests)==3
    fits()
    assert 'towel' not in page.evaluate("JSON.stringify(localStorage)+JSON.stringify(sessionStorage)").lower()
    assert not errors,errors
    page.close()
    print('PASS',width,'signed-out, locked UK dates, two-day review, hint order, conflict, failed save, retry and privacy')
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=shutil.which('google-chrome') or shutil.which('chromium'),args=['--no-sandbox'])
    for w in [390,1280,320]: check(b,w)
    b.close()
