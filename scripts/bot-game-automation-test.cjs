/* Offline game planner and host tests. All requests are intercepted. No credentials or live actions. */
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');
const base = 'https://games-fixture.invalid/';
const root = path.resolve(__dirname, '..');
const minute = 60000;
const session = `
  export async function lockRequest(payload) {
    const result = await window.fixture(payload);
    if(result.error) throw new Error(result.error);
    return result;
  }
  export const calendarRequest = lockRequest;
`;
const types = {'.html':'text/html; charset=utf-8','.mjs':'application/javascript','.js':'application/javascript','.css':'text/css'};
const preferences = {revision:0,difficulty:'easy',indirect:true,byGame:{}};
const cards = ['lock-in-mystery-monday','lock-in-song','lock-in-scotty','lock-in-celebrity','lock-in-movie','showdown','box']
  .map((game,i) => ({game,id:game+'-01',answer:'Hidden solution '+i,aliases:[],used:false,
    indirect:Array.from({length:10},(_,j)=>'Riddle '+j),clues:Array.from({length:6},(_,j)=>'Clue '+j),options:['A','B']}));
function booking(day,tone='classic') {
  const {date,time,minutes,game} = day;
  // Sunday afternoon is in BST, the rest of this fixture week is GMT.
  const offset = date==='2027-03-28'?'+01:00':'Z';
  const opensAt = Date.parse(date+'T'+time+':00'+offset);
  return {phase:'draft',roundId:'fixture-'+date,game,kind:game.startsWith('lock-')?'lock':game,
    opensAt,closesAt:opensAt+6*minutes*minute,minutes,tone,published:0};
}
async function check(browser,width) {
  const ctx=await browser.newContext({viewport:{width,height:840},timezoneId:'Asia/Tokyo',serviceWorkers:'block'});
  try {
    const page=await ctx.newPage(),errors=[],requests=[];
    const calls=op=>requests.filter(x=>x.op===op);
    page.setDefaultTimeout(7000);
    page.on('pageerror',e=>errors.push(e.message));
    await ctx.route('**/*', route=>{
      const req=route.request(),url=new URL(req.url()),file=url.pathname.slice(1);
      if(req.method()==='GET'&&url.origin===new URL(base).origin){
        if(['bot-calendar-session.js','bot-lock-session.js'].includes(file))
          return route.fulfill({body:session,contentType:'application/javascript'});
        if(/^(bot-[a-z-]+|pineapple-management)\.(html|css|js|mjs)$/.test(file))
          return route.fulfill({path:path.join(root,file),contentType:types[path.extname(file)]});
      }
      if(req.method()!=='GET'||['xhr','fetch'].includes(req.resourceType()))errors.push('Unexpected network call');
      return route.abort();
    });
    await page.clock.setFixedTime(new Date('2027-03-21T19:00:00Z'));
    const first = {date:'2027-03-22',time:'08:00',minutes:120,game:'lock-in-mystery-monday'};
    const live={...booking(first),phase:'open',version:8,published:6,actions:['advance'],players:3,locks:2,passes:1,correct:1,
      nextAt:Date.parse('2027-03-22T20:00Z')};
    let deny=true;
    await page.exposeFunction('fixture',p=>{
      requests.push(p);
      switch(p.op){
        case 'week': return deny ? {error:'denied'} : {ok:true,preferences,items:cards,rounds:[],blocked:[]};
        case 'weekCards': return {ok:true,cards};
        case 'approveWeek': {
          const rounds=p.days.map(d=>booking(d,p.tone));
          if(calls(p.op).length===1)rounds[0].closesAt+=minute;
          return {ok:true,preferences,items:[],rounds,blocked:[]};
        }
        case 'list': return {ok:true,rounds:[]};
        case 'bank': return {ok:true,items:[],preferences};
        case 'schedule': {
          const round=booking(p);
          if(calls(p.op).length===1)round.closesAt-=minute;
          return {ok:true,rounds:[round]};
        }
        case 'dashboard': return {ok:true,rounds:[live,{...live,kind:'teaser',roundId:'teaser'}]};
        case 'control': return {error:'conflict'};
        case 'dates': return {ok:true,dates:[]};
        case 'saveDraft': return {ok:true,schedule:p.entries.map(d=>({date:d.date,revision:d.revision,enabled:false,
          releaseAt:Date.parse(d.date+'T07:00Z'),closeAt:Date.parse(d.date+'T20:00Z')}))};
        default: errors.push('Unexpected request '+p.op);return {error:'denied'};
      }
    });
    const status=async text=>page.locator('#status').filter({hasText:text}).waitFor();
    const fits=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
    const click=s=>page.locator(s).click();
    await page.goto(base+'bot-game-week.html');
    await status('Only the Pineapple owner');
    assert.ok(await page.isHidden('#planner'));
    deny=false;
    await click('#connect');
    await click('#generate');
    await page.waitForSelector('#days article');
    assert.equal(await page.inputValue('#monday'),'2027-03-22');
    const sunday='#days [data-game="box"] .start';
    await page.fill(sunday,'01:30');
    assert.ok(await page.isDisabled('#review'),'Missing UK clock-change hour should be blocked');
    await page.fill(sunday,'20:30');
    await page.check('#allDay');
    await click('#review');
    const summary=await page.innerText('#summary');
    assert.match(summary,/All day · Reveal 20:00/);
    assert.match(summary,/Poll closes 20:36/);
    assert.doesNotMatch(summary,/Hidden solution/);
    assert.equal(calls('approveWeek').length,0);
    await click('#approve');
    await status('Couldn’t confirm');
    assert.ok(await page.isDisabled('#review'));
    assert.equal(calls('approveWeek').length,1);
    await click('#refresh');
    await click('#review');
    await click('#approve');
    await status('7 games scheduled in Pineapple Games Test');
    assert.equal(calls('approveWeek').length,2);
    assert.equal(await page.locator('#rounds .booking .sub').count(),7);
    assert.match(await page.innerText('#rounds'),/Poll closes 20:36/);
    assert.match(await page.locator('#rounds .booking').last().innerText(),/All day · Reveal 20:00/);
    assert.doesNotMatch(await page.innerText('#rounds'),/Hidden solution/);
    await fits();

    await page.goto(base+'bot-lock-in.html');
    await page.fill('#date','2027-03-22');
    await page.selectOption('#minutes','5');
    await page.fill('#time','23:50');
    for(let i=1;i<=6;i++)await page.fill('#clue'+i,'Six test clues '+i);
    await page.fill('#answer','Private solution');
    await click('#review');
    assert.equal((await page.locator('#timeline time').last().textContent()).trim(),'00:20');
    assert.doesNotMatch(await page.innerText('#preview'),/Private solution/);
    await click('#schedule');
    await status('Couldn’t confirm');
    assert.equal(calls('schedule').length,1);
    assert.ok(await page.isDisabled('#review'));
    await click('#refresh');
    await click('#review');
    await click('#schedule');
    await status('scheduled for');
    assert.match(await page.innerText('#rounds'),/00:20/);
    assert.equal(calls('schedule').length,2);

    await page.goto(base+'bot-host-console.html');
    const advance='#live [data-action="advance"]';
    await page.waitForSelector(advance);
    assert.equal(await page.locator(advance).count(),1,'Teasers are read-only');
    assert.equal(await page.innerText(advance),'Reveal early');
    await click(advance);
    assert.match(await page.innerText('#confirmText'),/answer and results/);
    await click('#back');
    assert.equal(calls('control').length,0);
    await click(advance);
    await click('#apply');
    await status('Refresh before trying again');
    assert.ok(await page.isDisabled(advance));
    assert.deepEqual(calls('control'),[{op:'control',roundId:live.roundId,action:'advance',published:6,version:8}]);

    await page.goto(base+'bot-teaser-week.html');
    await page.fill('#question','A test question');
    await page.fill('#answer','Hidden solution');
    await page.fill('#close','06:00');
    await click('#review');
    await status('reveal must come last');
    assert.equal(calls('saveDraft').length,0);
    await page.fill('#close','20:00');
    assert.doesNotMatch(await page.innerText('aside'),/Hidden solution/);
    await click('#review');
    assert.ok(await page.isDisabled('#save'));
    await page.check('#approved');
    await click('#save');
    await status('Scheduled games are unchanged');
    assert.equal(calls('saveDraft').length,1);
    assert.deepEqual(errors,[]);
    console.log('Offline weekly, standalone, early reveal and teaser checks passed at '+width+'px');
  } finally {await ctx.close();}
}
module.exports=(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{for(const width of [390,1280])await check(browser,width);}
  finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
