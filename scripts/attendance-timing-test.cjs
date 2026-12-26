// Run with CHROMIUM_PATH=/path/to/chromium node scripts/attendance-timing-test.cjs.
// Only synthetic identities and a local event calendar. No passthrough routes.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
const origin='https://attendance-fixture.invalid';
const file='/attendance-weekly-test.html';
const api='/functions/v1/pineapple-attendance-test';
const week='2026-12-28', time=week+'T09:00', batchId='11111111-1111-4111-8111-111111111111';

// Substitute configuration, leaving the page's authentication and posting logic intact.
const html=fs.readFileSync(root+file,'utf8')
  .replace(/const api='[^']+',key='[^']+'/, "const api='"+origin+"',key='fixture'")
  .replace(/user\?\.id!=='[^']+'/, "user?.id!=='fixture-owner'")
  .replaceAll('https://t.me/c/',origin+'/mock-topic/')
  .replace(/'\d{9,}'/g,"'1001'");
assert.ok(html.includes("key='fixture'")&&html.includes("user?.id!=='fixture-owner'"),
  'Update the synthetic configuration if the page authentication changes');
const styles=new Map(['/pineapple-management.css','/admin-desktop.css'].map(p=>{
  const local=[root+p,path.join(root,'..','hub',p)].find(f=>fs.existsSync(f));
  assert.ok(local,'Missing local stylesheet '+p);
  return [p,local];
}));

// The two feeds intentionally share an ID. Both records must survive grouping.
const calendar={
  weekly_public_events:[
    {id:1,title:'Winter party',event_time:'21:00:00',club:'Afterdark',event_date:'2026-12-30'},
    {id:2,title:'New year social',club:'CJ’s',event_date:'2027-01-01'},
    {id:3,title:'First dance',club:'Ecclesia',event_date:'2027-01-02'},
    {id:4,title:'Second dance',club:'Ecclesia',event_date:'2027-01-03'},
    {id:6,title:'Spring change',club:'CJ’s',event_time:'10:00',event_date:'2027-03-28'},
    {id:7,title:'Autumn change',club:'CJ’s',event_time:'10:00',event_date:'2027-10-31'}
  ],
  upcoming_public_socials:[
    {id:1,title:'Pre-drinks',event_time:'18:30:00',associated_club:'Afterdark',club:'Cafe',event_date:'2026-12-30'},
    {id:5,title:'Lunch',club:'Cafe',associated_club:null,event_date:'2027-01-03'}
  ]
};
function event(source,id,date){
  const table=source==='clubs'?calendar.weekly_public_events:calendar.upcoming_public_socials;
  const item=table.find(row=>row.id===id);
  return {source,id:String(id),date,title:item.title,time:item.event_time||'',club:item.club,association:item.associated_club||''};
}
const references={
  cjs:[event('clubs',2,'2027-01-01')],
  afterdark:[event('clubs',1,'2026-12-30'),event('socials',1,'2026-12-30')],
  ecclesia:[event('clubs',3,'2027-01-02'),event('clubs',4,'2027-01-03')],
  socials:[event('socials',5,'2027-01-03')]
};
const counts={queued:0,sending:0,sent:0,uncertain:0,failed:0,held:0,cancelled:0};
function verifyItem(item){
  assert.deepEqual(Object.keys(item).sort(),['events','poll','topic']);
  assert.ok(Object.hasOwn(references,item.topic));
  assert.deepEqual(item.events,references[item.topic]);
  assert.deepEqual(Object.keys(item.poll).sort(),['anonymous','multiple_answers','options','question']);
  assert.equal(item.poll.anonymous,false);
  assert.equal(item.poll.multiple_answers,item.topic==='ecclesia');
  assert.ok(item.poll.question.trim()&&item.poll.options.length>=2);
}

