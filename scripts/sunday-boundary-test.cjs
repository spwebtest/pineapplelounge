// Offline Sunday Review boundary tests. Nothing can approve, save or leave this fixture.
// CHROMIUM_PATH=/path/to/chromium node scripts/sunday-boundary-test.cjs
'use strict';
const {chromium}=require('playwright');
const path=require('node:path');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const origin='https://sunday-boundary.invalid';
const url=origin+'/bot-sunday.html';
const types={html:'text/html',css:'text/css',js:'text/javascript'};
const session='export const sundayRequest=request=>window.syntheticReview(request);';
const week='2026-12-28';
function fixture(monday,editable){
  const modes={themes:'manual',teasers:'review',games:'review'};
  const items=Array.from({length:7},(_,i)=>{
    const date=new Date(Date.parse(monday+'T12:00Z')+i*86400000).toISOString().slice(0,10);
    return Object.keys(modes).map(area=>{
      const booked=area==='games'&&(i===0||i===3);
      const draft=area==='teasers'&&i===0||area==='games'&&i===1;
      return {date,area,revision:'fixture-'+i,status:booked?'scheduled':draft?'draft':'empty',
        title:booked?'Existing booking':draft?'Unpublished draft':'',
        detail:draft?'Private fixture text':'',time:booked?'20:30':area==='games'?'15:00':'07:00',
        customTime:booked,canRetime:area==='games'&&(i!==0||editable),
        promoStatus:booked?'sent':undefined};
    });
  }).flat();
  return {ok:true,week:monday,items,modes,gameTime:'15:00'};
}
async function run(browser,width){
  const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width,height:width===320?650:830},
    timezoneId:'America/Los_Angeles',locale:'en-US',isMobile:width<600,hasTouch:width<600});
  try{
    const page=await ctx.newPage(),errors=[],requests=[];
    let guest=true,editable=true;
    page.setDefaultTimeout(6500);
    page.on('pageerror',e=>errors.push(e.message));
    await ctx.route('**/*',route=>{
      const req=route.request(),u=new URL(req.url()),file=u.pathname.slice(1);
      if(req.method()==='GET'&&u.origin===origin){
        if(file==='bot-calendar-session.js')return route.fulfill({body:session,contentType:types.js});
        if(/^(bot-sunday|pineapple-management)\.(js|css|html)$/.test(file)){
          return route.fulfill({path:path.join(root,file),contentType:types[file.split('.').at(-1)]+'; charset=utf-8'});
        }
      }
      errors.push('Unexpected network request');
      return route.abort();
    });
    await page.exposeFunction('syntheticReview',p=>{
      requests.push(p);
      if(p.op!=='view')throw Error('No writes allowed');
      if(guest)throw Error('denied');
      return fixture(p.week,editable);
    });
    const at=selector=>page.locator(selector);
    const noWrites=()=>assert.deepEqual(requests.filter(x=>x.op!=='view'),[],'Stale selection sent a write');
    const fit=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),
      'Horizontal scrolling at '+width+'px');
    const ready=()=>at('#desk[aria-busy=false]:visible').waitFor();
    const set=t=>page.clock.setFixedTime(new Date(t));
    const open=async(timestamp,expect,select=false)=>{
      await set(timestamp);
      await page.goto(url+(select?'?week='+expect:''));
      await ready();
      assert.equal(await at('#week').inputValue(),expect);
      await fit();
    };
    const game=at('.day').first().locator('[data-area=games]');
    const confirm=at('#confirm'),dialog=at('#dialog'),time=at('#gameTime');
    const edit=async()=>{
      if(!await game.evaluate(el=>el.open))await game.locator('summary').click();
      await game.getByRole('button',{name:'Change time'}).click();
      assert.equal(await time.inputValue(),'20:30');
      assert.match(await at('#content').innerText(),/announcement/i);
      assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    };
    // A stale confirmation must re-read first instead of silently changing the
    // checked selection, keeping the modal open, or handing a write to the server.
    const stale=async(timestamp,expectedWeek)=>{
      const start=requests.length;
      assert.ok(await confirm.isEnabled());
      await set(timestamp);
      if(await dialog.isVisible()&&await confirm.isEnabled())await confirm.click();
      await ready();
      noWrites();
      await dialog.waitFor({state:'hidden'});
      assert.deepEqual(requests.slice(start),[{op:'view',week:expectedWeek}]);
      assert.match(await at('#status').innerText(),/changed|date|time|refresh|minute|review again|too close/i);
      assert.equal(await at('#week').inputValue(),expectedWeek);
      await fit();
    };
    await set('2026-12-27T23:59:30Z');
    await page.goto(url);
    await at('#gate').waitFor();
    await at('#status').filter({hasText:/owner/i}).waitFor();
    await at('#refresh:enabled').waitFor();
    assert.equal(await at('.slot').count(),0);
    assert.ok(await at('#desk').isHidden());
    assert.ok(!(await at('body').textContent()).includes('Private fixture text'));
    guest=false;
    await at('#refresh').click();
    await ready();
    assert.equal(await at('#week').inputValue(),week);
    assert.match(await at('#range').innerText(),/28 Dec 2026.*3 Jan 2027/);
    assert.equal(await at('.slot').count(),21);
    await at('#review').click();
    assert.equal(await at('.choice').count(),2);
    assert.ok(await confirm.isDisabled());
    await at('#agree').check();
    await stale('2026-12-28T00:00:05Z',week);

    // Monday's teaser can no longer be approved. Its game remains editable.
    assert.equal(await at('.day').first().locator('.slot').count(),1);
    assert.match(await game.innerText(),/20:30/);
    assert.match(await at('#counts').innerText(),/2 scheduled/);
    assert.equal(await at('.slot[data-state=scheduled]').count(),2);
    await at('#review').click();
    assert.ok(!await at('#agree').isChecked(),'Consent must be renewed');
    assert.equal(await at('.choice').count(),1);
    assert.match(await at('.choice').innerText(),/Tue 29 Dec/);
    await at('#cancel').click();
    await open('2026-12-28T00:01:00Z','2027-01-04');

    // Summer and winter Monday rollovers occur at different UTC times.
    for(const [stamp,monday] of [
      ['2027-03-28T22:59:40Z','2027-03-29'],['2027-03-28T23:00:05Z','2027-04-05'],
      ['2027-10-31T23:59:40Z','2027-11-01'],['2027-11-01T00:00:05Z','2027-11-08']
    ]){
      await open(stamp,monday);
      if(monday==='2027-03-29'){
        await at('#review').click();
        await at('#agree').check();
        await stale('2027-03-28T23:00:01Z',monday);
      }
    }

    for(const [monday,utcHour] of [[week,20],['2027-03-29',19]]){
      const local=minutes=>monday+'T'+utcHour+':'+minutes+':00Z';
      editable=true;
      await open(local('10'),monday,true);
      await edit();
      // In London it is 20:10. Exactly five minutes is still too close.
      for(const value of ['13:00','20:14','20:15']){
        await time.fill(value);
        assert.ok(await confirm.isDisabled(),'Allowed an invalid same-day start of '+value);
      }
      await time.fill('20:16');
      assert.ok(await confirm.isEnabled(),'Six minutes is enough lead time');
      const reset=at('#content input[type=checkbox]');
      if(await reset.isVisible()&&await reset.isEnabled()){
        await reset.check();
        assert.ok(await confirm.isDisabled(),'Reset to a past default should not submit');
        await reset.uncheck();
      }
      await time.fill('20:20');
      assert.ok(await confirm.isEnabled());
      // The proposed time becomes invalid while the original game is still editable.
      await set(local('15'));
      if(await dialog.isVisible()&&await confirm.isEnabled())await confirm.click();
      await ready();
      noWrites();
      if(await dialog.isVisible()){
        assert.ok(await confirm.isDisabled());
        await at('#cancel').click();
      }
      // The original 20:30 booking also has a strict five-minute cutoff.
      // Keep the server flag true at equality to exercise the browser's own guard.
      for(const minute of ['25','29']){
        editable=true;
        await open(local('24'),monday,true);
        await edit();
        await time.fill('21:30');
        editable=minute==='25';
        await stale(local(minute),monday);
        assert.equal(await at('[id="'+monday+'-games"]').count(),0);
        assert.match(await at('.day h3').first().innerText(),/Tuesday/);
        assert.equal(await at('.slot[data-state=scheduled]').count(),1);
        assert.match(await at('#counts').innerText(),/1 scheduled/);
      }
    }
    noWrites();
    assert.deepEqual(errors,[]);
    console.log('Sunday Review guest, UK midnight, DST, counts and retime checks passed at '+width+'px');
  }finally{await ctx.close()}
}
module.exports=(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,
    args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
  try{for(const width of [320,390,1280])await run(browser,width)}
  finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
