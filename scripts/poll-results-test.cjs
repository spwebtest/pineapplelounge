// The real builder, with every page, login, database and Telegram request intercepted.
const {chromium}=require('playwright');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),origin='https://thepineapplelounge.co.uk';
const html=fs.readFileSync(path.join(root,'telegram-poll-builder.html'),'utf8');
const owner=html.match(/user\?\.id!=='([^']+)'/)[1];
const headers={'access-control-allow-origin':origin,'access-control-allow-headers':'authorization,content-type,apikey,prefer',
  'access-control-allow-methods':'GET,POST,OPTIONS'};
const now='2026-12-26T10:00:00Z';
const statuses=['posted','waiting','closing','ready','posting','held','uncertain','failed'];
function history(){
  const rows=statuses.map((status,i)=>({
    id:'job-'+i,telegram_poll_id:'poll-'+i,status:'sent',scheduled_at:now,updated_at:now,
    payload:{question:'Quiz '+i,is_anonymous:i>1,...(i?{correct_option_id:1}:{correct_option_ids:[1]})},
    result_seconds:300,result_due_at:'2027-06-19T11:05:00Z',result_status:status,
    result_summary:i?null:'Blue 3 · Green 1\nWinner <b>Blue</b>',
    result_error:i===5?'Check the test topic <img src=test>':null
  }));
  rows.push({id:'ordinary',status:'sent',scheduled_at:now,updated_at:now,payload:{question:'Untimed',is_anonymous:true}});
  return rows;
}
async function run(browser,width){
  const ctx=await browser.newContext({serviceWorkers:'block',timezoneId:'America/New_York',locale:'en-GB',
    viewport:{width,height:860},hasTouch:width<600,isMobile:width<600});
  const errors=[],queue=[],actions=[],prompts=[],jobs=history();
  const votes=[['Alex',0],['Tessa',1],['Alex',1],['Sam',-1]].map(([name,answer],i)=>({
    voter_id:name,voter_name:name,option_ids:answer===-1?[]:[answer],update_id:i,
    received_at:new Date(Date.parse('2027-06-19T11:02:00Z')+i*100).toISOString()
  }));
  await ctx.addInitScript(()=>localStorage.setItem('pineapple.community.auth.v1',JSON.stringify({refreshToken:'local-fixture'})));
  await ctx.route('**/*',route=>{
    const req=route.request(),url=new URL(req.url()),p=url.pathname,method=req.method();
    if(method==='OPTIONS')return route.fulfill({status:204,headers});
    if(url.origin===origin&&method==='GET'&&['/telegram-poll-builder.html','/pineapple-management.css'].includes(p))
      return route.fulfill({path:root+p,contentType:(p.endsWith('.html')?'text/html':'text/css')+'; charset=utf-8'});
    const reply=json=>route.fulfill({json,headers});
    if(p==='/auth/v1/token'&&method==='POST')return reply({user:{id:owner},access_token:'local-fixture',refresh_token:'local-fixture'});
    if(p==='/functions/v1/pineapple-telegram-polls'&&method==='POST'){
      const data=req.postDataJSON();
      actions.push(data);
      if(data.action==='cancel'){
        const j=queue.find(x=>x.id===data.id);
        if(j)j.status='cancelled';
        return reply({status:'cancelled'});
      }
      if(data.action==='send')return reply({status:'sent',telegram_message_id:99});
      if(['schedule','schedule_series'].includes(data.action)){
        const polls=data.polls||[data.poll];
        polls.forEach(poll=>queue.push({id:'queued-'+queue.length,status:'queued',scheduled_at:data.scheduled_at,
          payload:{question:poll.question,is_anonymous:poll.anonymous,options:poll.options},result_seconds:data.result_seconds}));
        return reply({status:'queued',count:polls.length});
      }
    }
    if(p==='/rest/v1/telegram_poll_jobs'&&method==='GET'){
      for(const field of ['result_seconds','result_due_at','result_status','result_summary','result_error']){
        if(!url.searchParams.get('select').split(',').includes(field))errors.push('Missing field '+field);
      }
      const status=url.searchParams.get('status');
      return reply([...jobs,...queue].filter(j=>!status||status==='eq.'+j.status));
    }
    if(p==='/rest/v1/telegram_poll_votes'&&method==='GET'&&['eq.poll-0','eq.poll-1'].includes(url.searchParams.get('poll_id')))return reply(votes);
    if(p==='/rest/v1/weekly_public_events'&&method==='GET')return reply([{title:'Sample event',club:'CJs',event_date:'2027-01-02'}]);
    if(p==='/rest/v1/upcoming_public_socials'&&method==='GET')return reply([]);
    errors.push('Unexpected request '+method+' '+p);
    return route.abort();
  });
  try{
    const page=await ctx.newPage();
    page.setDefaultTimeout(6000);
    let declineResults=false;
    page.on('pageerror',e=>errors.push(e.message));
    page.on('dialog',d=>{
      prompts.push(d.message());
      return declineResults&&d.message().startsWith('Confirm automatic results')?d.dismiss():d.accept();
    });
    await page.clock.setFixedTime(new Date(now));
    await page.goto(origin+'/telegram-poll-builder.html?variant=Real%20or%20Ridiculous%3F');
    const tab=name=>page.click('[data-poll-tab="'+name+'"]');
    const fits=async label=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Overflow '+label);
    const feedback=text=>page.locator('#scheduleFeedback').filter({hasText:text}).waitFor();
    const shot=async name=>{
      if(process.env.POLL_SCREENSHOTS)await page.screenshot({path:path.join(process.env.POLL_SCREENSHOTS,name+'-'+width+'.png')});
    };
    await page.locator('#roundTools').waitFor();
    await fits('create');
    assert.equal(await page.inputValue('#resultsCreate'),'0');
    assert.deepEqual(await page.locator('#resultsCreate option').evaluateAll(xs=>xs.map(x=>Number(x.value))),[0,60,300,600,900,1800,3600]);
    assert.ok(await page.isHidden('#answerPanel'));
    await page.click('#send');
    await page.locator('#sendStatus').filter({hasText:'Sent to test group'}).waitFor();
    assert.equal(prompts.length,1);
    assert.ok(!('result_seconds' in actions[0]));
    await page.selectOption('#resultsCreate','60');
    assert.equal(await page.inputValue('#resultsCollection'),'60');
    assert.equal(await page.inputValue('#resultsSchedule'),'60');
    assert.match(await page.innerText('#resultHelpCreate'),/Telegram accepts each poll.*Pausing/);
    await shot('create');
    declineResults=true;
    await page.click('#send');
    assert.equal(actions.length,1,'Declining results must cancel the send');
    assert.match(prompts.at(-2),/TEST.*\n\n.*1 minute.*totals/);
    assert.match(prompts.at(-1),/Confirm automatic results/);
    declineResults=false;
    await page.click('#send');
    await page.locator('#send:not([disabled])').waitFor();
    assert.equal(actions.at(-1).result_seconds,60);
    assert.equal(actions.at(-1).poll.correct_option,null);
    assert.equal(actions.at(-1).poll.explanation,'');
    await page.click('#goAddCollection');
    await page.selectOption('#resultsCollection','300');
    await page.click('#postSeries');
    await page.locator('#postProgress').filter({hasText:'Complete.'}).waitFor();
    assert.equal(actions.at(-1).result_seconds,300);
    assert.equal(actions.at(-1).action,'send');
    await tab('create');
    await page.click('#nextPrompt');
    await page.click('#goAddCollection');
    await page.fill('#interval','30');
    await tab('schedule');
    await fits('schedule');
    assert.equal(await page.inputValue('#resultsSchedule'),'300');
    await page.fill('#scheduleTime','2027-03-28T01:30');
    await page.click('#schedulePoll');
    await feedback('clocks go forward');
    await page.fill('#seriesTime','2027-10-31T01:30');
    await page.click('#scheduleSeries');
    await feedback('clocks go back');
    assert.equal(actions.length,3);
    await page.fill('#scheduleTime','2026-12-27T09:00');
    await page.click('#schedulePoll');
    await feedback('Poll queued');
    assert.equal(actions.at(-1).scheduled_at,'2026-12-27T09:00:00.000Z');
    assert.equal(actions.at(-1).result_seconds,300);
    await page.selectOption('#resultsSchedule','1800');
    assert.equal(await page.inputValue('#resultsCreate'),'1800');
    await page.fill('#seriesTime','2027-06-19T12:30');
    declineResults=true;
    await page.click('#scheduleSeries');
    assert.equal(actions.length,4);
    assert.match(prompts.at(-2),/12:30 UK.*TEST.*\n\nEach poll closes after 30 minutes/);
    assert.match(prompts.at(-1),/2 results messages/);
    declineResults=false;
    await page.click('#scheduleSeries');
    await feedback('2 polls queued');
    assert.equal(actions.at(-1).action,'schedule_series');
    assert.equal(actions.at(-1).scheduled_at,'2027-06-19T11:30:00.000Z');
    assert.equal(actions.at(-1).polls.length,2);
    assert.equal(actions.at(-1).interval_seconds,30);
    assert.equal(actions.at(-1).result_seconds,1800);
    assert.ok(actions.every(a=>(a.polls||[a.poll]).every(p=>!('result_seconds' in p))));
    await shot('schedule');
    await page.selectOption('#resultsSchedule','0');
    await page.fill('#scheduleTime','2026-12-27T15:00');
    await page.click('#schedulePoll');
    await feedback('Poll queued');
    assert.ok(!('result_seconds' in actions.at(-1)));
    await page.click('#goUpcoming');
    await page.locator('#historyStatus').filter({hasText:/4 matching/}).waitFor();
    await page.getByRole('button',{name:'Cancel scheduled poll'}).first().click();
    await page.locator('#historyStatus').filter({hasText:/3 matching/}).waitFor();
    assert.equal(actions.at(-1).action,'cancel');
    await page.selectOption('#historyFilter','sent');
    const show=page.getByRole('button',{name:/Fastest Finger/});
    await show.first().waitFor();
    assert.equal(await show.count(),2,'Anonymous jobs have no named results');
    assert.equal(await page.locator('.poll-result').count(),8);
    assert.equal(await page.locator('.poll-result button,.poll-result img,.poll-result b').count(),0);
    const status=await page.innerText('#historyRows');
    for(const fragment of ['Results posted','Waiting for voting to end','Closing voting','Totals ready','Posting the totals',
      'Results paused','Delivery unconfirmed','Results failed','12:05 UK','Winner <b>Blue</b>','<img src=test>'])assert.ok(status.includes(fragment),fragment);
    await fits('history');
    await page.locator('.poll-result').first().evaluate(e=>e.scrollIntoView({block:'start'}));
    await shot('history');
    for(let i=0;i<2;i++){
      await show.nth(i).click();
      const result=page.locator('#historyRows > div').nth(i);
      await result.getByText('First correct answer',{exact:true}).waitFor();
      const text=await result.innerText();
      assert.match(text,/First to vote[\s\S]*1\. Alex[\s\S]*2\. Tessa[\s\S]*First correct answer[\s\S]*1\. Tessa[\s\S]*2\. Alex/);
      assert.doesNotMatch(text,/Sam/);
    }
    await fits('results');
    const sent=actions.length;
    await page.goto(origin+'/telegram-poll-builder.html?view=results');
    await page.locator('[data-poll-panel="history"] .poll-result').first().waitFor();
    assert.equal(await page.getAttribute('[data-poll-tab="history"]','aria-pressed'),'true');
    await page.goto(origin+'/telegram-poll-builder.html?attendance=1');
    await page.locator('#attendanceEvents input').first().check();
    await page.click('#attendanceBuild');
    await page.click('#send');
    await page.locator('#attendanceStatus').filter({hasText:'must be posted manually'}).waitFor();
    assert.equal(actions.length,sent,'Attendance stays manual');
    assert.deepEqual(errors,[]);
    console.log(width+'px poll tests passed. Open, timed, live collection, UK scheduling and clock changes, cancellation, results and manual attendance.');
  }finally{await ctx.close()}
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{for(const width of [390,1280,320])await run(browser,width)}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
