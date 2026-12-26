/* Offline fixtures for Sunday Review. No tokens, database access or Telegram calls. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const base='https://sunday-fixture.invalid/';
const root=path.resolve(__dirname,'..');
const session=`
  export async function sundayRequest(p){
    const result=await window.fixture(p);
    if(result.error)throw new Error(result.error);
    return result;
  }
`;
const types={'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css'};
const monday='2027-03-22',areas=['themes','teasers','games'];
const date=(week,i)=>new Date(Date.parse(week+'T12:00:00Z')+i*86400000).toISOString().slice(0,10);
function rows(week,gameTime){
  return Array.from({length:7},(_,i)=>areas.map(area=>{
    const status=area==='themes'&&i===0?'scheduled':area==='themes'&&i===1?'blocked':
      area==='teasers'&&!i?'draft':area==='games'&&i===1?'draft':area==='games'&&i===2?'scheduled':'empty';
    const title=status==='empty'?'':area==='teasers'?'A private question':area+' '+i;
    return {area,date:date(week,i),status,title,revision:'r1',time:area==='games'?(status==='scheduled'?'19:15':gameTime):'07:00',
      canRetime:area==='games',customTime:false,promoStatus:status==='scheduled'&&area==='games'?'pending':undefined,
      detail:area==='teasers'&&!i?'08:30 · Extra clue\n10:00 · Secret answer <img src=x>':'Details'};
  })).flat();
}
async function check(browser,width){
  const ctx=await browser.newContext({viewport:{width,height:840},timezoneId:'Asia/Tokyo',serviceWorkers:'block'});
  try{
    const page=await ctx.newPage(),calls=[],errors=[];
    const requests=op=>calls.filter(x=>x.op===op);
    page.setDefaultTimeout(7000);
    page.on('pageerror',e=>errors.push(e.message));
    await ctx.route('**/*',route=>{
      const req=route.request(),url=new URL(req.url()),file=url.pathname.slice(1);
      if(req.method()==='GET'&&url.origin===new URL(base).origin){
        if(file==='bot-calendar-session.js')return route.fulfill({body:session,contentType:types['.js']});
        if(/^(bot-sunday|pineapple-management)\.(html|css|js)$/.test(file))
          return route.fulfill({path:path.join(root,file),contentType:types[path.extname(file)]});
      }
      if(req.method()!=='GET'||['xhr','fetch'].includes(req.resourceType()))errors.push('Unexpected network call');
      return route.abort();
    });
    // It is already Monday in Tokyo. The dashboard uses the UK week.
    await page.clock.setFixedTime(new Date('2027-03-21T19:00:00Z'));
    const plans=new Map(),modes={themes:'manual',teasers:'review',games:'manual'};
    let denied=true,fail='',rev=1,gameTime='20:30';
    await page.exposeFunction('fixture',p=>{
      calls.push(p);
      if(denied)return {error:'denied'};
      if(!plans.has(p.week))plans.set(p.week,rows(p.week,gameTime));
      const items=plans.get(p.week);
      const match=x=>items.find(y=>x.area===y.area&&x.date===y.date&&x.revision===y.revision);
      const patch=(x,status)=>{
        x.status=status;
        x.revision='r'+(++rev);
        x.title=status==='draft'?'Replacement '+rev:status;
      };
      if(fail&&p.op!=='view'){
        const error=fail;fail='';
        if(error==='partial')patch(match(p.selected[0]),'scheduled');
        return {error};
      }
      switch(p.op){
        case 'view': break;
        case 'mode':
          assert.equal(p.previous,modes[p.area]);modes[p.area]=p.mode;break;
        case 'gameTime':
          assert.equal(p.area,'games');
          assert.equal(p.previous,gameTime);
          gameTime=p.time;
          for(const week of plans.values())for(const x of week){
            if(x.area==='games'&&!x.customTime&&['draft','empty'].includes(x.status)){
              x.time=gameTime;
              x.revision='r'+(++rev);
            }
          }
          break;
        case 'dayTime': {
          const x=match(p);
          assert.ok(x?.canRetime);
          assert.equal(p.area,'games');
          assert.ok(p.time==='default'||p.time>='12:00'&&p.time<='23:25');
          x.customTime=p.time!=='default';
          x.time=x.customTime?p.time:gameTime;
          x.revision='r'+(++rev);
          break;
        }
        case 'prepare':
          for(const x of items)if(x.status==='empty'&&x.area===p.area)patch(x,'draft');
          break;
        case 'swap': case 'skip': case 'restore':
          patch(match(p),{swap:'draft',skip:'skipped',restore:'empty'}[p.op]);break;
        case 'approve':
          for(const pick of p.selected){
            const item=match(pick);
            assert.equal(item.status,'draft');
            assert.deepEqual(Object.keys(pick).sort(),['area','date','revision']);
            patch(item,'scheduled');
          }
          break;
        default: errors.push('Unexpected '+p.op);return {error:'invalid'};
      }
      return {ok:true,week:p.week,modes,items,gameTime};
    });
    const status=text=>page.locator('#status').filter({hasText:text}).waitFor();
    const ready=()=>page.locator('#desk[aria-busy="false"]:visible').waitFor();
    const click=async selector=>{await page.click(selector);await ready();};
    const slot=(i,area)=>page.locator('.day').nth(i).locator('[data-area="'+area+'"]');
    const action=async(row,label)=>{await row.getByRole('button',{name:label,exact:true}).click();await ready();};
    const fits=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'page overflow');
    await page.goto(base+'bot-sunday.html');
    await status('Only the Pineapple owner');
    assert.equal(await page.locator('.slot').count(),0);
    denied=false;
    await click('#refresh');
    assert.equal(await page.inputValue('#week'),monday);
    assert.equal(await page.locator('.day').count(),7);
    assert.equal(await page.locator('.slot').count(),21);
    assert.deepEqual(calls.map(x=>x.op),['view','view']);
    assert.equal(await page.innerText('#review'),'Review & approve (2)');
    assert.equal(await page.getAttribute('#review','aria-haspopup'),'dialog');
    assert.ok((await page.locator('#review').boundingBox()).height>=48);
    await page.locator('.day').nth(3).evaluate(el=>el.scrollIntoView({block:'center'}));
    await page.locator('.end.docked #reviewEnd').waitFor();
    const fixed=await page.locator('#reviewEnd').boundingBox();
    assert.ok(fixed.y>=0&&fixed.y+fixed.height<=page.viewportSize().height);
    await click('#reviewEnd');
    assert.equal(await page.locator('#content .choice').count(),2);
    assert.ok(!await page.isChecked('#agree')&&await page.isDisabled('#confirm'));
    await click('#cancel');
    assert.equal(requests('approve').length,0);
    await page.locator('#review').evaluate(el=>el.scrollIntoView({block:'center'}));
    await page.locator('.end.docked').waitFor({state:'detached'});
    assert.equal(await page.locator('#calendar img').count(),0);
    assert.equal(await slot(0,'themes').locator('button').count(),0);
    assert.equal(await slot(1,'themes').locator('button').count(),0);
    assert.match(await page.innerText('#areas [data-area=teasers]'),/Morning Glory[\s\S]*07:00–10:00 UK[\s\S]*08:30/);
    assert.equal(await page.getAttribute('.quickie a','href'),'bot-management.html#quickie');
    const timing='#areas [data-area=games] .timing';
    assert.match(await page.innerText(timing),/20:30 UK/);
    await click(timing);
    assert.equal(await page.inputValue('#gameTime'),'20:30');
    assert.ok(await page.isDisabled('#confirm'));
    for(const [time,valid] of [['10:05',false],['11:59',false],['12:00',true],['23:25',true],['23:26',false],['',false],['21:15',true]]){
      await page.fill('#gameTime',time);
      assert.equal(await page.isDisabled('#confirm'),!valid,time);
    }
    await fits();
    await click('#cancel');
    assert.equal(requests('gameTime').length,0);
    const friday=slot(4,'games');
    await friday.locator('summary').click();
    await action(friday,'Change time');
    await page.fill('#gameTime','11:59');
    assert.ok(await page.isDisabled('#confirm'));
    await page.fill('#gameTime','12:00');
    await click('#confirm');
    assert.deepEqual(requests('dayTime')[0],{op:'dayTime',week:monday,date:date(monday,4),area:'games',revision:'r1',time:'12:00'});
    assert.equal(await friday.getAttribute('data-state'),'empty');
    assert.equal(await friday.locator('time').innerText(),'12:00');
    await click(timing);
    await page.fill('#gameTime','21:15');
    fail='conflict';
    await click('#confirm');
    await status('This week changed');
    assert.equal(calls.at(-1).op,'view');
    assert.match(await page.innerText(timing),/20:30 UK/);
    await click(timing);
    await page.fill('#gameTime','21:15');
    await click('#confirm');
    await status('Game start saved');
    assert.deepEqual(requests('gameTime')[1],{op:'gameTime',week:monday,area:'games',time:'21:15',previous:'20:30'});
    assert.match(await page.innerText(timing),/21:15 UK/);
    assert.equal(await slot(1,'games').locator('time').innerText(),'21:15');
    assert.equal(await slot(2,'games').locator('time').innerText(),'19:15','Existing booking must keep its time');
    assert.equal(await friday.locator('time').innerText(),'12:00','Individual times survive default changes');
    const tuesday=slot(1,'games');
    await tuesday.locator('summary').click();
    await action(tuesday,'Change time');
    await page.fill('#gameTime','23:25');
    await click('#confirm');
    assert.equal(await tuesday.getAttribute('data-state'),'draft');
    assert.equal(await tuesday.locator('time').innerText(),'23:25');
    await action(tuesday,'Change time');
    await page.getByLabel('Use the default start').check();
    assert.ok(await page.isDisabled('#gameTime'));
    await click('#confirm');
    assert.equal(requests('dayTime').at(-1).time,'default');
    assert.equal(await tuesday.locator('time').innerText(),'21:15');
    const wednesday=slot(2,'games');
    await wednesday.locator('summary').click();
    assert.match(await wednesday.innerText(),/Announcement due at 10:00/);
    await action(wednesday,'Change time');
    await page.fill('#gameTime','17:00');
    fail='conflict';
    await click('#confirm');
    await status('This week changed');
    assert.equal(calls.at(-1).op,'view');
    assert.equal(await wednesday.locator('time').innerText(),'19:15');
    assert.equal(requests('approve').length,0);
    await fits();
    const themeMode='#areas [data-area=themes] .mode';
    await click(themeMode);
    assert.ok(await page.isDisabled('#confirm'));
    await page.selectOption('#mode','auto');
    assert.ok(await page.isDisabled('#confirm'));
    await page.check('#agree');
    await click('#cancel');
    assert.equal(requests('mode').length,0);
    await click(themeMode);
    await page.selectOption('#mode','auto');
    await page.check('#agree');
    await click('#confirm');
    assert.deepEqual(requests('mode'),[{op:'mode',week:monday,area:'themes',mode:'auto',previous:'manual'}]);
    assert.equal(requests('approve').length,0);
    await click(themeMode);
    await page.selectOption('#mode','review');
    await click('#confirm');
    assert.equal(requests('mode')[1].previous,'auto');
    assert.equal(requests('mode')[1].mode,'review');
    await click('#areas [data-area=themes] .fill');
    assert.equal(await page.locator('[data-area=themes][data-state=draft]').count(),5);
    assert.equal(requests('approve').length,0);
    const teaser=slot(0,'teasers');
    await teaser.locator('summary').click();
    assert.match(await teaser.innerText(),/08:30 · Extra clue[\s\S]*10:00 · Secret answer/);
    await action(teaser,'Replace');
    assert.match(await page.innerText('#intro'),/saved private teaser/);
    await click('#cancel');
    assert.equal(requests('swap').length,0);
    await action(teaser,'Replace');
    await click('#confirm');
    assert.deepEqual(requests('swap')[0],{op:'swap',week:monday,date:monday,revision:'r1',area:'teasers'});
    const game=slot(0,'games');
    await game.locator('summary').click();
    await action(game,'Suggest');
    assert.equal(await game.locator('time').innerText(),'21:15');
    await action(game,'Skip');
    await click('#confirm');
    assert.equal(await game.getAttribute('data-state'),'skipped');
    await action(game,'Restore');
    assert.equal(await game.getAttribute('data-state'),'empty');
    await fits();
    await click('#review');
    assert.equal(await page.locator('#content .choice').count(),7);
    assert.ok(await page.isDisabled('#confirm'));
    await page.check('#agree');
    await page.locator('.choice input').first().uncheck();
    assert.ok(await page.isDisabled('#confirm'));
    await page.check('#agree');
    await click('#confirm');
    assert.equal(requests('approve')[0].selected.length,6);
    assert.equal(await teaser.getAttribute('data-state'),'draft');
    assert.equal(await page.locator('[data-state=draft]').count(),1);
    await click('#reviewEnd');
    fail='partial';
    await page.check('#agree');
    await click('#confirm');
    await status('Some changes');
    assert.equal(requests('approve').length,2);
    assert.equal(calls.at(-1).op,'view');
    assert.ok(await page.isDisabled('#review'));
    assert.equal(await page.innerText('#review'),'No drafts to approve');
    assert.ok(await page.isHidden('#reviewEnd'));
    await page.selectOption('#week','2027-03-29');await ready();
    assert.equal(calls.at(-1).week,'2027-03-29');
    assert.match(await page.innerText(timing),/21:15 UK/);
    fail='conflict';
    await click('#areas [data-area=games] .fill');
    await status('This week changed');
    assert.equal(calls.at(-1).op,'view');
    await click('#review');
    await page.evaluate(()=>window.dispatchEvent(new StorageEvent('storage',{key:'pineapple.community.auth.v1'})));
    await page.locator('#gate').waitFor();
    assert.equal(await page.locator('.slot, .choice').count(),0);
    assert.doesNotMatch(await page.textContent('body'),/Secret answer/);
    await page.clock.setFixedTime(new Date('2027-03-24T12:00:00Z'));
    await click('#refresh');
    assert.equal(await page.inputValue('#week'),'2027-03-29');
    assert.equal(await page.locator('#week option').last().getAttribute('value'),monday);
    await page.selectOption('#week',monday);await ready();
    assert.equal(await page.locator('.day').count(),5);
    const todayGame=slot(0,'games');
    const existing=plans.get(monday).find(x=>x.area==='games'&&x.date===date(monday,2));
    existing.promoStatus='sent';
    await click('#refresh');
    await todayGame.locator('summary').click();
    assert.equal(await todayGame.locator('button').count(),1);
    await action(todayGame,'Change time');
    assert.match(await page.innerText('#content'),/updates the original announcement/);
    await page.fill('#gameTime','17:30');
    await click('#confirm');
    assert.equal(await todayGame.getAttribute('data-state'),'scheduled');
    assert.equal(await todayGame.locator('time').innerText(),'17:30');
    assert.equal(requests('approve').length,2);
    existing.canRetime=false;
    await click('#refresh');
    assert.equal(await page.locator('.day').count(),4);
    assert.match(await page.locator('.day h3').first().innerText(),/Thursday 25 March/);
    await page.clock.setFixedTime(new Date('2027-03-28T11:00:00Z'));
    await click('#refresh');
    assert.equal(await page.inputValue('#week'),monday);
    assert.equal(await page.locator('.day').count(),1);
    assert.equal(await page.locator('.slot').count(),1);
    assert.match(await page.locator('.day h3').first().innerText(),/Sunday 28 March/);
    assert.deepEqual(errors,[]);
    console.log('Sunday review checks passed at '+width+'px');
  }finally{await ctx.close();}
}
module.exports=(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{for(const width of [390,1280])await check(browser,width);}
  finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
