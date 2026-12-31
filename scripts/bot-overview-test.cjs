// Run against the real Bot Hub layout with local fixtures and no network access.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const root=path.resolve(__dirname,'..');
const origin='https://thepineapplelounge.co.uk';
const headers={'access-control-allow-origin':origin,'access-control-allow-headers':'authorization,apikey,content-type',
 'access-control-allow-methods':'POST,GET,OPTIONS'};
const t=Date.parse;
const main={
  revision:1,preferences:{},themeTime:'07:00',pollsEnabled:true,
  jobs:{daily:true,themes:true,teasers:true,quickie:true,polls:true},community:{enabled:false,faqEnabled:false},
  paper:{enabled:true,time:'08:00',next:'2026-12-27T08:00:00Z',today:'2026-12-26',tomorrow:'2026-12-27',
    now:t('2026-12-26T11:00Z'),tomorrowMs:t('2026-12-27T00:00Z'),hidden:[],issues:[],sources:[{},{}]},
  quickie:{mode:'auto',phase:'scheduled',due:'2026-12-28T16:03:00Z',window:{revision:1,start:'10:05',end:'20:00',frequency:'surprise'}},
  overview:{alerts:[],modes:{themes:'review'},reviewClock:true,drafts:[{area:'themes',week:'2026-12-28',total:4}],
    photo:{day:'2026-12-27',time:'07:00',title:'Slow Mo Sunday'},nextPoll:null}
};
const games={jobs:{games:true},overview:{alerts:[],gameTime:'20:30',timer:'armed',noticeClock:true,reviewClock:true,
  modes:{games:'review',teasers:'review'},drafts:[],
  teaser:{phase:'draft',opensAt:t('2026-12-27T07:00Z'),hintAt:t('2026-12-27T08:30Z'),closesAt:t('2026-12-27T10:00Z')},
  game:{phase:'draft',title:'Mystery Monday',notice:'pending',opensAt:t('2026-12-28T13:30Z')}}};
