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
    game_mode:'auto',result_seconds:300,result_due_at:'2027-06-19T11:05:00Z',result_status:status,
    result_summary:i?null:'Blue 3 · Green 1\nWinner <b>Blue</b>',
    result_error:i===5?'Check the test topic <img src=test>':null
  }));
  const manual={game_mode:'manual',status:'sent',scheduled_at:now,updated_at:now,
    telegram_message_id:78,telegram_poll_id:'manual-poll',manual_end_at:null,result_seconds:null,result_status:null};
  for(const [id,change] of [
    ['Ordinary legacy',{game_mode:null}],['No message',{telegram_message_id:null}],['No poll',{telegram_poll_id:null}],
    ['End already requested',{manual_end_at:now}],['Closing',{result_status:'closing'}],
    ['Finished',{result_status:'posted',manual_end_at:now,result_summary:'Manual totals · 3 votes'}],
    ['Manual game',{}],['Lost response',{telegram_message_id:79,telegram_poll_id:'other-poll'}]
  ])rows.push({...manual,...change,id,payload:{question:id,is_anonymous:true}});
  return rows;
}
async function run(browser,width){
  const ctx=await browser.newContext({serviceWorkers:'block',timezoneId:'America/New_York',locale:'en-GB',
    viewport:{width,height:860},hasTouch:width<600,isMobile:width<600});
  const errors=[],queue=[],actions=[],prompts=[],jobs=history(),saves=[];
  const covers=[{key:'film-quiz',title:'Film Quiz'},{key:'geography-quiz',title:'Geography Quiz'}];
  const artworkReads=[];
  let rejection;
  const refuse=(code,error)=>{rejection={code,error}};
  const legacyQuiz={id:'legacy-quiz',title:'Old quiz',question:'Which month comes first?',options:['May','June'],
    anonymous:true,kind:'quiz',multiple_answers:false,correct_option:0,explanation:'May is the fifth month.'};
  const legacySeries={id:'legacy-series',name:'Old collection',game:'custom',interval_seconds:30,
    polls:[{question:'Pick your favourites',kind:'regular',options:['Sun','Rain'],multiple_answers:true,
      anonymous:true,is_anonymous:true,correct_option:null,explanation:''}]};
  const crimeSeries={id:'crime-series',name:'Rate the crime',game:'crime',interval_seconds:5,
    polls:['Eating the last biscuit','Skipping a queue'].map(question=>({
      question,kind:'regular',options:['Mild','Severe'],multiple_answers:false,anonymous:false
    }))};
  const namedNotice=/Telegram shows each voter’s name and choices/;
  let historyReads=0,holdFinish,finishResponse,holdSchedule,finishSchedule;
  const votes=[['Alex',0],['Tessa',1],['Alex',1],['Sam',-1]].map(([name,answer],i)=>({
    voter_id:name,voter_name:name,option_ids:answer===-1?[]:[answer],update_id:i,
    received_at:new Date(Date.parse('2027-06-19T11:02:00Z')+i*100).toISOString()
  }));
  await ctx.addInitScript(()=>localStorage.setItem('pineapple.community.auth.v1',JSON.stringify({refreshToken:'local-fixture'})));
  await ctx.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),p=url.pathname,method=req.method();
    if(method==='OPTIONS')return route.fulfill({status:204,headers});
    if(url.origin===origin&&method==='GET'&&['/telegram-poll-builder.html','/attendance-weekly-test.html',
      '/pineapple-management.css','/admin-desktop.css','/club-preview.css','/weekly-event-lists.js'].includes(p))
      return route.fulfill({path:root+p,contentType:(p.endsWith('.html')?'text/html':p.endsWith('.js')?'text/javascript':'text/css')+'; charset=utf-8'});
    const reply=json=>route.fulfill({json,headers});
    if(p==='/auth/v1/token'&&method==='POST')return reply({user:{id:owner},access_token:'local-fixture',refresh_token:'local-fixture'});
    if(p==='/rest/v1/telegram_poll_library'||p==='/rest/v1/telegram_poll_series'){
      if(method==='GET')return reply(p.endsWith('library')?[legacyQuiz]:[legacySeries,crimeSeries]);
      saves.push({method,data:req.postDataJSON()});
      return reply([{id:'new-copy'}]);
    }
    if(p==='/functions/v1/pineapple-telegram-polls'&&method==='POST'){
      const data=req.postDataJSON();
      if(data.action==='game_artwork'){
        artworkReads.push(data);
        return reply({artwork:covers});
      }
      actions.push(data);
      const delivery=['send','schedule','schedule_series'].includes(data.action);
      if(delivery!==Boolean(data.opening?.game))errors.push('Unexpected opening for '+data.action);
      if(delivery&&(data.polls||[data.poll]).some(p=>'opening' in p))errors.push('Opening belongs at the top level');
      if(delivery&&rejection){
        const json=rejection;
        rejection=null;
        return route.fulfill({status:409,json,headers});
      }
      if(data.action==='finish_game'){
        if(data.id==='Lost response')return route.abort();
        if(holdFinish)await holdFinish;
        const job=jobs.find(x=>x.id===data.id);
        job.result_status='waiting';
        job.manual_end_at=now;
        return reply({status:'waiting'});
      }
      if(data.action==='cancel'){
        const j=queue.find(x=>x.id===data.id);
        if(j)j.status='cancelled';
        return reply({status:'cancelled'});
      }
      if(data.action==='send')return reply({status:'sent',telegram_message_id:99});
      if(['schedule','schedule_series'].includes(data.action)){
        if(holdSchedule)await holdSchedule;
        const polls=data.polls||[data.poll];
        polls.forEach(poll=>queue.push({id:'queued-'+queue.length,status:'queued',scheduled_at:data.scheduled_at,
          payload:{question:poll.question,is_anonymous:poll.anonymous,options:poll.options},game_mode:data.game_mode,result_seconds:data.result_seconds}));
        return reply({status:'queued',count:polls.length});
      }
    }
    if(p==='/rest/v1/telegram_poll_jobs'&&method==='GET'){
      historyReads++;
      if(url.searchParams.get('select')==='payload,updated_at')return reply([]);
      for(const field of ['game_mode','manual_end_at','result_seconds','result_due_at','result_status','result_summary','result_error']){
        if(!url.searchParams.get('select').split(',').includes(field))errors.push('Missing field '+field);
      }
      const status=url.searchParams.get('status');
      if(url.searchParams.has('updated_at')){
        const since=url.searchParams.get('updated_at');
        if(status!=='eq.failed'||url.searchParams.get('owner_id')!=='eq.'+owner||
            !['gte.2026-12-19T10:00:06.000Z','gte.2026-12-19T10:00:00.000Z'].includes(since))errors.push('Unmatched recent poll filter '+since);
        return reply([{status:'failed',payload:{question:'Failed delivery example'},updated_at:now,scheduled_at:now}]);
      }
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
    let declineResults=false,declineFinish=0;
    page.on('pageerror',e=>errors.push(e.message));
    page.on('dialog',d=>{
      prompts.push(d.message());
      const stop=declineResults&&d.message().startsWith('Confirm automatic results')||
        declineFinish===1&&d.message().startsWith('End voting in')||declineFinish===2&&d.message().startsWith('End poll &');
      return stop?d.dismiss():d.accept();
    });
    await page.clock.setFixedTime(new Date(now));
    await page.goto(origin+'/telegram-poll-builder.html?variant=Real%20or%20Ridiculous%3F');
    const tab=name=>page.click('[data-poll-tab="'+name+'"]');
    const fits=async label=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Overflow '+label);
    const feedback=text=>page.locator('#scheduleFeedback').filter({hasText:text}).waitFor();
    const queued=async (message,count)=>{
      await feedback(message);
      assert.equal(await page.innerText('#scheduleFeedback'),message+' Check History & Results for delivery.');
      assert.equal(queue.length,count);
    };
    const shot=async name=>{
      if(process.env.POLL_SCREENSHOTS)await page.screenshot({path:path.join(process.env.POLL_SCREENSHOTS,name+'-'+width+'.png')});
    };
    await page.locator('#roundTools').waitFor();
    await fits('create');
    assert.equal(await page.locator('#anonymous').count(),0);
    assert.match(await page.innerText('#previewType'),/^Named poll/);
    const votingNotes=page.locator('[data-voting-info]:visible');
    assert.equal(await votingNotes.count(),2);
    for(const notice of await votingNotes.allInnerTexts())assert.match(notice,namedNotice);
    const choose=mode=>page.locator('[data-mode="'+mode+'"]:visible').click();
    const selected=mode=>page.locator('[data-mode="'+mode+'"][aria-pressed=true]').count();
    assert.equal(await selected('manual'),3);
    assert.ok(await page.isHidden('#resultsCreate'));
    assert.ok(await page.isHidden('#attendance'));
    assert.equal(await page.getAttribute('.poll-paths a:last-child','href'),'attendance-weekly-test.html');
    assert.deepEqual(await page.locator('#resultsCreate option').evaluateAll(xs=>xs.map(x=>Number(x.value))),[60,300,600,900,1800,3600]);
    await shot('manual');
    assert.ok(await page.isHidden('#answerPanel'));
    await page.click('#send');
    await page.locator('#sendStatus').filter({hasText:'Sent to test group'}).waitFor();
    assert.equal(prompts.length,1);
    assert.match(prompts[0],namedNotice);
    assert.match(prompts[0],/One post at launch. The poll includes the poster, instructions and voting time/);
    assert.match(prompts[0],/Cover · Real or Ridiculous\?.*game’s own artwork/);
    assert.doesNotMatch(prompts[0],/generic/i);
    assert.match(await page.innerText('#deliveryModeNote'),/Manual close.*Results after voting closes/);
    assert.deepEqual(actions[0].opening,{game:'ridiculous'});
    assert.doesNotMatch(await page.innerText('#sendStatus'),/Message 99/);
    assert.ok(!('result_seconds' in actions[0]));
    assert.equal(actions[0].game_mode,'manual');
    await choose('auto');
    assert.equal(await selected('auto'),3);
    await page.selectOption('#resultsCreate','60');
    assert.equal(await page.inputValue('#resultsCollection'),'60');
    assert.equal(await page.inputValue('#resultsSchedule'),'60');
    assert.match(await page.innerText('#resultHelpCreate'),/Telegram accepts each poll.*Pausing/);
    await shot('create');
    declineResults=true;
    await page.click('#send');
    assert.equal(actions.length,1,'Declining results must cancel the send');
    assert.match(prompts.at(-2),/Game polls \(test group\).*\n\n.*1 minute.*totals/);
    assert.match(prompts.at(-1),/Confirm automatic results/);
    declineResults=false;
    await page.click('#send');
    await page.locator('#send:not([disabled])').waitFor();
    assert.equal(actions.at(-1).result_seconds,60);
    assert.equal(actions.at(-1).poll.correct_option,null);
    assert.equal(actions.at(-1).poll.explanation,'');
    await page.click('#goAddCollection');
    assert.match(await votingNotes.innerText(),namedNotice);
    await page.selectOption('#resultsCollection','300');
    await page.click('#postSeries');
    await page.locator('#postProgress').filter({hasText:'Complete.'}).waitFor();
    assert.equal(actions.at(-1).result_seconds,300);
    assert.equal(actions.at(-1).action,'send');
    assert.equal(await page.inputValue('#seriesGame'),'custom','A collection must not inherit Showdown');
    assert.deepEqual(actions.at(-1).opening,{game:'custom',count:1,index:0,first_id:actions.at(-1).id});
    await tab('create');
    await page.click('#nextPrompt');
    await page.click('#goAddCollection');
    await page.fill('#interval','30');
    await page.selectOption('#seriesGame','flirt');
    const plan=page.locator('[data-poll-panel=collections] [data-opening]');
    assert.match(await plan.innerText(),/Rate the Flirt.*first poll.*every 30 seconds/);
    assert.match(await plan.innerText(),/5 minutes per poll.*Results after each poll closes/);
    await fits('collection opening');
    await tab('schedule');
    await fits('schedule');
    assert.match(await votingNotes.innerText(),namedNotice);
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
    await queued('Poll queued.',1);
    assert.equal(actions.at(-1).scheduled_at,'2026-12-27T09:00:00.000Z');
    assert.deepEqual(actions.at(-1).opening,{game:'ridiculous'});
    assert.equal(actions.at(-1).result_seconds,300);
    await page.selectOption('#resultsSchedule','1800');
    assert.equal(await page.inputValue('#resultsCreate'),'1800');
    await page.fill('#seriesTime','2027-06-19T12:30');
    declineResults=true;
    await page.click('#scheduleSeries');
    assert.equal(actions.length,4);
    assert.equal(await page.textContent('#scheduleFeedback'),'','Declining cannot leave a previous booking confirmation visible');
    assert.match(prompts.at(-2),/12:30 UK.*Game polls \(test group\).*\n\nEach poll closes after 30 minutes/);
    assert.match(prompts.at(-1),/2 results messages/);
    declineResults=false;
    await page.click('#scheduleSeries');
    await queued('2 polls queued.',3);
    assert.equal(actions.at(-1).action,'schedule_series');
    assert.deepEqual(actions.at(-1).opening,{game:'flirt'});
    assert.match(prompts.at(-2),/Rate the Flirt.*first poll.*every 30 seconds.*Cover · Flirt or Divert/);
    assert.equal(actions.at(-1).scheduled_at,'2027-06-19T11:30:00.000Z');
    assert.equal(actions.at(-1).polls.length,2);
    assert.equal(actions.at(-1).interval_seconds,30);
    assert.equal(actions.at(-1).result_seconds,1800);
    assert.ok(actions.every(a=>(a.polls||[a.poll]).every(p=>!('result_seconds' in p))));
    await shot('schedule');
    await choose('manual');
    assert.ok(await page.isHidden('#resultsSchedule'));
    assert.equal(await selected('manual'),3);
    await page.fill('#scheduleTime','2026-12-27T15:00');
    // The Create tab already holds the same success text. A new single booking
    // must still replace the collection confirmation in the Schedule tab.
    holdSchedule=new Promise(resolve=>finishSchedule=resolve);
    await page.click('#schedulePoll');
    try{
      assert.ok(await page.isDisabled('#schedulePoll'));
      assert.ok(await page.isDisabled('#scheduleSeries'));
      assert.doesNotMatch(await page.innerText('#scheduleFeedback'),/queued/i);
    }finally{finishSchedule();holdSchedule=null}
    await queued('Poll queued.',4);
    assert.equal(actions.length,6);
    assert.equal(actions.at(-1).action,'schedule');
    assert.ok(!('result_seconds' in actions.at(-1)));
    await page.fill('#seriesTime','2027-06-20T15:00');
    await page.click('#scheduleSeries');
    await queued('2 polls queued.',6);
    assert.equal(actions.length,7);
    assert.ok(await page.isEnabled('#schedulePoll'));
    assert.ok(await page.isEnabled('#scheduleSeries'));
    assert.equal(actions.at(-1).action,'schedule_series');
    assert.equal(actions.at(-1).game_mode,'manual');
    for(const request of actions){
      assert.equal(request.purpose,'game');
      assert.equal(request.game_mode,request.result_seconds?'auto':'manual');
      if(request.game_mode==='manual')assert.ok(!Object.hasOwn(request,'result_seconds'));
      for(const poll of request.polls||[request.poll])assert.equal(poll.anonymous,false);
    }
    for(const prompt of prompts)assert.match(prompt,namedNotice);
    await page.click('#goUpcoming');
    await page.locator('#historyStatus').filter({hasText:/6 matching/}).waitFor();
    assert.equal(await page.locator('.end-game').count(),0);
    await page.getByRole('button',{name:'Cancel scheduled poll'}).first().click();
    await page.locator('#historyStatus').filter({hasText:/5 matching/}).waitFor();
    assert.equal(actions.at(-1).action,'cancel');
    assert.ok(!('opening' in actions.at(-1)));
    await page.selectOption('#historyFilter','sent');
    const show=page.getByRole('button',{name:/Fastest Finger/});
    await show.first().waitFor();
    assert.equal(await show.count(),2,'Anonymous jobs have no named results');
    assert.equal(await page.locator('.poll-result').count(),15);
    assert.equal(await page.locator('.poll-result button:not(.end-game),.poll-result img,.poll-result b').count(),0);
    assert.equal(await page.locator('.end-game').count(),2,'Only fully identified, sent and open manual games can be ended');
    const row=label=>page.locator('#historyRows > div').filter({has:page.getByText(label,{exact:true})});
    assert.equal(await row('Ordinary legacy').locator('.end-game').count(),0);
    assert.match(await row('Finished').innerText(),/Manual totals · 3 votes/);
    assert.match(await row('Finished').innerText(),/Anonymous voting · Totals only/);
    assert.doesNotMatch(await row('Finished').innerText(),/Fastest Finger|Alex|Tessa/);
    assert.match(await row('Quiz 0').innerText(),/Named voting/);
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
    const open=row('Manual game'),end=open.locator('.end-game');
    const endCalls=()=>actions.filter(a=>a.action==='finish_game');
    await open.evaluate(e=>e.scrollIntoView({block:'center'}));
    await shot('end');
    for(declineFinish of [1,2]){
      await end.click();
      assert.equal(endCalls().length,0);
      assert.ok(await end.isEnabled());
    }
    declineFinish=0;
    holdFinish=new Promise(resolve=>finishResponse=resolve);
    const before=historyReads;
    await end.click();
    assert.ok(await end.isDisabled());
    await end.evaluate(e=>e.click());
    assert.match(prompts.at(-2),/Manual game/);
    assert.match(prompts.at(-1),/post results.*[\s\S]*Game polls \(test group\)/);
    finishResponse();
    await open.getByText(/Closing requested/).waitFor();
    assert.equal(historyReads,before+1,'One history refresh after requesting the close');
    assert.deepEqual(endCalls(),[{action:'finish_game',purpose:'game',confirm:'close_and_post_results',id:'Manual game'}]);
    assert.ok(await end.isHidden());
    const lost=row('Lost response');
    await lost.locator('.end-game').click();
    await lost.getByText(/Couldn’t confirm/).waitFor();
    assert.ok(await lost.locator('.end-game').isDisabled());
    await page.click('#loadHistory');
    await lost.getByText(/Couldn’t confirm/).waitFor();
    assert.equal(await page.locator('.end-game').count(),0,'No automatic retry after an uncertain close');
    assert.equal(endCalls().length,2);
    await tab('create');
    await page.selectOption('#preset','showdown');
    assert.equal(await page.getAttribute('#showdownAdvice a','href'),'bot-game-week.html');
    assert.ok(await page.isVisible('#showdownAdvice'));
    const picker=scope=>page.locator('[data-opening="'+scope+'"]:visible');
    const openCovers=scope=>picker(scope).getByRole('button',{name:'Choose game artwork'}).click();
    const selectCover=(scope,key)=>picker(scope).locator('select').selectOption(key);
    for(const preset of ['showdown','divert','flirt','ridiculous']){
      await page.selectOption('#preset',preset);
      assert.equal(await picker('single').locator('button,select').count(),0);
      if(['divert','flirt'].includes(preset))assert.match(await picker('single').innerText(),/Cover · Flirt or Divert/);
    }
    for(const preset of ['custom','quiz','stars','truefalse','crime','innocent']){
      await page.selectOption('#preset',preset);
      assert.equal(await picker('single').getByRole('button',{name:'Choose game artwork'}).count(),1);
    }
    assert.equal(artworkReads.length,0,'No artwork requests without the host asking');
    await openCovers('single');
    await selectCover('single','film-quiz');
    assert.match(await picker('single').innerText(),/Cover · Film Quiz/);
    await page.selectOption('#preset','custom');
    assert.equal(await picker('single').locator('select').count(),0,'Another template must clear prior artwork');
    assert.ok(await page.isHidden('#showdownAdvice'));

    // Saved anonymous records are reusable as named copies only. Reading never updates the originals.
    await tab('library');
    await page.click('#loadPolls');
    await page.getByRole('button',{name:'Load question'}).click();
    assert.equal(await page.inputValue('#preset'),'quiz');
    assert.match(await page.innerText('#previewType'),/^Named quiz/);
    assert.match(await page.innerText('#savePoll'),/Save named copy/);
    assert.equal(await page.inputValue('#correct'),'0');
    assert.equal(saves.length,0);
    await page.click('#savePoll');
    await page.getByText('Poll saved.',{exact:true}).waitFor();
    assert.equal(saves[0].method,'POST');
    assert.equal(saves[0].data.anonymous,false);
    assert.equal(saves[0].data.correct_option,0);
    await choose('auto');
    await page.click('#send');
    await page.locator('#sendStatus').filter({hasText:'Sent to test group'}).waitFor();
    assert.equal(actions.at(-1).poll.kind,'quiz');
    assert.deepEqual(actions.at(-1).opening,{game:'quiz'});
    assert.equal(actions.at(-1).poll.anonymous,false);
    assert.equal(actions.at(-1).game_mode,'auto');
    assert.match(prompts.at(-1),namedNotice);
    await tab('collections');
    await page.click('#loadSeries');
    await page.getByRole('button',{name:/Old collection/}).click();
    assert.equal(await page.inputValue('#seriesGame'),'custom');
    assert.match(await page.innerText('#saveSeries'),/Save named copy/);
    assert.equal(saves.length,1);
    await choose('manual');
    await page.click('#postSeries');
    await page.locator('#postProgress').filter({hasText:'Complete.'}).waitFor();
    assert.equal(actions.at(-1).game_mode,'manual');
    assert.equal(actions.at(-1).poll.anonymous,false);
    assert.equal(actions.at(-1).poll.multiple_answers,true);
    assert.ok(!('is_anonymous' in actions.at(-1).poll));
    assert.match(prompts.at(-1),namedNotice);
    await tab('library');
    await page.getByRole('button',{name:'Add to game collection'}).click();
    await tab('collections');
    await page.click('#saveSeries');
    await page.getByText('Collection saved.',{exact:true}).waitFor();
    assert.equal(saves[1].method,'POST');
    assert.deepEqual(saves[1].data.polls.map(p=>p.anonymous),[false,false]);
    assert.equal(await page.evaluate(()=>libraryRows[0].anonymous),true);
    await fits('loaded collection');
    await tab('schedule');
    await page.fill('#seriesTime','2027-07-03T15:00');
    await page.click('#scheduleSeries');
    await feedback('2 polls queued');
    const scheduled=actions.at(-1);
    assert.equal(scheduled.action,'schedule_series');
    assert.deepEqual(scheduled.opening,{game:'custom'});
    assert.deepEqual(scheduled.polls.map(p=>[p.kind,p.anonymous]),[['regular',false],['quiz',false]]);
    assert.match(prompts.at(-1),namedNotice);
    await page.fill('#scheduleTime','2027-07-03T12:00');
    await page.click('#schedulePoll');
    await feedback('Poll queued');
    const single=actions.at(-1);
    assert.equal(single.poll.kind,'quiz');
    assert.equal(single.poll.anonymous,false);
    assert.deepEqual(single.opening,{game:'quiz'});

    // Nothing is auto-selected. A rejected preflight on a new request allows choosing a cover.
    const missing='No dedicated poster is available for this game. Choose game artwork.';
    const unavailable='Could not verify the game poster. Check the artwork.';
    const slot=scope=>'pineapple.schedule.'+scope+'.pending';
    const stored=key=>page.evaluate(k=>localStorage.getItem(k),key);
    refuse('game_artwork_missing',missing);
    await page.click('#schedulePoll');
    await feedback(missing);
    assert.equal(await stored(slot('single')),null);
    await openCovers('single');
    const choices=picker('single').locator('select');
    await choices.waitFor();
    assert.equal(await choices.inputValue(),'');
    assert.deepEqual(await choices.locator('option').allInnerTexts(),['Use the matching game cover','Film Quiz','Geography Quiz']);
    await selectCover('single','geography-quiz');
    await page.click('#schedulePoll');
    await feedback('Poll queued');
    assert.deepEqual(actions.at(-1).opening,{game:'quiz',artwork:'geography-quiz'});
    assert.match(prompts.at(-1),/Cover · Geography Quiz/);
    assert.doesNotMatch(prompts.at(-1),/geography-quiz/);
    refuse('game_artwork_unavailable',unavailable);
    await page.click('#scheduleSeries');
    await feedback(unavailable);
    assert.equal(await stored(slot('series')),null);
    assert.deepEqual(actions.at(-1).opening,{game:'custom'},'Single cover must not carry into a collection');
    await openCovers('series');
    await selectCover('series','film-quiz');
    await page.click('#scheduleSeries');
    await feedback('2 polls queued');
    assert.deepEqual(actions.at(-1).opening,{game:'custom',artwork:'film-quiz'});
    await fits('dedicated artwork');
    await tab('create');
    assert.equal(await choices.inputValue(),'geography-quiz');
    refuse('game_artwork_missing',missing);
    await page.click('#send');
    await page.locator('#sendStatus').filter({hasText:missing}).waitFor();
    const rejected=actions.at(-1);
    assert.deepEqual(rejected.opening,{game:'quiz',artwork:'geography-quiz'});
    await selectCover('single','film-quiz');
    await page.click('#send');
    await page.locator('#sendStatus').filter({hasText:'Sent to test group'}).waitFor();
    assert.notEqual(actions.at(-1).id,rejected.id);
    assert.deepEqual(actions.at(-1).opening,{game:'quiz',artwork:'film-quiz'});
    await page.fill('#question','Which country?');
    assert.equal(await choices.count(),0,'Editing a question clears the old selection');
    await fits('single cover');

    // A game change during the gap cannot give the second poll a different opening.
    await tab('collections');
    await page.getByRole('button',{name:/Rate the crime/}).click();
    assert.equal(await picker('series').locator('select').count(),0);
    assert.equal(await page.inputValue('#seriesGame'),'crime');
    await page.getByRole('button',{name:'Edit question'}).first().click();
    assert.equal(await page.inputValue('#preset'),'crime');
    await tab('collections');
    await page.click('#cancelSeriesEdit');
    refuse('game_artwork_missing',missing);
    await page.click('#postSeries');
    await page.locator('#postProgress').filter({hasText:missing}).waitFor();
    assert.equal(await stored('pineapple.poll.series.run.v1'),null);
    await openCovers('series');
    await selectCover('series','film-quiz');
    const beforeSeries=actions.length;
    await page.click('#postSeries');
    await page.locator('#liveDetail').filter({hasText:'Next poll in'}).waitFor();
    const first=actions.at(-1);
    assert.deepEqual(first.opening,{game:'crime',artwork:'film-quiz',count:2,index:0,first_id:first.id});
    assert.match(prompts.at(-1),/Crime Ratings.*first poll.*every 5 seconds/);
    await page.selectOption('#seriesGame','showdown');
    await page.clock.setFixedTime(new Date(Date.parse(now)+6000));
    await page.locator('#postProgress').filter({hasText:'Complete. 2 of 2 sent.'}).waitFor();
    assert.equal(actions.length,beforeSeries+2);
    assert.deepEqual(actions.at(-1).opening,{game:'crime',artwork:'film-quiz',count:2,index:1,first_id:first.id});
    assert.notEqual(actions.at(-1).id,first.id);
    await tab('schedule');

    // Never drop an earlier unresolved request, even if a later attempt fails preflight.
    const conflict='Previous delivery not confirmed.';
    refuse('other_conflict',conflict);
    await page.click('#schedulePoll');
    await feedback(conflict);
    const lock=await stored(slot('single'));
    assert.ok(lock);
    refuse('game_artwork_missing',missing);
    await page.click('#schedulePoll');
    await feedback(missing);
    assert.equal(actions.at(-1).id,JSON.parse(lock).id);
    assert.equal(await stored(slot('single')),lock);
    await tab('create');
    refuse('other_conflict',conflict);
    await page.click('#send');
    await page.locator('#sendStatus').filter({hasText:conflict}).waitFor();
    const request=actions.at(-1);
    refuse('game_artwork_missing',missing);
    await page.click('#send');
    await page.locator('#sendStatus').filter({hasText:missing}).waitFor();
    assert.equal(actions.at(-1).id,request.id);
    await openCovers('single');
    await selectCover('single','geography-quiz');
    const attempts=actions.length;
    await page.click('#send');
    assert.match(await page.innerText('#sendStatus'),/Previous delivery unresolved/);
    assert.equal(actions.length,attempts);
    assert.ok(artworkReads.every(read=>JSON.stringify(read)==='{"action":"game_artwork"}'));
    const reads=artworkReads.length;
    await tab('schedule');

    // An earlier unresolved anonymous delivery must never be rewritten or sent under the old request ID.
    const pending=({id,...body})=>{
      const original=structuredClone(body);
      (original.polls||[original.poll])[0].anonymous=true;
      return JSON.stringify({id,fingerprint:JSON.stringify(original)});
    };
    const unresolved={
      'pineapple.schedule.series.pending':pending(scheduled),
      'pineapple.schedule.single.pending':pending(single),
      'pineapple.poll.series.run.v1':JSON.stringify({polls:legacySeries.polls,next:0,ids:['old-run']})
    };
    const sent=actions.length;
    await page.evaluate(values=>{for(const [k,v] of Object.entries(values))localStorage.setItem(k,v)},unresolved);
    await page.click('#schedulePoll');
    await feedback('Previous scheduling request unresolved');
    await page.click('#scheduleSeries');
    await page.locator('#scheduleSeries:not([disabled])').waitFor();
    assert.match(await page.textContent('#collectionStatus'),/Previous scheduling request unresolved/);
    await tab('collections');
    await page.click('#postSeries');
    assert.match(await page.innerText('#postProgress'),/Previous collection interrupted/);
    for(const [key,value] of Object.entries(unresolved))assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),value);
    assert.equal(actions.length,sent);
    await page.goto(origin+'/telegram-poll-builder.html?view=results');
    await page.locator('[data-poll-panel="history"] .poll-result').first().waitFor();
    assert.equal(await page.getAttribute('[data-poll-tab="history"]','aria-pressed'),'true');
    await page.goto(origin+'/telegram-poll-builder.html?view=results&history=failed7');
    await page.locator('#historyRows').filter({hasText:'Failed delivery example'}).waitFor();
    assert.equal(await page.locator('#historyFilter').inputValue(),'failed7');
    assert.equal(await page.locator('#historyRows > div').count(),1);
    await fits('failed delivery history');
    await page.selectOption('#historyFilter','all');
    await page.locator('[data-poll-panel="history"] .poll-result').first().waitFor();
    await page.goto(origin+'/telegram-poll-builder.html?attendance=1&view=results&history=failed7');
    const previousReads=historyReads;
    assert.equal(await page.locator('.poll-tabs:visible,.game-mode:visible,.result-choice:visible,.game-only:visible').count(),0);
    assert.equal(await page.locator('#send:visible,#schedulePoll:visible,#postSeries:visible,#preset:visible').count(),0);
    assert.equal(await page.locator('[data-opening]:visible').count(),0);
    assert.match(await page.innerText('header'),/Attendance polls stay open/);
    assert.equal(await page.locator('#anonymous').count(),0);
    assert.match(await page.innerText('header'),/turn off Anonymous Voting/);
    await page.locator('#attendanceEvents input').first().check();
    await page.click('#attendanceBuild');
    assert.match(await page.inputValue('#question'),/Sample event/);
    assert.match(await page.innerText('#previewType'),/^Named poll/);
    assert.match(await votingNotes.innerText(),namedNotice);
    assert.equal(await page.evaluate(()=>currentPoll().anonymous),false);
    await page.fill('#question','Attendance draft');
    assert.equal(await page.innerText('#previewQuestion'),'Attendance draft');
    await page.evaluate(async()=>{
      for(const id of ['send','postSeries','schedulePoll','scheduleSeries','loadHistory'])await document.getElementById(id).onclick();
      showPollTab('schedule');
      await pollAction({action:'finish_game'}).catch(()=>{});
    });
    assert.ok(await page.isHidden('[data-poll-panel=schedule]'));
    assert.equal(historyReads,previousReads);
    await page.evaluate(()=>window.scrollTo(0,0));
    await shot('attendance');
    await fits('attendance');
    await page.click('.poll-paths a:last-child');
    await page.locator('#attendanceTiming').waitFor();
    assert.equal(await page.locator('#send,#schedulePoll,#postSeries,#preset,.poll-tabs,.game-mode,.end-game').count(),0);
    await fits('weekly attendance');
    await shot('weekly');
    await page.locator('details').filter({has:page.locator('#attendanceBuild')}).last().locator('summary').first().click();
    await page.locator('#attendanceEvents input').first().check();
    await page.click('#attendanceBuild');
    assert.ok(await page.isVisible('#manualDraft #question'));
    assert.match(await page.inputValue('#question'),/Sample event/);
    assert.match(await page.innerText('#previewType'),/Stays open/);
    await page.click('#validate');
    assert.match(await page.innerText('#status'),/Ready to copy/);
    await page.fill('#question','Weekly attendance draft');
    assert.equal(await page.innerText('#previewQuestion'),'Weekly attendance draft');
    await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:text=>{window.testDraft=text}}}));
    await page.click('#copyDraft');
    assert.match(await page.evaluate(()=>window.testDraft),/^Weekly attendance draft\n/);
    await fits('weekly draft');
    assert.equal(historyReads,previousReads);
    assert.equal(actions.length,sent,'Attendance stays manual');
    assert.equal(artworkReads.length,reads,'Attendance never requests game posters');
    assert.deepEqual(errors,[]);
    console.log(width+'px poll tests passed. Dedicated game artwork, safe rejections, single and collection openings, named voting, saved copies, unresolved requests, Manual and Auto results, UK scheduling, cancellation and attendance.');
  }finally{await ctx.close()}
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{for(const width of [390,1280,320])await run(browser,width)}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
