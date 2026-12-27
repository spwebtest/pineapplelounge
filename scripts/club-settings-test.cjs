// Owner controls with local, synthetic responses. Every request stays in the fixture.
'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {chromium}=require('playwright');
const origin='https://clubs.invalid';
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const pageSource=read('attendance-weekly-test.html')
  .replace(/const api='[^']+',key='[^']+'/, "const api='"+origin+"',key='fixture'")
  .replace(/user\?\.id!=='[^']+'/, "user?.id!=='fixture-owner'");
const week='2026-12-28';

async function run(browser,width){
  const context=await browser.newContext({viewport:{width,height:850},offline:true,serviceWorkers:'block'});
  try{
    const page=await context.newPage(),errors=[],requests=[];
    page.setDefaultTimeout(4500);
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>localStorage.setItem('pineapple.community.auth.v1',JSON.stringify({refreshToken:'example'})));
    let signIns=0,revision=2,mode='auto',reject=false,accept=false,cancelled=false;
    page.on('dialog',d=>accept?d.accept():d.dismiss());
    await context.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url()),file=url.pathname.slice(1);
      try{
        assert.equal(url.origin,origin);
        if(req.method()==='GET'){
          assert.match(file,/^(attendance-weekly-test\.html|[\w.-]+\.(css|js|mjs))$/);
          const type=file.endsWith('html')?'text/html':file.endsWith('css')?'text/css':'text/javascript';
          return route.fulfill({body:type==='text/html'?pageSource:read(file),contentType:type+'; charset=utf-8'});
        }
        const body=req.postDataJSON();
        if(file==='auth/v1/token'){
          signIns++;
          return route.fulfill({json:{user:{id:'fixture-owner'},access_token:'fixture',refresh_token:'example'}});
        }
        assert.equal(req.headers().authorization,'Bearer fixture');
        assert.equal(body.environment,'test');
        if(file==='functions/v1/pineapple-attendance-test'){
          if(body.action==='list_attendance')return route.fulfill({json:{status:'ok',clock_active:true,batches:[
            {week,batch_id:'fixture',scheduled_at:week+'T09:00Z',counts:cancelled?{cancelled:1}:{queued:1}}
          ]}});
          if(body.action==='cancel_attendance'){
            assert.equal(body.batch_id,'fixture');
            cancelled=true;
            return route.fulfill({json:{status:'cancelled',count:1}});
          }
          assert.equal(body.action,'club_preview');
          return route.fulfill({json:{status:'ok',range_start:body.week,clubs:['cjs','afterdark','ecclesia'].map(topic=>({topic,events:[]}))}});
        }
        assert.equal(file,'functions/v1/pineapple-club-prep-test');
        assert.equal(body.action,'settings');
        requests.push(body);
        if(reject)return route.fulfill({status:409,json:{status:'conflict'}});
        if(body.mode){
          assert.equal(body.revision,revision);
          mode=body.mode;revision++;
        }
        return route.fulfill({json:{week:body.week,mode,revision,status:'ok',clock_active:body.week===week,
          outcomes:body.week===week?{cjs:'existing',afterdark:cancelled?'cancelled':'attached',ecclesia:'skipped'}:{cjs:'review'}}});
      }catch(e){errors.push(e.message);return route.abort()}
    });
    await page.clock.setFixedTime(new Date('2026-12-27T14:00Z'));
    await page.goto(origin+'/attendance-weekly-test.html?clubs=1&mode=manual');
    const toggle=page.locator('#clubAutoSwitch'),refresh=page.locator('#clubAutoRefresh');
    const waitFor=text=>page.locator('#clubAutoMode').filter({hasText:text}).waitFor();
    await waitFor('Auto');
    await page.locator('.cw-card').first().waitFor();
    assert.equal(signIns,1);
    assert.deepEqual(requests,[{action:'settings',environment:'test',week}]);
    assert.match(await page.locator('#clubAutoLog').innerText(),/Afterdark\s+Poster and links added/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await toggle.click();
    assert.equal(requests.length,1);
    accept=true;
    await toggle.click();
    await waitFor('Manual');
    assert.deepEqual(requests[1],{action:'settings',environment:'test',week,mode:'manual',revision:2});
    reject=true;
    await toggle.click();
    await waitFor('unconfirmed');
    assert.equal(requests.length,3);
    assert.ok(await toggle.isDisabled());
    await refresh.click();
    await waitFor('unavailable');
    await page.locator('.cw-card').first().waitFor();
    reject=false;
    await refresh.click();
    await waitFor('Manual');
    await toggle.click();
    await waitFor('Auto');
    assert.equal(revision,4);
    await page.locator('#attendanceBatchesLoad').click();
    await page.locator('#attendanceBatchesRows .stop-queue').click();
    await page.locator('#clubAutoLog').filter({hasText:'Cancelled'}).waitFor();
    assert.equal(requests.at(-1).mode,undefined);
    assert.equal(revision,4);
    await page.locator('#attendanceThisWeek').click();
    await waitFor('Schedule paused');
    assert.match(await page.locator('#clubAutoLog').innerText(),/Needs review/);
    assert.equal(requests.at(-1).week,'2026-12-21');
    assert.deepEqual(errors,[]);
    console.log(width+'px · owner mode, revision, cancelled confirmation, conflict, refresh and paused week passed.');
  }finally{await context.close()}
}
(async()=>{
  const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--disable-gpu','--disable-dev-shm-usage']}:{});
  try{for(const width of [320,390,1280])await run(browser,width)}
  finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
