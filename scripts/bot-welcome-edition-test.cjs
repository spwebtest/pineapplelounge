/* Exercise the shipped browser modules in a clean context. The application's
   origin check requires its own hostname. All routes are fulfilled or aborted
   here, including navigation, session refresh, media and delivery requests. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
const origin = 'https://thepineapplelounge.co.uk';
const types = {html:'text/html',js:'text/javascript',mjs:'text/javascript',css:'text/css'};
const headers = {'access-control-allow-origin':origin,'access-control-allow-methods':'GET,POST,OPTIONS',
  'access-control-allow-headers':'authorization,apikey,content-type,prefer,range','access-control-expose-headers':'content-range'};

async function scenario(browser, width, owner) {
  const ctx = await browser.newContext({serviceWorkers:'block',viewport:{width,height:900},
    hasTouch:width<600,isMobile:width<600,timezoneId:'America/New_York'});
  const { defaults } = await import('../welcome-kit.mjs');
  const welcome = {revision:4,config:defaults(),stats:{}};
  const paper = {revision:2,now:Date.parse('2031-01-11T12:00:00Z'),tomorrowMs:Date.parse('2031-01-12T12:00:00Z'),
    today:'2031-01-11',tomorrow:'2031-01-12',time:'08:00',enabled:false,hidden:[],issues:[],
    sources:[{theme:'Today’s test theme'},{theme:'Tomorrow’s test theme'}]};
  const errors=[], writes=[], prompts=[], themeChecks=[];
  let mainDestination=false;
  const quickie={mode:'off',window:{start:'10:05',end:'20:00',frequency:'surprise',revision:1}};
  let timingOffline=false;
  const desk = () => ({jobs:{daily:paper.enabled,quickie:quickie.mode!=='off',themes:false,polls:false,teasers:false},
    quickie,preferences:{},revision:1,community:welcome.config,paper});
  await ctx.addInitScript(()=>localStorage.setItem('pineapple.community.auth.v1',JSON.stringify({refreshToken:'fixture'})));
  await ctx.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url()),p=u.pathname;
    if(u.origin===origin && req.method()==='GET' && /^\/[a-z0-9-]+\.(html|css|m?js)$/i.test(p)){
      const file=path.join(root,p.slice(1));
      if(fs.existsSync(file))return route.fulfill({path:file,contentType:types[p.split('.').pop()]+'; charset=utf-8'});
    }
    const reply=(json,status=200)=>route.fulfill({json,status,headers});
    if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
    if(req.method()==='GET' && p.startsWith('/rest/v1/')){
      if(!owner)errors.push('Unexpected guest read');
      if(p==='/rest/v1/daily_theme_post_settings')return reply([{
        destination:mainDestination?'main':'test',main_enabled:mainDestination,enabled:true,posting_time:'07:00:00',timezone:'Europe/London'
      }]);
      return reply([]);
    }
    if(req.method()!=='POST')return route.abort();
    if(p==='/auth/v1/token')return reply({access_token:'fixture',refresh_token:'fixture'});
    const payload=req.postDataJSON();
    const action=payload.action||payload.op;
    if(p==='/functions/v1/pineapple-daily-theme-post' && owner && action==='preview'){
      themeChecks.push(payload);
      if(payload.date==='2031-01-11')return reply({date:payload.date,source:'rule',has_artwork:true,title:'Test theme',caption:'Private caption'});
      return reply({status:'cancelled',reason:'No approved calendar theme'});
    }
    if(action && action!=='read' && action!=='dashboard')writes.push({p,payload});
    if(!owner)return reply({},403);
    if(p==='/rest/v1/rpc/pine_welcome_owner_v1'){
      if(action==='save'){
        welcome.config=payload.config;
        welcome.revision++;
      }else if(action!=='read')return reply({},400);
      return reply(welcome);
    }
    if(p==='/functions/v1/pineapple-welcome-test')return reply({},503);
    if(p==='/functions/v1/pineapple-lock-in-owner' && action==='dashboard')return reply({ok:true,rounds:[]});
    if(p==='/functions/v1/pineapple-hub-clock-owner' && action==='read')return reply({jobs:{games:false}});
    if(p==='/storage/v1/object/sign/game-media')return reply([]);
    if(p==='/rest/v1/rpc/pine_hub_v1'){
      if(action==='read')return reply(desk());
      if(payload.feature==='quickie'){
        if(action==='quick_window'){
          if(timingOffline)return reply({},503);
          if(payload.revision!==quickie.window.revision)return reply({...desk(),windowConflict:true});
          quickie.window={...payload.settings,revision:payload.revision+1};
          const windowRescheduled=quickie.mode==='auto' && quickie.phase==='scheduled';
          if(windowRescheduled)quickie.due='2031-01-12T14:00:00Z';
          return reply({...desk(),windowRescheduled});
        }
        if(!['quick_auto','quick_once','pause'].includes(action))return reply({},400);
        quickie.mode={quick_auto:'auto',quick_once:'once',pause:'off'}[action];
        quickie.phase=action==='pause'?null:'scheduled';
        quickie.due=action==='pause'?null:action==='quick_once'?'2031-01-11T04:14:00Z':'2031-01-12T12:30:00Z';
        return reply(desk());
      }
      if(!['paper_save','paper_approve','paper_cancel'].includes(action))return reply({},400);
      const approved=action==='paper_approve';
      paper.issues=[{...payload.settings,phase:approved?'approved':'draft',
        updated:'2031-01-11T12:00:00Z',due:approved?'2031-01-12T09:30:00Z':null}];
      paper.enabled=approved;
      paper.revision++;
      return reply(desk());
    }
    errors.push('Unexpected request '+p);
    return route.abort();
  });
  const page=await ctx.newPage();
  page.setDefaultTimeout(8000);
  await page.clock.setFixedTime(new Date('2031-01-11T04:12:00Z'));
  page.on('pageerror',e=>errors.push(e.message));
  let accept=true;
  page.on('dialog',d=>{prompts.push(d.message());return accept?d.accept():d.dismiss();});
  const text=(selector,value)=>page.locator(selector).filter({hasText:value}).waitFor({state:'visible'});
  const checkWidth=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Page overflow at '+width);
  try{
    await page.goto(origin+'/bot-welcome.html#faq');
    if(!owner){
      await page.locator('#gate').waitFor();
      assert.ok(await page.isHidden('#desk'));
      await page.goto(origin+'/bot-management.html#edition');
      await text('#status','Sign in');
      assert.ok(await page.isHidden('#edition'));
      assert.ok(await page.isHidden('#quickWindow'));
      assert.deepEqual(writes,[]);
      assert.deepEqual(errors,[]);
      return;
    }
    await page.locator('#faqAnswer').waitFor();
    assert.ok(await page.locator('#faq summary').evaluate(el=>el.getBoundingClientRect().top<innerHeight));
    assert.equal(await page.locator('#keys button').count(),8);
    await page.fill('#faqAnswer','Only a local preview.');
    await page.locator('#keys button').first().click();
    await text('#response','Only a local preview.');
    await page.check('#ack');
    await page.fill('#sample','Sam');
    await page.fill('#greeting','Hello without a name');
    await page.click('#save');
    await text('#message','exactly once');
    await page.fill('#greeting','Hello, {name}!');
    await text('#bubble','Hello, Sam!');
    await page.locator('#keys button').filter({hasText:'read the rules'}).click();
    await text('#response','records nothing');
    assert.ok(await page.isDisabled('#test'));
    assert.deepEqual(writes,[]);
    await page.click('#save');
    await text('#message','Saved for the test group');
    assert.equal(writes[0].payload.revision,4);
    assert.equal(welcome.config.enabled,false);
    await page.reload();
    await page.locator('#faqAnswer').waitFor();
    assert.equal(await page.inputValue('#faqAnswer'),'Only a local preview.');
    await page.click('#showTest');
    await text('#bubble','Hello, New PinePal!');
    await checkWidth();
    accept=false;
    await page.click('#test');
    assert.equal(writes.length,1);
    assert.match(prompts.at(-1),/Main Chat.*test group/);
    accept=true;
    await page.click('#test');
    await text('#message','Delivery unconfirmed');
    assert.ok(await page.isDisabled('#test'));
    assert.deepEqual(writes[1],{p:'/functions/v1/pineapple-welcome-test',payload:{action:'test',revision:5,index:0}});
    assert.equal(writes.length,2);

    await page.goto(origin+'/bot-management.html#edition');
    await text('#status','Owner');
    await text('#preview','Today’s test theme');
    await page.selectOption('#paperDate','1');
    await text('#preview','Tomorrow’s test theme');
    const news=page.locator('#sections textarea').first();
    await news.fill('Test announcement');
    await page.check('#approve');
    await news.fill('Final announcement');
    assert.ok(await page.isDisabled('#schedulePaper'));
    assert.ok(!await page.isChecked('#approve'));
    await page.click('#paperSave');
    await text('#notice','Draft saved privately');
    assert.equal(writes[2].payload.settings.issue,paper.tomorrow);
    assert.equal(paper.enabled,false);
    await page.click('#reloadPaper');
    await text('#paperPhase','Private draft');
    assert.equal(await news.inputValue(),'Final announcement');
    const preview=await page.textContent('#preview');
    await page.fill('#sendClock','09:30');
    await page.check('#approve');
    await page.click('#schedulePaper');
    await text('#notice','saved text is locked');
    assert.match(prompts.at(-1),/Main Chat.*test group.*09:30 UK/);
    assert.equal(writes[3].payload.settings.body,preview);
    assert.equal(writes[3].payload.settings.time,'09:30');
    assert.ok(await page.isHidden('#oneDelivery'));
    assert.ok(await page.isHidden('#sections'));
    await checkWidth();
    await page.click('#cancelPaper');
    await text('#notice','draft is private');
    assert.equal(await news.inputValue(),'Final announcement');
    assert.deepEqual(writes.slice(2).map(({payload:x})=>[x.feature,x.action,x.revision]),
      [['daily','paper_save',2],['daily','paper_approve',3],['daily','paper_cancel',4]]);
    await page.click('#weekCheck');
    await text('#weekStatus','Posting paused');
    assert.equal(await page.locator('#weekRows li').count(),7);
    assert.equal(await page.locator('#weekRows [data-kind="gap"]').count(),6);
    assert.equal(await page.locator('#weekRows a.weekState').count(),6);
    assert.equal(await page.locator('#weekRows a.weekState').first().getAttribute('href'),'daily-theme-picker.html?plan=week&date=2031-01-12');
    assert.equal(await page.locator('#weekRows [data-kind="paused"]').count(),1);
    assert.equal(themeChecks.length,7);
    assert.deepEqual(themeChecks[0],{action:'preview',date:'2031-01-11'});
    assert.doesNotMatch(await page.locator('#weekRows').innerText(),/Private caption/);
    await checkWidth();
    mainDestination=true;
    await page.click('#weekCheck');
    await text('#weekStatus','Test destination not confirmed');
    assert.equal(await page.locator('#weekRows li').count(),0);
    assert.equal(themeChecks.length,7);
    assert.equal(writes.length,5);

    await text('#clocks','Morning Glory');
    await text('#quickie h2','Scotty’s Quickie');
    assert.equal(await page.inputValue('#quickStart'),'10:05');
    assert.equal(await page.inputValue('#quickFrequency'),'surprise');
    assert.ok(await page.isDisabled('#saveQuickWindow'));
    await page.fill('#quickStart','09:45');
    await text('#quickWindowNote','10:05');
    assert.ok(await page.isDisabled('#saveQuickWindow'));
    await page.fill('#quickStart','20:00');
    await text('#quickWindowNote','after earliest');
    assert.ok(await page.isDisabled('#saveQuickWindow'));
    await page.fill('#quickStart','11:30');
    await page.fill('#quickEnd','19:45');
    await page.selectOption('#quickFrequency','daily');
    assert.ok(await page.isDisabled('#auto'));
    await page.click('#checkQuick');
    await text('#autoNote','Status refreshed');
    assert.equal(await page.inputValue('#quickStart'),'11:30');
    await page.click('#saveQuickWindow');
    await text('#quickWindowNote','Surprises are still off');
    await text('#autoState','Off');
    assert.deepEqual(writes[5].payload,{action:'quick_window',feature:'quickie',revision:1,
      settings:{frequency:'daily',start:'11:30',end:'19:45'}});
    await checkWidth();
    accept=false;
    await page.click('#auto');
    assert.match(prompts.at(-1),/11:30 and 19:45 UK time.*Daily from tomorrow/);
    assert.equal(writes.length,6);
    accept=true;
    await page.click('#auto');
    await text('#autoState','Surprises on');
    await page.fill('#quickStart','13:00');
    await page.click('#saveQuickWindow');
    await text('#quickWindowNote','Next surprise rescheduled');
    await text('#autoState','14:00');
    assert.equal(writes[7].payload.revision,2);
    await page.click('#stopQuick');
    await text('#autoState','Off');
    await page.click('#once');
    await text('#autoState','One test');
    assert.match(prompts.at(-1),/Morning Glory/);
    await page.selectOption('#quickFrequency','surprise');
    await page.click('#saveQuickWindow');
    await text('#quickWindowNote','Timing saved');
    await text('#autoState','One test');
    assert.equal(quickie.due,'2031-01-11T04:14:00Z');
    await page.fill('#quickEnd','18:30');
    quickie.window.end='18:00';
    quickie.window.revision++;
    await page.click('#saveQuickWindow');
    await text('#quickWindowNote','changed elsewhere');
    assert.ok(await page.isDisabled('#saveQuickWindow'));
    await page.click('#resetQuickWindow');
    assert.equal(await page.inputValue('#quickEnd'),'18:00');
    timingOffline=true;
    await page.fill('#quickEnd','18:30');
    await page.click('#saveQuickWindow');
    await text('#autoNote','Couldn’t confirm the new timing');
    assert.ok(await page.isDisabled('#saveQuickWindow'));
    timingOffline=false;
    await page.click('#checkQuick');
    await text('#autoNote','Status refreshed');
    assert.equal(await page.inputValue('#quickEnd'),'18:30');
    await page.click('#resetQuickWindow');
    assert.equal(await page.inputValue('#quickEnd'),'18:00');
    assert.equal(writes.length,13);
    assert.deepEqual(errors,[]);
    console.log('Welcome, FAQ, Daily Pineapple and Quickie checks passed at '+width);
  }finally{await ctx.close();}
}
module.exports=(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{
    await scenario(browser,390,false);
    for(const width of [390,1280])await scenario(browser,width,true);
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
