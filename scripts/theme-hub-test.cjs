// Use the actual picker and its imports. Every request is intercepted, including
// sign-in, calendar inserts, media checks, worker previews and external assets.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
const origin = 'https://thepineapplelounge.co.uk';
const target = origin+'/daily-theme-picker.html?plan=week&date=2026-12-24';
const mime = {html:'text/html',js:'text/javascript',mjs:'text/javascript',css:'text/css'};
const headers = {'access-control-allow-origin':origin,'access-control-allow-methods':'GET,HEAD,POST,PATCH,OPTIONS',
  'access-control-allow-headers':'authorization,apikey,content-type,prefer,range','access-control-expose-headers':'content-length'};
const owner='b5646017-ed08-4ee0-8979-bf80fa0b070e',editor='c90d8e32-8676-4b4b-86a4-340514a48e56';
const day=n=>'2026-12-'+n;
function theme(index,name,weekday,extra={}){
  const id='11111111-1111-4111-8111-'+String(index).padStart(12,'0');
  return {id,name,day:weekday,owner_id:owner,type:'Photo theme',register:'Regular',effort:'Low',
    description:'Description for '+name,telegram_caption:'Caption for '+name,is_ready:true,
    artwork:['media:'+owner+'/'+id+'/sample.jpg'],variations:[],seasonal_artwork:[],...extra};
}
const wed=theme(1,'Wacky Wednesday','Wednesday'),thu=theme(2,'Taste Thursday','Thursday');
const fri=theme(3,'Festive Friday','Friday'),sat=theme(4,'Snowy Saturday','Saturday');
const mono=theme(8,'Mono Monday','Monday'),mirror=theme(9,'Mirror Monday','Monday'),magic=theme(10,'Magic Monday','Monday');
const themes=[wed,thu,fri,sat,theme(5,'First draft','Monday',{is_ready:false}),
  theme(6,'Missing artwork','Tuesday',{artwork:[]}),theme(7,'Sunday sample','Sunday')];
