// CHROMIUM_PATH=/path/to/chromium node scripts/sunday-attendance-test.cjs
// Exercise the real owner session and Sunday UI. Every URL is intercepted locally.
'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {chromium}=require('playwright');
const origin='https://sunday-attendance.invalid';
const root=path.join(__dirname,'..');
const first='2027-03-29',second='2027-04-05';
const endpoint='/functions/v1/pineapple-attendance-test';
const types={js:'text/javascript',css:'text/css',html:'text/html'};
const read=file=>fs.readFileSync(path.join(root,file),'utf8')
  .replace(/https:\/\/[\w.-]+\.supabase\.co/g,origin)
  .replace(/const allowedOrigins = .+;/,'const allowedOrigins = new Set(["'+origin+'"]);')
  .replace(/const publishableKey = .+;/,'const publishableKey = "fixture";');

function plan(week,site){
  const modes=site?{themes:'manual'}:{games:'manual',teasers:'review'};
  const items=Array.from({length:7},(_,i)=>Object.keys(modes).map(area=>({
    date:new Date(Date.parse(week+'T12:00Z')+i*86400000).toISOString().slice(0,10),area,
    revision:'test',title:'Example',time:area==='games'?'19:00':'07:00',
    status:!i&&area==='teasers'?'draft':'empty'
  }))).flat();
  return {ok:true,week,items,modes,gameTime:'19:00'};
}
const batch=(week,counts)=>({week,batch_id:'example-'+week,scheduled_at:week+'T08:00:00Z',counts});
const list=(...batches)=>({status:'ok',clock_active:true,batches});

async function run(browser,width){
  const ctx=await browser.newContext({viewport:{width,height:780},serviceWorkers:'block',
    timezoneId:'America/Los_Angeles',isMobile:width<600,hasTouch:width<600});
  try{
    const page=await ctx.newPage(),errors=[];
    page.setDefaultTimeout(5000);
    page.on('pageerror',error=>errors.push(error.message));
    let auth=0,site=0,games=0,lists=0,hold;
    let reply=list(batch(first,{queued:2}),batch(second,{uncertain:3}));
    await ctx.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url()),file=url.pathname.slice(1);
      try{
        assert.equal(url.origin,origin);
        if(req.method()==='GET'){
          assert.match(file,/^(bot-sunday\.(html|js|css)|pineapple-management\.css|bot-calendar-session\.js)$/);
          return route.fulfill({body:read(file),contentType:types[file.split('.').pop()]+'; charset=utf-8'});
        }
        assert.equal(req.method(),'POST');
        const body=req.postDataJSON();
        if(url.pathname==='/auth/v1/token'){
          auth++;
          assert.deepEqual(body,{refresh_token:'test-refresh'});
          return route.fulfill({json:{access_token:'test-access',refresh_token:'test-refresh'}});
        }
        assert.equal(req.headers().authorization,'Bearer test-access');
        if(url.pathname===endpoint){
          lists++;
          assert.deepEqual(body,{action:'list_attendance',environment:'test'});
          const snapshot=reply;
          if(hold){const wait=hold;hold=null;await wait;}
          return snapshot?route.fulfill({json:snapshot}):route.fulfill({status:503,json:{}});
        }
        const local=url.pathname==='/rest/v1/rpc/pine_sunday_owner_v1';
        if(local)site++;
        else{assert.equal(url.pathname,'/functions/v1/pineapple-calendar-owner');games++;}
        const week=(local?body.p:body.request).week,view={op:'view',week};
        assert.deepEqual(body,local?{p:view}:{op:'sunday',request:view});
        return route.fulfill({json:plan(week,local)});
      }catch(err){errors.push(err.message);return route.abort();}
    });
    const card=page.locator('#attendanceReview'),summary=page.locator('#attendanceSummary');
    const refresh=()=>page.locator('#refresh').click();
    async function check(week,pattern){
      await page.locator('#desk[aria-busy=false]:visible').waitFor();
      await summary.filter({hasText:pattern}).waitFor();
      assert.equal(await page.locator('#attendanceLink').getAttribute('href'),'attendance-weekly-test.html?week='+week);
      assert.match(await page.locator('#review').innerText(),/\(1\)/);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    }
    await page.clock.setFixedTime(new Date('2027-03-28T19:00:00Z'));
    await page.goto(origin+'/bot-sunday.html');
    await page.locator('#status[data-type=error]').waitFor();
    assert.ok(await card.isHidden());
    assert.deepEqual([auth,site,games,lists],[0,0,0,0]);
    await page.evaluate(()=>localStorage.setItem('pineapple.community.auth.v1','{"refreshToken":"test-refresh"}'));
    await refresh();
    await check(first,/2 queued/);
    assert.match(await summary.innerText(),/09:00/); // British Summer Time
    assert.doesNotMatch(await summary.innerText(),/uncertain|test topic/i);
    assert.match(await card.innerText(),/named|voter/i);
    assert.match(await card.innerText(),/stay[s]? open|remain[s]? open/i);
    await page.locator('#review').click();
    assert.equal(await page.locator('#content .choice').count(),1);
    await page.locator('#cancel').click();

    // The slower first week's list must never overwrite the newly selected week.
    let release;
    hold=new Promise(done=>release=done);
    const requested=page.waitForRequest(req=>req.url()===origin+endpoint);
    await refresh();
    await requested;
    try{
      await page.locator('#week').selectOption(second);
      await check(second,/test topic/i);
      assert.doesNotMatch(await summary.innerText(),/queued/i);
    }finally{release();}
    await page.waitForLoadState('networkidle');
    await check(second,/test topic/i);

    reply={...list(batch(second,{queued:1})),clock_active:false};
    await refresh();
    await check(second,/paused/i);
    for(const invalid of [null,list(batch(second,{queued:'2'}))]){
      reply=invalid;
      const done=page.waitForResponse(res=>res.url()===origin+endpoint);
      await refresh();
      await done;
      await check(second,/unavailable/i);
      assert.doesNotMatch(await summary.innerText(),/paused|2 queued/i);
    }
    assert.deepEqual([auth,site,games,lists],[6,6,6,6]);
    assert.deepEqual(errors,[]);
    console.log('Read-only Sunday attendance passed at '+width+'px');
  }finally{await ctx.close();}
}
module.exports=(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,
    args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
  try{for(const width of [320,390,1280])await run(browser,width);}
  finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