async function run(browser,width){
  const ctx=await browser.newContext({viewport:{width,height:850},isMobile:width<600,hasTouch:width<600,
    serviceWorkers:'block',timezoneId:'America/Los_Angeles',locale:'en-US'});
  const errors=[],calls=[],prompts=[];
  const requests=action=>calls.filter(c=>c.action===action);
  let accept=false,queued=null,clock=true,fail='',extra=[],blockAuth=null;
  await ctx.addInitScript(()=>localStorage.setItem('pineapple.community.auth.v1',JSON.stringify({refreshToken:'fixture'})));
  await ctx.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),p=url.pathname;
    const reply=(json,status=200)=>route.fulfill({status,json});
    const deny=reason=>{errors.push(reason);return route.abort()};
    if(url.origin!==origin)return deny('Unexpected external request');
    if(req.method()==='GET'){
      if(p===file)return route.fulfill({body:html,contentType:'text/html; charset=utf-8'});
      if(styles.has(p))return route.fulfill({path:styles.get(p),contentType:'text/css; charset=utf-8'});
      const table=p.split('/').at(-1);
      if(p==='/rest/v1/'+table&&Object.hasOwn(calendar,table)){
        const start=url.searchParams.get('event_date')?.match(/^gte\.(\d{4}-\d{2}-\d{2})$/)?.[1];
        const end=url.searchParams.get('and')?.match(/^\(event_date\.lte\.(\d{4}-\d{2}-\d{2})\)$/)?.[1];
        if(!start||!end)return deny('Missing calendar boundaries');
        if(fail==='calendar')return reply({},503);
        const entries=calendar[table].filter(e=>e.event_date>=start&&e.event_date<=end);
        return reply(fail==='removed'?entries.filter(e=>e.id!==4):entries);
      }
    }
    if(req.method()!=='POST')return deny('Unexpected route or method');
    if(p==='/auth/v1/token'){
      if(req.postDataJSON()?.refresh_token!=='fixture')return deny('Unexpected login');
      if(blockAuth)await blockAuth;
      return reply({access_token:'local',refresh_token:'renewed',user:{id:'fixture-owner'}});
    }
    if(p!==api)return deny('Unexpected endpoint');
    const body=req.postDataJSON();
    if(body.environment!=='test'||req.headers().authorization!=='Bearer local')return deny('Unsafe destination or session');
    calls.push(body);
    switch(body.action){
      case 'list_attendance':
        if(fail==='list')return reply({error:'Fixture monitor unavailable'},503);
        return reply({status:'ok',clock_active:clock,batches:[...(queued?[queued]:[]),...extra]});
      case 'cancel_attendance':{
        if(!queued||body.batch_id!==queued.batch_id||!queued.counts.queued)return deny('Unexpected cancellation');
        if(fail==='cancel')return reply({error:'Queue changed'},409);
        const count=queued.counts.queued;
        queued.counts={...queued.counts,queued:0,cancelled:count};
        return reply({status:'cancelled',count});
      }
      case 'schedule_attendance':{
        if(fail==='changed')return reply({error:'Calendar changed. Review the events.'},409);
        if(fail==='network')return route.abort('connectionreset');
        const count=body.items.length;
        queued={batch_id:batchId,week,scheduled_at:time+':00Z',counts:{...counts,queued:count}};
        const scheduled_at=fail==='wrong-time'?'2026-12-28T10:00:00Z':queued.scheduled_at;
        return reply({status:'queued',count,scheduled_at,batch_id:batchId});
      }
      case 'send_attendance':
        if(fail==='send')return route.abort('connectionreset');
        return reply({status:'sent',topic:1,message_id:2});
      default:return deny('Unexpected attendance action');
    }
  });
  try{
    const page=await ctx.newPage();
    page.setDefaultTimeout(6000);
    page.on('pageerror',e=>errors.push(e.message));
    page.on('dialog',d=>{prompts.push(d.message());return accept?d.accept():d.dismiss()});
    // Monday in London, still Sunday in California.
    await page.clock.setFixedTime(new Date('2026-12-28T00:30:00Z'));
    await page.goto(origin+file);
    const at=selector=>page.locator(selector);
    const cards=at('#attendanceWeeklyPreview section');
    const checked=i=>cards.nth(i).locator('input[type=checkbox]');
    const schedule=at('#attendanceSchedule'), when=at('#attendanceScheduleAt');
    const monitor=at('#attendanceBatchesRows'), cancel=monitor.locator('button:enabled');
    const generate=async()=>{
      await at('#attendanceWeekly').click();
      await cards.nth(3).waitFor();
      assert.equal(await cards.count(),4);
      assert.equal(await cards.locator('input:checked').count(),0);
    };
    const fit=async()=>{
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),
        'Horizontal overflow at '+width+'px');
    };
    const batchMessage=pattern=>at('#attendanceBatchStatus').filter({hasText:pattern}).waitFor();
    const refresh=async()=>{
      const done=page.waitForResponse(r=>r.url()===origin+api&&r.request().postDataJSON().action==='list_attendance');
      await at('#attendanceBatchesLoad').click();
      await done;
      await at('#attendanceBatchesLoad:enabled').waitFor();
    };
    const scheduleCalls=()=>requests('schedule_attendance');
    const sendCalls=()=>requests('send_attendance');
    const noPost=async()=>{
      const n=calls.length,dialogCount=prompts.length;
      if(await schedule.isEnabled())await schedule.click();
      assert.equal(prompts.length,dialogCount,'No confirmation for invalid drafts');
      assert.equal(calls.length,n,'Invalid draft must not submit');
    };
    assert.equal(await at('#attendanceWeek').inputValue(),week);
    assert.match(await at('#attendanceWeekLabel').textContent(),/28 Dec 2026.*3 Jan 2027/);
    assert.ok(await at('#attendanceEnvironment option[value=main]').isDisabled());
    await generate();
    assert.equal(await when.inputValue(),time);
    assert.equal(calls.length,0);
    await noPost();
    await checked(1).check();
    // The earlier linked social sets the cutoff for the club poll.
    await when.fill('2026-12-30T18:30');
    await noPost();
    await batchMessage(/pre-drinks.*18:30 UK/i);
    await when.fill(time);
    assert.equal(await at('#attendanceBatchStatus').textContent(),'');
    const contrast=await at('.arrival').evaluate(box=>{
      const brightness=colour=>colour.match(/[0-9]+/g).slice(0,3).map(Number).map(n=>n/255).map(n=>n<=0.04045?n/12.92:((n+0.055)/1.055)**2.4)
        .reduce((v,n,i)=>v+n*[0.2126,0.7152,0.0722][i],0);
      const bg=brightness(getComputedStyle(box).backgroundColor);
      return [...box.querySelectorAll('h3,small,label')].map(el=>{
        const ink=brightness(getComputedStyle(el).color);
        return (Math.max(bg,ink)+0.05)/(Math.min(bg,ink)+0.05);
      });
    });
    assert.ok(contrast.length>=3&&contrast.every(n=>n>=4.5),'Timing instructions should contrast against the schedule panel');
    if(process.env.ATTENDANCE_SCREENSHOT_DIR){
      await when.evaluate(el=>el.scrollIntoView({block:'center'}));
      await page.screenshot({path:path.join(process.env.ATTENDANCE_SCREENSHOT_DIR,'attendance-'+width+'.png')});
    }
    await when.fill('');
    await noPost();
    for(const invalid of [week+'T00:15',week+'T00:31','2026-12-31T08:00','2027-03-01T09:00']){
      await when.fill(invalid);
      await noPost();
    }
    await when.fill(time);
    await fit();

    // An edit removes approval, and a new week discards the old roster completely.
    const question=cards.nth(1).locator('textarea').first();
    await question.fill('Revised club question?');
    assert.ok(!await checked(1).isChecked());
    await noPost();
    await checked(1).check();
    await at('#attendanceWeek').fill('2027-01-08');
    assert.equal(await at('#attendanceWeek').inputValue(),'2027-01-04');
    assert.equal(await cards.count(),0);
    await at('#attendanceWeekly').click();
    await at('#attendanceWeeklyPreview').filter({hasText:/no upcoming|no events/i}).waitFor();
    assert.equal(await cards.count(),0);
    await at('#attendanceWeek').fill('2027-01-03');
    assert.equal(await at('#attendanceWeek').inputValue(),week);
    await generate();
    await when.fill(time);
    await checked(1).check();
    await checked(2).check();
    await schedule.click();
    assert.equal(prompts.length,1);
    assert.match(prompts[0],/TEST/i);
    assert.match(prompts[0],/09:00/);
    assert.match(prompts[0],/voter|named/i);
    assert.equal(calls.length,0,'Declining must send nothing');

    // A stale preview must not be scheduled if sign-in finishes after changing weeks.
    accept=true;
    let resume;
    blockAuth=new Promise(resolve=>resume=resolve);
    try{
      const started=page.waitForRequest(r=>new URL(r.url()).pathname==='/auth/v1/token');
      await schedule.click();
      await started;
      assert.ok(await when.isDisabled()&&await schedule.isDisabled()&&await checked(1).isDisabled());
      await at('#attendanceWeek').fill('2027-01-04');
      assert.equal(await cards.count(),0);
    }finally{resume();blockAuth=null}
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('pineapple.community.auth.v1')).refreshToken==='renewed');
    await at('#attendanceWeek').fill(week);
    await generate();
    assert.equal(calls.length,0,'Do not submit stale previews after authentication');

    // Only ticked cards are queued, and never posted immediately.
    await checked(1).check();
    await checked(2).check();
    await schedule.click();
    await batchMessage(/queued|scheduled/i);
    await cancel.waitFor();
    assert.equal(scheduleCalls().length,1);
    const first=scheduleCalls()[0];
    assert.deepEqual(Object.keys(first).sort(),['action','environment','items','local_time','week']);
    assert.equal(first.week,week);
    assert.equal(first.local_time,time);
    assert.deepEqual(first.items.map(x=>x.topic),['afterdark','ecclesia']);
    first.items.forEach(verifyItem);
    assert.equal(sendCalls().length,0);
    assert.match(await monitor.innerText(),/09:00/);
    assert.ok(await checked(1).isDisabled()&&await checked(2).isDisabled());
    assert.ok(await checked(0).isEnabled()&&await checked(3).isEnabled());
    await noPost();
    await fit();

    // Cancelling a queued batch has a separate confirmation. No cancelling a sent poll.
    accept=false;
    await cancel.click();
    assert.equal(requests('cancel_attendance').length,0);
    accept=true;
    fail='cancel';
    await cancel.click();
    await at('#attendanceBatchesStatus').filter({hasText:/changed|refresh|review/i}).waitFor();
    assert.equal(requests('cancel_attendance').length,1);
    fail='';
    await refresh();
    await cancel.click();
    await monitor.filter({hasText:/cancelled/i}).waitFor();
    assert.deepEqual(requests('cancel_attendance'),Array(2).fill({action:'cancel_attendance',batch_id:batchId,environment:'test'}));
    assert.equal(await cancel.count(),0);
    assert.equal(scheduleCalls().length,1);
    assert.equal(sendCalls().length,0);

    // A monitor error must not make a dispatch look successful. Paused means no queueing.
    fail='list';
    await refresh();
    await at('#attendanceBatchesStatus').filter({hasText:/refresh|unavailable/i}).waitFor();
    fail='';
    extra=[{week,batch_id:'fixture-other',scheduled_at:'2026-12-30T13:25:00Z',
      counts:{...counts,sent:1,uncertain:1,held:1,failed:2}}];
    clock=false;
    await refresh();
    assert.match(await at('#attendanceClock').innerText(),/paused/i);
    const displayed=await monitor.innerText();
    for(const phrase of [/13:25/,/sent/i,/uncertain/i,/held/i,/failed/i,/check.*test topic/i])assert.match(displayed,phrase);
    assert.equal(await cancel.count(),1);assert.match(await cancel.innerText(),/cancel pending/i);
    await checked(0).check();
    await noPost();
    await batchMessage(/paused/i);
    clock=true;
    await refresh();
    assert.doesNotMatch(await at('#attendanceClock').textContent(),/paused/i);
    await fit();

    // Rejected calendar, then loss of acknowledgement. The latter locks the affected card.
    fail='changed';
    await schedule.click();
    await batchMessage(/calendar changed|review the events/i);
    assert.equal(scheduleCalls().length,2);
    assert.equal(sendCalls().length,0);
    await generate();
    fail='network';
    await checked(0).check();
    await schedule.click();
    await batchMessage(/unconfirmed.*refresh.*test topic/i);
    assert.equal(scheduleCalls().length,3);
    assert.ok(await checked(0).isDisabled());
    assert.ok(await cards.nth(0).locator('button').isDisabled());
    assert.ok(await checked(3).isEnabled());
    await noPost();
    await fit();

    // The second poll changed or could not be checked. Do not send the first.
    await checked(1).check();
    await checked(2).check();
    for(const [fault,pattern] of [['removed',/calendar changed/i],['calendar',/calendar unavailable/i]]){
      fail=fault;
      await at('#attendancePostNow').click();
      await batchMessage(pattern);
      assert.equal(sendCalls().length,0);
    }
    // A partial, uncertain immediate batch must stop before sending the next approved item.
    fail='send';
    await at('#attendancePostNow').click();
    await batchMessage(/stopped.*check Telegram/i);
    assert.equal(sendCalls().length,1);
    assert.ok(await checked(1).isDisabled());
    assert.ok(await checked(2).isEnabled());
    fail='';
    await cards.nth(3).locator('button').click();
    await cards.nth(3).getByText(/Sent to TEST/).waitFor();
    assert.deepEqual(sendCalls().map(c=>c.topic),['afterdark','socials']);
    for(const {action,environment,week:sentWeek,...item} of sendCalls()){
      assert.equal(sentWeek,week);
      verifyItem(item);
    }
    // A response confirming a different time must not unlock the poll for another booking.
    await generate();
    fail='wrong-time';
    await checked(0).check();
    await schedule.click();
    await batchMessage(/unconfirmed.*test topic/i);
    assert.ok(await checked(0).isDisabled());
    assert.equal(scheduleCalls().length,4);
    fail='';

    // Both directions of the planner hand-off preserve the actual UK Monday.
    const beforeLink=calls.length,dialogs=prompts.length;
    await page.clock.setFixedTime(new Date('2026-12-26T16:00:00Z'));
    for(const invalid of ['2026-12-29','2026-12-28&week=2027-01-04','2026-12-14','2027-02-30','bad']){
      await page.goto(origin+file+'?week='+invalid);
      await at('#attendanceStatus').filter({hasText:/invalid|out of date/i}).waitFor();
      assert.equal(await cards.count(),0);
    }
    await page.goto(origin+file+'?week='+week+'&send=true&approve=1');
    await cards.nth(3).waitFor();
    assert.equal(await at('#attendanceWeek').inputValue(),week);
    assert.equal(await at('#attendanceReturn').getAttribute('href'),'bot-sunday.html?week='+week);
    assert.equal(await cards.locator('input:checked').count(),0);
    assert.ok(await schedule.isDisabled()&&await at('#attendancePostNow').isDisabled());
    await fit();
    assert.equal(calls.length,beforeLink);
    assert.equal(prompts.length,dialogs);
    // One later card has already started. Reject the whole batch before confirmation or login.
    await checked(0).check();
    await checked(1).check();
    await page.clock.setFixedTime(new Date('2026-12-30T18:30:00Z'));
    await at('#attendancePostNow').click();
    await batchMessage(/pre-drinks.*18:30 UK/i);
    await cards.nth(1).locator('button').click();
    assert.equal(prompts.length,dialogs);
    assert.equal(calls.length,beforeLink);
    // More than a week before the selected Monday is too early even inside eight weeks.
    await page.clock.setFixedTime(new Date('2027-03-02T10:00:00Z'));
    await page.goto(origin+file+'?week=2027-03-22');
    await checked(0).check();
    await when.fill('2027-03-14T23:59');
    await noPost();
    await batchMessage(/Monday before/i);
    // The chosen UK time must exist exactly once, even in a US browser.
    const beforeDst=calls.length;
    accept=false;
    for(const [monday,sunday] of [['2027-03-22','2027-03-28'],['2027-10-25','2027-10-31']]){
      await page.clock.setFixedTime(new Date(monday+'T00:30:00Z'));
      await at('#attendanceWeek').fill(monday);
      await at('#attendanceWeekly').click();
      await checked(0).check();
      await when.fill(sunday+'T01:30');
      await noPost();
      await batchMessage(/clocks change/i);
      await when.fill(sunday+'T10:00');
      await noPost();
      await batchMessage(/before.*10:00 UK/i);
      await when.fill(monday+'T00:31');
      await noPost();
      await when.fill(sunday+'T09:00');
      const beforeValid=prompts.length;
      await schedule.click();
      assert.equal(prompts.length,beforeValid+1);
      assert.match(prompts.at(-1),/09:00 UK/);
    }
    assert.equal(calls.length,beforeDst);
    assert.equal(scheduleCalls().length,4);
    assert.deepEqual(errors,[]);
    console.log('Offline attendance timing passed at '+width+'px');
  }finally{await ctx.close()}
}
module.exports=(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,
    args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
  try{for(const width of [320,390,1280])await run(browser,width)}
  finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