const rules=['manual','manual','fixed','manual','manual','fixed','off'].map((mode,i)=>({
  weekday:i+1,mode,regular_theme_id:i===2?wed.id:i===5?sat.id:null,
  alternative_theme_ids:[],regular_percentage:80,artwork_mode:'fixed'
}));
const history=[{post_date:day(23),theme_id:wed.id,status:'posted',pinned:true,telegram_message_id:99,destination:'test'}];
const settings={destination:'test',main_enabled:false,enabled:true,posting_time:'07:00:00',timezone:'Europe/London'};
async function scenario(browser,width,user){
  const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width,height:900},
    isMobile:width<600,hasTouch:width<600,timezoneId:'America/New_York'});
  const errors=[],previews=[],calendar=[],prompts=[],patches=[];
  const library=[...themes],currentRules=rules.map(rule=>({...rule}));
  let confirm=false;
  await ctx.addInitScript(()=>localStorage.setItem('pineapple.community.auth.v1',JSON.stringify({refreshToken:'fixture'})));
  const page=await ctx.newPage();
  page.setDefaultTimeout(8000);
  await page.clock.setFixedTime(new Date('2026-12-23T10:00:00Z'));
  page.on('pageerror',e=>errors.push(e.message));
  page.on('dialog',d=>{prompts.push(d.type());return confirm?d.accept():d.dismiss()});
  const jpg=Buffer.from(await page.evaluate(()=>{
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=8;
    return canvas.toDataURL('image/jpeg').split(',')[1];
  }),'base64');
  await ctx.route('**/*',async route=>{
    const req=route.request(),method=req.method(),url=new URL(req.url()),p=url.pathname;
    const reply=(json,status=200)=>route.fulfill({json,status,headers});
    if(method==='OPTIONS')return route.fulfill({status:204,headers});
    if(method==='GET'&&url.origin===origin&&/^\/[a-z0-9-]+\.(html|css|m?js)$/i.test(p)){
      const file=path.join(root,p.slice(1));
      if(fs.existsSync(file))return route.fulfill({path:file,contentType:mime[p.split('.').pop()]+'; charset=utf-8'});
    }
    if(method==='POST'&&p==='/auth/v1/token')return reply({user:{id:user},access_token:'fixture',refresh_token:'fixture',expires_in:3600});
    if(user===editor&&method==='GET'&&p==='/rest/v1/ecclesia_themes')return reply([]);
    if(user===owner){
      if(method==='GET'&&p.startsWith('/rest/v1/')){
        const tables={daily_themes:library,daily_theme_post_history:history,daily_theme_post_settings:[settings],
          daily_theme_post_rules:currentRules,daily_theme_post_overrides:[],community_events:calendar};
        const table=p.slice('/rest/v1/'.length);
        if(table==='daily_theme_post_history'&&url.searchParams.has('status')){
          const status=url.searchParams.get('status');
          if(!['eq.failed','eq.cancelled'].includes(status)||url.searchParams.get('updated_at')!=='gte.2026-12-16T10:00:00.000Z')errors.push('Unmatched theme history filter');
          return reply([{post_date:day(22),status:status.slice(3),theme_id:wed.id,pinned:false,destination:'test',updated_at:'2026-12-22T07:02:00Z'}]);
        }
        if(Object.hasOwn(tables,table))return reply(tables[table]);
      }
      if(method==='PATCH'&&p==='/rest/v1/daily_theme_post_rules'&&url.searchParams.get('weekday')==='eq.1'){
        const patch=req.postDataJSON();
        patches.push(patch);
        currentRules[0]={...currentRules[0],...patch};
        return reply([currentRules[0]]);
      }
      if(['HEAD','GET'].includes(method)&&p.startsWith('/storage/v1/object/authenticated/theme-media/'+owner+'/')){
        return route.fulfill({headers:{...headers,'content-type':'image/jpeg','content-length':String(jpg.length)},
          body:method==='GET'?jpg:undefined});
      }
      if(method==='POST'&&p==='/rest/v1/rpc/pine_hub_v1'&&req.postDataJSON()?.action==='read')return reply({jobs:{themes:true}});
      if(method==='POST'&&p==='/functions/v1/pineapple-daily-theme-post'&&req.postDataJSON()?.action==='preview'){
        const {date}=req.postDataJSON();
        previews.push(date);
        const event=calendar.find(row=>row.event_date===date);
        if(event)return reply({date,title:event.title,source:'calendar',has_artwork:true,caption:event.notes});
        if(date===day(26))return reply({date,title:sat.name,source:'rule',has_artwork:true,caption:sat.telegram_caption});
        if(date===day(28)&&currentRules[0].mode!=='manual')return reply({date,title:mono.name,source:'rule',has_artwork:true,caption:mono.telegram_caption});
        return reply({status:'cancelled',reason:date===day(27)?'Posting switched off for this weekday':'No approved calendar theme'});
      }
      if(method==='POST'&&p==='/rest/v1/community_events'&&confirm&&prompts.at(-1)==='confirm'&&!calendar.length&&Array.isArray(req.postDataJSON())){
        const saved=req.postDataJSON().map(row=>({...row,id:'event-'+row.event_date}));
        calendar.push(...saved);
        return reply(saved,201);
      }
    }
    if(method!=='GET'||/^\/(rest|functions|storage)\//.test(p))errors.push('Unexpected '+method+' '+p);
    return route.abort();
  });
  const row=n=>page.locator('#themeDays [data-date="'+day(n)+'"]');
  const planned=(n,theme)=>page.locator('#themeDays [data-kind="planned"][data-date="'+day(n)+'"]').filter({hasText:theme.name}).waitFor();
  const pick=n=>row(n).locator('select[data-pick]');
  const checkWidth=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Theme hub overflows at '+width);
  async function exerciseMonday(){
    // Introduce Monday themes only after the independent gap-filling checks.
    library.push(mono,mirror,magic);
    const monday=page.locator('#postRules details[data-weekday="1"]');
    const field=name=>monday.locator('.'+name);
    const altWeeks=field('cycleAlternative').locator('.altWeeks');
    async function openRule(){
      await page.click('#themeRules');
      await monday.waitFor();
      if(!await monday.evaluate(d=>d.open))await monday.locator(':scope > summary').click();
      await field('ruleMode').waitFor();
    }
    async function saveRule(){
      const before=patches.length;
      const save=field('ruleSave');
      const [response]=await Promise.all([
        page.waitForResponse(r=>r.url().includes('/rest/v1/daily_theme_post_rules?')&&r.request().method()==='PATCH'),
        save.click()
      ]);
      assert.ok(response.ok());
      await monday.locator('.ruleSave:enabled').waitFor();
      assert.equal(patches.length,before+1);
      return patches.at(-1);
    }
    async function checkBlocked(){
      const save=field('ruleSave');
      if(await save.isEnabled()){
        await save.click();
        await monday.locator('.ruleSave:enabled').waitFor();
      }
      assert.equal(patches.length,0,'Invalid rotation must not be saved');
    }
    await openRule();
    assert.equal(await field('ruleMode').inputValue(),'manual');
    await field('ruleMode').selectOption('cycle');
    await field('themeCycle').waitFor();
    assert.equal(await field('rulePrimary').locator('option[value="'+themes[4].id+'"]').count(),0,'Draft on Monday');
    await field('rulePrimary').selectOption(mono.id);
    await field('cycleStart').fill(day(28));
    await field('cycleWeeks').fill('2');
    await field('cycleOrder').selectOption('sequence');
    await field('cycleRepeat').check();
    for(const t of [mirror,magic]){
      await field('cycleAdd').selectOption(t.id);
      await field('addAlternative').click();
    }
    assert.equal(await altWeeks.count(),2);
    await altWeeks.nth(0).fill('1');
    await altWeeks.nth(1).fill('2');
    // Each duration travels with its theme when the owner changes the order.
    await field('cycleUp').nth(1).click();
    assert.deepEqual(await altWeeks.evaluateAll(els=>els.map(e=>e.value)),['2','1']);
    await field('cycleDown').nth(0).click();
    await field('ruleArt').selectOption('shuffle');
    await field('cyclePreview').filter({hasText:magic.name}).waitFor();
    const preview=field('cyclePreview').locator('li span');
    assert.deepEqual(await preview.allTextContents(),[mono,mono,mirror,mono,mono,magic,magic,mono,mono,mirror,mono,mono].map(t=>t.name));
    assert.equal(await field('cyclePreview').locator('time').first().getAttribute('datetime'),day(28));
    await checkWidth();
    // Wrong weekday and invalid counts must leave the stored Monday alone.
    await field('cycleStart').fill(day(29));
    await checkBlocked();
    await field('cycleStart').fill(day(28));
    await field('cycleWeeks').fill('0');
    await checkBlocked();
    await field('cycleWeeks').fill('2');
    await altWeeks.nth(1).fill('53');
    await checkBlocked();
    await altWeeks.nth(1).fill('2');
    const first=await saveRule();
    const expected={mode:'cycle',regular_theme_id:mono.id,alternative_theme_ids:[mirror.id,magic.id],
      cycle_start:day(28),cycle_weeks:2,cycle_alternative_weeks:[1,2],cycle_order:'sequence',
      cycle_repeat:true,cycle_pattern:'return',artwork_mode:'shuffle'};
    for(const [key,value] of Object.entries(expected))assert.deepEqual(first[key],value,key);
    await page.reload();
    await planned(28,mono);
    await page.goto(origin+'/daily-theme-picker.html?posting=rules&weekday=1');
    await monday.locator('.ruleMode').waitFor();
    assert.ok(await monday.evaluate(d=>d.open),'Monday link opens the saved rule');
    assert.equal(await field('ruleMode').inputValue(),'cycle');
    assert.equal(await field('rulePrimary').inputValue(),mono.id);
    assert.equal(await field('ruleArt').inputValue(),'shuffle');
    assert.equal(await field('cycleStart').inputValue(),day(28));
    assert.equal(await field('cycleWeeks').inputValue(),'2');
    assert.equal(await field('cycleOrder').inputValue(),'sequence');
    assert.ok(await field('cycleRepeat').isChecked());
    assert.deepEqual(await altWeeks.evaluateAll(els=>els.map(e=>e.value)),['1','2']);
    await checkWidth();
    await field('cyclePattern').selectOption('continuous');
    await field('cycleWeeks').fill('4');
    await altWeeks.nth(0).fill('4');
    await altWeeks.nth(1).fill('3');
    assert.deepEqual(await preview.allTextContents(),[mono,mono,mono,mono,mirror,mirror,mirror,mirror,magic,magic,magic,mono].map(t=>t.name));
    await field('cycleOrder').selectOption('random');
    await field('cycleRepeat').uncheck();
    const second=await saveRule();
    assert.equal(second.cycle_pattern,'continuous');
    assert.equal(second.cycle_weeks,4);
    assert.deepEqual(second.cycle_alternative_weeks,[4,3]);
    assert.equal(second.cycle_order,'random');
    assert.equal(second.cycle_repeat,false);
    await field('ruleMode').selectOption('fixed');
    assert.ok(await field('themeCycle').isHidden());
    await field('rulePrimary').selectOption(mono.id);
    const last=await saveRule();
    assert.equal(last.mode,'fixed');
    assert.equal(last.regular_theme_id,mono.id);
    await page.goto(target);
    await planned(28,mono);
    await openRule();
    assert.equal(await field('ruleMode').inputValue(),'fixed');
    assert.equal(await field('rulePrimary').inputValue(),mono.id);
    assert.ok(await field('themeCycle').isHidden());
    assert.deepEqual(currentRules.slice(1),rules.slice(1));
    assert.equal(calendar.length,2);
    console.log('Repeat and rotate checks passed at '+width+'px');
  }
  try{
    await page.goto(target);
    if(user!==owner){
      if(user===editor)await page.locator('.ecHubPanel').waitFor();
      else await page.locator('#loginStatus').filter({hasText:'not authorised'}).waitFor();
      assert.ok(await page.isHidden('#themePlan'));
      assert.ok(await page.isHidden('#postControls'));
      assert.deepEqual(previews,[]);
      assert.deepEqual(errors,[]);
      return;
    }
    await page.locator('#themePlan').waitFor();
    await pick(24).waitFor();
    assert.equal(await page.locator('#themeDays [data-date]').count(),7);
    assert.match(await row(23).innerText(),/posted/i);
    assert.match(await row(26).innerText(),/Snowy Saturday/);
    assert.equal(await pick(24).inputValue(),'');
    assert.ok(await page.isDisabled('#saveThemes'));
    // An idea from the filtered library becomes a draft for its own weekday.
    await page.click('#themeNav [data-view="browse"]');
    await page.fill('#search','Taste Thursday');
    await page.click('#random');
    await page.locator('#pick').getByRole('button',{name:'Use in plan'}).click();
    await page.waitForFunction(id=>document.querySelector('#themeDays [data-date="2026-12-24"] select[data-pick]')?.value===id,thu.id);
    assert.equal(await pick(25).inputValue(),'');
    assert.deepEqual(calendar,[]);
    await pick(24).selectOption({index:0});
    assert.ok(await page.isDisabled('#saveThemes'));
    await pick(24).selectOption({index:1});
    assert.equal(await pick(24).inputValue(),thu.id);
    assert.equal(await pick(25).inputValue(),'');
    await page.click('#fillThemes');
    assert.equal(await pick(24).inputValue(),thu.id);
    assert.equal(await pick(25).inputValue(),fri.id);
    assert.deepEqual(prompts,[]);
    assert.deepEqual(calendar,[]);
    await checkWidth();
    await page.click('#saveThemes');
    await page.waitForFunction(()=>!document.querySelector('#saveThemes').disabled);
    assert.deepEqual(prompts,['confirm']);
    assert.deepEqual(calendar,[]);
    confirm=true;
    await page.click('#saveThemes');
    await planned(24,thu);
    await planned(25,fri);
    assert.deepEqual(prompts,['confirm','confirm']);
    assert.deepEqual(calendar.map(e=>e.event_date).sort(),[day(24),day(25)]);
    for(const [date,r] of [[day(24),thu],[day(25),fri]]){
      const event=calendar.find(e=>e.event_date===date);
      assert.equal(event.theme_id,r.id);
      assert.equal(event.title,r.name);
      assert.equal(event.notes,r.telegram_caption);
      assert.equal(event.schedule_artwork,r.artwork[0]);
      assert.equal(event.approval_status,'Approved');
      assert.equal(event.category,'Daily Themes');
      assert.equal(event.club,'Pineapple');
    }
    await page.reload();
    await planned(24,thu);
    await planned(25,fri);
    assert.ok(await page.isDisabled('#saveThemes'));
    assert.ok(previews.includes(day(24))&&previews.includes(day(25)));
    await checkWidth();
    await exerciseMonday();
    await page.locator('#postControls[open] #postRules summary').first().waitFor();
    assert.equal(calendar.length,2);
    // Each needs-attention link opens just its matching seven-day history.
    for(const [filter,status] of [['failed7','failed'],['skipped7','cancelled']]){
      await page.goto(origin+'/daily-theme-picker.html?posting=rules&history='+filter+'#postHistory');
      const menu=page.locator('#postHistory select');
      await page.locator('#postHistory article').filter({hasText:status}).waitFor();
      assert.equal(await menu.inputValue(),filter);
      assert.equal(await page.locator('#postHistory article').count(),1);
      await checkWidth();
      await menu.selectOption('all');
      await page.locator('#postHistory article').filter({hasText:'posted'}).waitFor();
    }
    await page.click('#themeWeekTab');
    await planned(24,thu);
    await page.evaluate(()=>{const key='pineapple.community.auth.v1';localStorage.removeItem(key);window.dispatchEvent(new StorageEvent('storage',{key}));});
    assert.ok(await page.isHidden('#app'));
    await page.getByRole('button',{name:'Reload',exact:true}).waitFor();
    assert.deepEqual(errors,[]);
    console.log('Theme hub checks passed at '+width+'px');
  }catch(error){
    console.error('Theme hub fixture failed',width,errors,prompts,await page.locator('body').innerText().then(s=>s.slice(0,1100)));
    throw error;
  }finally{await ctx.close()}
}
module.exports=(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{
    await scenario(browser,390,'guest');
    await scenario(browser,390,editor);
    for(const width of [390,1280])await scenario(browser,width,owner);
  }finally{await browser.close();}
})();