async function run(browser,width){
 const ctx=await browser.newContext({viewport:{width,height:920},isMobile:width<600,hasTouch:width<600,
   serviceWorkers:'block',timezoneId:'America/New_York'});
 const errors=[];
 let offline=false,settingsOffline=false;
 const themeSettings={destination:'test',main_enabled:false,enabled:true,posting_time:'07:00:00',timezone:'Europe/London'};
 const site=structuredClone(main),game=structuredClone(games);
 const key='pineapple.community.auth.v1';
 await ctx.addInitScript(k=>localStorage.setItem(k,JSON.stringify({refreshToken:'fixture'})),key);
 await ctx.route('**/*',route=>{
   const req=route.request(),url=new URL(req.url()),p=url.pathname;
   if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
   if(url.origin===origin && req.method()==='GET' && /^\/[a-z0-9-]+\.(html|css|m?js)$/i.test(p) && fs.existsSync(root+p)){
      const type=p.endsWith('.html')?'text/html':p.endsWith('.css')?'text/css':'text/javascript';
      return route.fulfill({path:root+p,contentType:type+'; charset=utf-8'});
   }
   if(req.method()==='GET'&&p==='/rest/v1/daily_theme_post_settings'){
     if(req.headers().authorization!=='Bearer fixture'||!req.headers().apikey||
        url.searchParams.get('id')!=='eq.true'||url.searchParams.get('select')!=='destination,main_enabled,enabled,posting_time,timezone'){
       errors.push('Unexpected theme routing read');
     }
     return route.fulfill({json:settingsOffline?{}:[themeSettings],status:settingsOffline?503:200,headers});
   }
   if(req.method()!=='POST')return route.abort();
   const reply=(json,status=200)=>route.fulfill({json,status,headers});
   if(p==='/auth/v1/token')return reply({access_token:'fixture',refresh_token:'fixture'});
   if(p==='/storage/v1/object/sign/game-media')return reply([]);
   const {action,op}=req.postDataJSON();
   if(p==='/functions/v1/pineapple-lock-in-owner'&&op==='dashboard')return reply({ok:true,rounds:[]});
   if(p==='/rest/v1/rpc/pine_hub_v1'&&action==='read')return reply(site);
   if(p==='/functions/v1/pineapple-hub-clock-owner'&&action==='read')return offline?reply({},503):reply(game);
   errors.push('Unexpected request '+p);
   return route.abort();
 });
 try{
   const page=await ctx.newPage();
   page.setDefaultTimeout(6000);
   page.on('pageerror',e=>errors.push(e.message));
   await page.clock.setFixedTime(new Date(main.paper.now));
   await page.goto(origin+'/bot-management.html');
   const panel=page.locator('#desk > #overview:first-child');
   await panel.locator('.bo-title').waitFor();
   const tools=page.locator('#desk .bot-owner-tools a');
   assert.deepEqual(await tools.evaluateAll(items=>items.map(item=>item.getAttribute('href'))),
     ['bot-release.html#health','bot-release.html#release','bot-release.html#backup']);
   assert.ok(await tools.evaluateAll(items=>items.every(item=>{
     const r=item.getBoundingClientRect();
     return r.height>=44 && r.left>=-1 && r.right<=innerWidth+1;
   })),'All owner shortcuts must fit and have a comfortable touch target');
   assert.equal(await panel.locator('.bo-alerts,.bo-unchecked').count(),0,'Healthy checks stay out of the way');
   assert.equal(await panel.locator('.bo-item').count(),7);

   assert.equal(await panel.locator('.bo-item .bo-state').filter({hasText:/^On$/}).count(),7);
   assert.equal(await panel.locator('.bo-item .bo-release-state').count(),7);
   assert.equal(await panel.locator('.bo-item .bo-release-state').filter({hasText:/^Off$/}).count(),1);
   assert.equal(await panel.locator('.bo-item .bo-release-state').filter({hasText:/^Test only$/}).count(),5);
   assert.equal(await panel.locator('.bo-item .bo-release-state').filter({hasText:/^—$/}).count(),1);
   assert.equal(await panel.locator('.bo-other-row .bo-release-state').filter({hasText:/^Test only$/}).count(),4);
   assert.equal(await panel.locator('.bo-item[data-feature="games"] .bo-state').textContent(),'On');
   assert.equal(await panel.locator('.bo-item[data-feature="games"] .bo-release-state').textContent(),'Test only');
   assert.equal(await panel.locator('.bo-rollout-live').textContent(),'Live group · Photo themes off');
   assert.equal(await panel.locator('.bo-review').getAttribute('href'),'bot-sunday.html?week=2026-12-28');
   const body=await panel.innerText();
   for(const value of ['UK time','4 photo themes need approval','Hint 08:30','Reveal 10:00','08:00','10:00',
    '13:30','Mystery Monday','10:05–20:00','16:03','Sun 06:00','None queued'])assert.ok(body.includes(value),value);
   assert.ok(!body.includes('20:30'),'Actual start takes priority over the default');
   assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1 && el.getBoundingClientRect().right<=innerWidth+1));
   if(process.env.OVERVIEW_SCREENSHOTS)await panel.screenshot({path:path.join(process.env.OVERVIEW_SCREENSHOTS,'bot-'+width+'.png')});
   const theme=panel.locator('[data-feature="photo"]');
   const themeStates=async(test,live)=>{
     await theme.locator('.bo-state').filter({hasText:new RegExp('^'+test+'$')}).waitFor();
     await theme.locator('.bo-release-state').filter({hasText:new RegExp('^'+live+'$')}).waitFor();
   };
   await themeStates('On','Off');
   themeSettings.destination='main';
   themeSettings.main_enabled=true;
   themeSettings.posting_time='08:15:00';
   await page.click('#refresh');
   await themeStates('Off','On');
   assert.equal(await panel.locator('.bo-rollout-live').textContent(),'Live group · Photo themes on');
   assert.equal(await theme.locator('.bo-time').textContent(),'08:15');
   assert.ok(!(await theme.innerText()).includes('Slow Mo Sunday'),'A test booking should not appear in Live');
   assert.ok(await page.locator('#weekCheck').isHidden());
   assert.equal(await theme.locator('a').getAttribute('href'),'daily-theme-picker.html?posting=rules#postControls');
   assert.equal(await page.locator('#clocks .item').filter({hasText:'Photo themes'}).locator('button').count(),0);
   assert.match(await page.locator('#automation p').first().textContent(),/includes live photo themes/);
   site.jobs.themes=false;
   await page.click('#refresh');
   await themeStates('Off','Off');
   assert.match(await theme.innerText(),/Posting paused/);
   site.jobs.themes=true;
   themeSettings.main_enabled=false;
   await page.click('#refresh');
   await themeStates('Check','Check');
   assert.equal(await panel.locator('.bo-rollout-live').textContent(),'Live group · Check photo themes');
   themeSettings.destination='test';
   themeSettings.enabled=false;
   await page.click('#refresh');
   await themeStates('Off','Off');
   settingsOffline=true;
   await page.click('#refresh');
   await themeStates('Check','Check');
   assert.equal(await panel.locator('.bo-item[data-feature="games"] .bo-state').textContent(),'On');
   settingsOffline=false;
   themeSettings.enabled=true;
   themeSettings.posting_time='07:00:00';
   await page.click('#refresh');
   await themeStates('On','Off');
   const changes=await page.evaluate(async({m,g})=>{
     const {overviewData}=await import('./bot-overview.js?v=7');
     const state=name=>overviewData(m,g).rows.find(x=>x.label===name);
     m.jobs.themes=false;
     m.paper.issues=[{phase:'draft',issue:'2026-12-27'}];
     g.overview.game.phase='paused';
     const current=state('Game starts');
     if(current.state!=='Paused'||current.live!=='Test only')throw Error('Test status changed live rollout');
     g.overview.game.notice='sent';
     g.overview.teaser.opensAt=Date.parse('2027-06-18T06:00Z');
     const result=[state('Photo theme').state,state('Daily Pineapple').state,state('Game starts').state,
       state('Game announcement').state,state('Morning Glory').at];
     g.overview.game=null;
     g.overview.modes.games='manual';
     return [...result,state('Game starts').state,state('Game announcement').state,state('Sunday Review').state];
   },{m:{...main,themeSettings},g:games});
   assert.deepEqual(changes,['Off','Draft','Paused','Sent','07:00','No booking','No booking','Mixed']);
   const polls=panel.locator('.bo-others a.bo-other').filter({hasText:'Game polls'});
   const attendance=panel.locator('.bo-others a.bo-other').filter({hasText:'Attendance polls'});
   assert.equal(await attendance.getAttribute('href'),'attendance-weekly-test.html');
   assert.equal(await attendance.textContent(),'Attendance polls Stay open');
   assert.equal(await polls.getAttribute('href'),'telegram-poll-builder.html');
   assert.equal(await polls.textContent(),'Game polls None queued');
   site.overview.manualPolls=2;
   await page.click('#refresh');
   await polls.filter({hasText:'2 open · End manually'}).waitFor();
   assert.equal(await polls.getAttribute('href'),'telegram-poll-builder.html?view=results');
   assert.equal(await polls.textContent(),'Game polls 2 open · End manually');
   site.overview.manualPolls=0;
   site.overview.pollResult={phase:'waiting',due:'2026-12-26T11:25:00+00:00',at:null};
   await page.click('#refresh');
   await polls.filter({hasText:'Results due today at 11:25'}).waitFor();
   assert.equal(await polls.textContent(),'Game polls Results due today at 11:25');
   assert.equal(await polls.getAttribute('href'),'telegram-poll-builder.html?view=results');
   const resultStates=await page.evaluate(async({m,g})=>{
     const {overviewData}=await import('./bot-overview.js?v=7');
     const result=m.overview.pollResult;
     const read=()=>overviewData(m,g).others.find(([label])=>label==='Game polls')[1];
     const states=['closing','ready','posting','posted','invalid'].map(phase=>{
       result.phase=phase;
       return read();
     });
     result.phase='posted';
     for(const at of ['2026-12-26T10:40Z','2026-12-25T11:00Z','2026-12-26T13:00Z','bad date']){
       result.at=at;
       states.push(read());
     }
     result.phase='waiting';
     result.due='2027-06-18T23:30Z';
     states.push(read());
     return states;
   },{m:site,g:game});
   assert.deepEqual(resultStates.map(s=>s.replace('Sat, 19 Jun','Sat 19 Jun')),['Closing poll','Results ready to post','Posting results','None queued','None queued',
     'Results posted today at 10:40','None queued','None queued','None queued','Results due Sat 19 Jun at 00:30']);
   site.overview.nextPoll='2026-12-26T15:00Z';
   site.overview.pollResult={phase:'posted',due:'2026-12-25T23:50Z',at:'2026-12-25T23:51Z'};
   const alert=(area,due,label,reason)=>({area,due:t(due),label,reason});
   site.overview.alerts=[
     alert('themes','2026-12-26T07:00Z','Photo theme','Missing artwork'),
     alert('daily','2026-12-26T08:00Z','Daily Pineapple','Delivery on hold')
   ];
   game.overview.alerts=[
     alert('announcements','2026-12-26T10:00Z','Game announcement','Check the test topic'),
     alert('games','2027-06-18T23:30Z','Game <img src=test>','Check <b>this</b> & the next booking')
   ];
   await page.click('#refresh');
   const alerts=panel.locator('.bo-alerts');
   await alerts.getByRole('heading',{name:'Needs attention'}).waitFor();
   assert.equal((await polls.textContent()).replace('Fri, 25 Dec','Fri 25 Dec'),'Game polls Today 15:00 · Results posted Fri 25 Dec at 23:51');
   assert.ok(await polls.evaluate(a=>a.scrollWidth<=a.clientWidth+1&&a.getBoundingClientRect().right<=innerWidth+1),
     'Poll result and queued time fit together');
   assert.ok(await alerts.evaluate(el=>el.nextElementSibling.classList.contains('bo-review')));
   assert.equal(await alerts.locator('button,img,b').count(),0);
   assert.equal(await alerts.locator('.bo-alert:visible').count(),2);
   const newest=alerts.locator('.bo-alert').first();
   assert.equal(await newest.locator('strong').textContent(),'Game <img src=test>');
   assert.equal(await newest.locator('.bo-alert-reason').textContent(),'Check <b>this</b> & the next booking');
   assert.match(await newest.locator('time').innerText(),/19 Jun · 00:30 UK/,'Use UK summer time across midnight');
   const fits=()=>panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().right<=innerWidth+1&&
     [...el.querySelectorAll('.bo-alert>*')].every(x=>!x.offsetWidth||x.getBoundingClientRect().right<=innerWidth+1));
   assert.ok(await fits(),'Collapsed alert list fits');
   if(process.env.OVERVIEW_SCREENSHOTS)await panel.screenshot({path:path.join(process.env.OVERVIEW_SCREENSHOTS,'alerts-'+width+'.png')});
   await alerts.getByText('2 more alerts').click();
   assert.equal(await alerts.locator('.bo-alert:visible').count(),4);
   assert.ok(await fits(),'Expanded alert list fits');
   assert.deepEqual(await alerts.locator('.bo-alert').evaluateAll(links=>links.map(x=>x.getAttribute('href'))),
     ['bot-game-week.html#queue','bot-sunday.html','#edition','daily-theme-picker.html?posting=rules#postHistory']);
   const checks=await page.evaluate(async({m,g})=>{
     const {renderOverview}=await import('./bot-overview.js?v=7');
     const root=document.createElement('div');
     const read=()=>{
       renderOverview(root,m,g,{refresh(){}});
       return [!!root.querySelector('.bo-unchecked'),[...root.querySelectorAll('.bo-alert')].map(x=>x.getAttribute('href'))];
     };
     delete m.overview.alerts;
     g.overview.alerts=null;
     const legacy=read();
     const sample={label:'Review',reason:'Missed',due:Date.now()};
     m.overview.alerts=['quickie','daily','polls','teasers','sunday','attendance'].map(area=>({...sample,area}));
     const partial=read();
     if(!root.textContent.includes('Needs review · Stay open'))throw Error('Attendance alert missing from overview');
     g.overview.alerts=[{...sample,area:'https://example.invalid'},{...sample,area:'toString'},null];
     const invalid=read();
     m.overview.alerts=[];g.overview.alerts=[];
     return [legacy,partial,invalid,read()];
   },{m:site,g:game});
   const adminLinks=['bot-management.html#quickie','bot-management.html#edition','telegram-poll-builder.html?view=results','bot-teaser-week.html','bot-sunday.html','attendance-weekly-test.html#attendanceMonitor'];
   assert.deepEqual(checks,[[true,[]],[true,adminLinks],[true,adminLinks],[false,[]]]);
   game.overview.alerts=null;
   await page.click('#refresh');
   await panel.getByText(/Delivery checks unavailable/).waitFor();
   assert.equal(await alerts.locator('.bo-alert').count(),2,'Keep healthy source alerts visible');
   offline=true;
   await page.click('#refresh');
   await panel.locator('.bo-fallback').waitFor();
   assert.ok(!(await panel.innerText()).includes('Mystery Monday'));
   await page.evaluate(k=>window.dispatchEvent(new StorageEvent('storage',{key:k,newValue:null})),key);
   assert.equal(await panel.textContent(),'');
   assert.deepEqual(errors,[]);
   console.log('Bot overview checks passed at '+width+'px');
 }finally{await ctx.close();}
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{for(const width of [390,1280,320])await run(browser,width);}finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
