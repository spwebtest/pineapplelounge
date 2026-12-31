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
    let deny=true,teaserError='',badReceipt=false;
    const teasers=new Map();
    const verified=cards.slice(0,5).map(c=>c.game);
    let hotRounds=[],existing=[],botReady=verified;
    const hotId='hot-cold-auto-11111111-1111-4111-8111-111111111111';
    function teaserDate(d){
      const offset=d.date==='2027-03-28'?'+01:00':'Z';
      return {date:d.date,revision:d.revision,locked:d.enabled,
        releaseAt:Date.parse(d.date+'T'+d.release+offset),closeAt:Date.parse(d.date+'T'+d.close+offset)};
    }
    await page.exposeFunction('fixture',p=>{
      requests.push(p);
      switch(p.op){
        case 'week': return deny ? {error:'denied'} : {ok:true,preferences,gameTime:'18:45',items:cards,rounds:existing,blocked:[],botReady};
        case 'hotColdList': return {ok:true,rounds:hotRounds};
        case 'hotColdSchedule': {
          const opensAt=Date.parse(p.date+'T'+p.time+':00Z');
          hotRounds=[{id:hotId,phase:'draft',enabled:true,opensAt,deadline:opensAt+p.minutes*minute}];
          return {ok:true,rounds:hotRounds};
        }
        case 'hotColdCancel': {
          if(p.roundId!==hotId)return {error:'conflict'};
          hotRounds=hotRounds.map(r=>({...r,enabled:false}));
          return {ok:true,rounds:hotRounds};
        }
        case 'weekCards': return {ok:true,cards};
        case 'approveWeek': {
          const rounds=p.days.map(d=>booking(d,p.tone));
          if(calls(p.op).length===1)rounds[0].closesAt+=minute;
          return {ok:true,preferences,items:[],rounds,blocked:[],botReady};
        }
        case 'list': return {ok:true,rounds:[booking({date:'2027-03-27',time:'18:45',minutes:1,game:'showdown'})]};
        case 'bank': return {ok:true,items:[],preferences};
        case 'schedule': {
          const round=booking(p);
          if(calls(p.op).length===1)round.closesAt-=minute;
          return {ok:true,rounds:[round]};
        }
        case 'dashboard': return {ok:true,rounds:[live,{...live,kind:'teaser',roundId:'teaser'}]};
        case 'control': return {error:'conflict'};
        case 'dates': return {ok:true,dates:Array.from(teasers.values(),teaserDate)};
        case 'drafts': return {ok:true,entries:[...teasers.values()].filter(e=>!e.enabled).map(({enabled,...e})=>e)};
        case 'generate': {
          if(teaserError)return {error:teaserError};
          const n=calls('generate').length;
          return {ok:true,suggestions:p.dates.map((date,i)=>({date,
            difficulty:p.difficulty==='mixed'?['easy','medium','hard'][i%3]:p.difficulty,
            question:'Question '+n+' for '+date,answer:'Secret '+date,variants:['Alternative '+date],hint:'Hint '+date}))};
        }
        case 'saveDraft':
        case 'approve': {
          if(teaserError)return {error:teaserError};
          const enabled=p.op==='approve';
          for(const e of p.entries){
            if(teasers.get(e.date)?.enabled)errors.push('Attempted to replace a locked game');
            teasers.set(e.date,{...e,enabled});
          }
          const schedule=p.entries.map(e=>({...teaserDate(e),enabled}));
          if(badReceipt)schedule[0].releaseAt+=minute;
          return {ok:true,schedule};
        }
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
    // The owner overview now reads the existing Hot & Cold schedule. Model
    // its test-only API instead of treating that authorized read as a denial.
    await page.locator('#hotBook:enabled').waitFor();
    assert.match(await page.innerText('#hotColdRounds'),/No Hot & Cold games booked/);
    // Use a pre-clock-change date to keep the independent fixture UTC simple.
    await page.fill('#hotDate','2027-03-22');
    await page.fill('#hotTime','21:00');
    await page.selectOption('#hotMinutes','45');
    await click('#hotBook');
    await page.locator('#hotColdRounds .booking').filter({hasText:'Scheduled'}).waitFor();
    assert.equal(calls('hotColdSchedule').length,1);
    await page.locator('#hotColdRounds button:enabled').click();
    await page.locator('#hotColdRounds .booking').filter({hasText:'Cancelled'}).waitFor();
    assert.equal(calls('hotColdCancel').length,1);
    await page.locator('#hotBook:enabled').waitFor();
    existing=[booking({...first,time:'18:45',minutes:5})];
    await click('#refresh');
    await page.locator('#rounds .booking').waitFor();
    await click('#generate');
    await page.waitForSelector('#days article');
    assert.match(await page.innerText('#planner'),/Everyone in the group can see each voter’s name and choice/);
    assert.equal(await page.inputValue('#monday'),'2027-03-22');
    const tick=game=>'#days [data-game="'+game+'"] .include';
    assert.equal(await page.locator('#days .include:checked').count(),4);
    assert.ok(!await page.isChecked(tick(first.game)));
    assert.match(await page.innerText('#days'),/Already booked/);
    await page.selectOption('#monday','2027-03-29');
    assert.equal(await page.locator('#days .include:checked').count(),5);
    for(const game of ['showdown','box']){
      assert.ok(!await page.isChecked(tick(game)));
      await page.check(tick(game));
    }
    existing=[];
    // Lost readiness must drop automatic choices while preserving manual tests.
    botReady=undefined;
    await click('#refresh');
    await page.locator('#rounds').filter({hasText:'No upcoming games'}).waitFor();
    assert.match(await page.innerText('#readyNote'),/Couldn’t check/);
    assert.equal(await page.locator('#days .include:checked').count(),2);
    await page.selectOption('#monday','2027-03-22');
    assert.equal(await page.locator('#days .include:checked').count(),0);
    assert.ok(await page.isDisabled('#review'));
    await page.check(tick('lock-in-song'));
    await click('#review');
    assert.equal(await page.locator('#summary .booking').count(),1);
    assert.match(await page.innerText('#summary'),/Manual test/);
    await click('#edit');
    // A weekend game can become ready without changing the client.
    botReady=['box'];
    await click('#refresh');
    await page.locator('#readyNote').filter({hasText:'A new draft'}).waitFor();
    await page.selectOption('#monday','2027-03-29');
    assert.equal(await page.locator('#days .include:checked').count(),1);
    assert.ok(await page.isChecked(tick('box')));
    assert.doesNotMatch(await page.innerText('#days [data-game="box"] summary'),/Manual test/);
    for(const invalid of [['box','unsupported'],[],['box','box']]){
      botReady=invalid;
      await click('#refresh');
      await page.locator('#readyNote').filter({hasText:invalid.length?'Couldn’t check':'No games are Bot Ready'}).waitFor();
      assert.equal(await page.locator('#days .include:checked').count(),0);
    }
    botReady=verified;
    await click('#refresh');
    await page.locator('#readyNote').filter({hasText:'A new draft'}).waitFor();
    await page.selectOption('#monday','2027-03-22');
    await click('#review');
    assert.equal(await page.locator('#summary .booking').count(),5);
    assert.doesNotMatch(await page.innerText('#summary'),/Showdown Saturday|Mystery Box/);
    await click('#edit');
    for(const game of ['showdown','box'])await page.check(tick(game));
    await click('#generate');
    await page.locator('#count').filter({hasText:'5 of 7 selected'}).waitFor();
    for(const game of ['showdown','box'])await page.check(tick(game));
    const sunday='#days [data-game="box"] .start';
    assert.equal(await page.inputValue(sunday),'18:45');
    assert.match(await page.innerText('#paceNote'),/fixed start time/);
    await page.fill(sunday,'01:30');
    assert.ok(await page.isDisabled('#review'),'Missing UK clock-change hour should be blocked');
    for(const [value,disabled] of [['11:59',true],['12:00',false],['23:26',true],['23:25',false]]){
      await page.fill(sunday,value);
      assert.equal(await page.isDisabled('#review'),disabled,value);
    }
    await page.fill(sunday,'12:00');
    await click('#review');
    assert.equal(await page.locator('#summary .booking').filter({hasText:'Manual test'}).count(),2);
    assert.match(await page.innerText('#summary'),/12:00[\s\S]*10:00 UK · Artwork, description and start time/);
    assert.equal(await page.locator('#summary .booking').filter({hasText:'10:00 UK'}).count(),7);
    await click('#edit');
    await page.fill(sunday,'20:30');
    await page.check('#allDay');
    await click('#review');
    const summary=await page.innerText('#summary');
    assert.match(summary,/All day · Reveal 20:00/);
    assert.match(summary,/Named vote · Poll closes 18:51/);
    assert.equal(await page.locator('#summary .booking').filter({hasText:'10:00 UK'}).count(),1,'Only the short poll gets a morning announcement');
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
    assert.match(await page.innerText('#rounds'),/Named vote · Poll closes 18:51/);
    assert.match(await page.locator('#rounds .booking').last().innerText(),/All day · Reveal 20:00/);
    assert.doesNotMatch(await page.innerText('#rounds'),/Hidden solution/);
    await fits();

    await page.goto(base+'bot-lock-in.html');
    await page.locator('#rounds').filter({hasText:'Named poll · Closes 18:51'}).waitFor();
    assert.doesNotMatch(await page.innerText('#rounds'),/anonymous poll/i);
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
    assert.match(await page.innerText('body'),/Showdown polls show each voter’s name and choice in Telegram/);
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
    assert.equal(await page.innerText('h1'),'Morning Glory');
    assert.match(await page.innerText('#message'),/MORNING GLORY/);
    assert.equal(await page.inputValue('#release'),'07:00');
    assert.equal(await page.inputValue('#hintTime'),'08:30');
    assert.equal(await page.inputValue('#close'),'10:00');
    await page.fill('#answer','Hidden solution');
    await page.fill('#close','06:00');
    await click('#review');
    await status('reveal must come last');
    assert.equal(calls('saveDraft').length,0);
    await page.fill('#close','10:00');
    await page.fill('#release','06:59');
    assert.match(await page.innerText('#timingIssue'),/07:00 and 10:00 UK/);
    await click('#review');
    await status('07:00 and 10:00 UK');
    assert.ok(await page.isHidden('#confirm'));
    assert.equal(calls('saveDraft').length,0);
    await page.fill('#release','07:00');
    assert.ok(await page.isHidden('#timingIssue'));
    assert.doesNotMatch(await page.innerText('aside'),/Hidden solution/);
    await click('#review');
    assert.ok(await page.isDisabled('#save'));
    await page.check('#approved');
    await click('#save');
    await status('Scheduled games are unchanged');
    assert.equal(calls('saveDraft').length,1);
    assert.equal(calls('approve').length,0);
    assert.equal(await page.inputValue('#answer'),'Hidden solution');
    assert.ok(await page.isDisabled('#review'));
    await page.fill('#close','10:01');
    await click('#reviewSchedule');
    await status('07:00 and 10:00 UK');
    assert.ok(await page.isHidden('#confirm'));
    assert.equal(calls('approve').length,0);
    await page.fill('#close','10:00');
    await click('#extras summary');
    await page.fill('#hint','Test hint');
    await page.fill('#hintTime','10:00');
    await click('#reviewSchedule');
    await status('reveal must come last');
    assert.ok(await page.isHidden('#confirm'));
    page.once('dialog',d=>d.accept());
    await click('#clear');
    assert.equal(await page.inputValue('#release'),'07:00');
    await page.fill('#first','2027-03-28');
    await page.fill('#question','A clock change');
    await page.fill('#answer','Secret');
    await page.fill('#release','01:30');
    await click('#reviewSchedule');
    await status('Avoid missing or repeated hours');
    page.once('dialog',d=>d.accept());
    await click('#clear');

    // A saved draft sits immediately after the existing run of approved games.
    await page.clock.setFixedTime(new Date('2026-12-23T22:00:00Z'));
    teasers.clear();
    const draft={date:'2026-12-28',enabled:false,approved:true,revision:4,question:'Saved question',
      answer:'Private answer',variants:['Alt'],hints:['Saved hint'],hintTimes:['09:05'],
      release:'08:05',close:'09:35',suspense:false,difficulty:'medium'};
    for(let day=24;day<=27;day++){
      const date='2026-12-'+day;
      teasers.set(date,{...draft,date,enabled:true,close:'19:35',question:'Locked question '+day});
    }
    teasers.set(draft.date,draft);
    await page.reload();
    await page.waitForSelector('#question');
    assert.equal(await page.inputValue('#first'),'2026-12-28');
    assert.equal(await page.inputValue('#question'),draft.question);
    assert.equal(await page.inputValue('#hintTime'),'09:05');
    assert.match(await page.innerText('#state'),/medium/);
    assert.doesNotMatch(await page.innerText('aside'),/Private answer/);
    await fits();
    await page.fill('#first','2026-12-27');
    assert.ok(await page.isHidden('#editor'));
    assert.ok(await page.isHidden('#replace'));
    assert.match(await page.innerText('#timeline'),/19:35/,'Show actual locked times from older schedules');
    assert.ok(await page.isHidden('#timingIssue'));
    const day=n=>click('#days button:nth-child('+n+')');
    await day(3);
    await page.fill('#question','Saved QUESTION?!');
    await page.fill('#answer','My answer');
    await page.fill('#release','08:45');
    assert.match(await page.innerText('#duplicate'),/also on Monday/);
    await click('#reviewSchedule');
    await status('also on Monday');
    assert.equal(calls('approve').length,0);
    await page.fill('#question','My question');
    await page.selectOption('#difficulty','hard');
    teaserError='empty';
    await click('#generate');
    await status('aren’t enough new questions');
    assert.equal(await page.inputValue('#question'),'My question');
    teaserError='';
    await click('#generate');
    await status('4 suggestions ready');
    const generated=calls('generate').at(-1);
    assert.deepEqual(generated.dates,['2026-12-30','2026-12-31','2027-01-01','2027-01-02']);
    assert.equal(generated.difficulty,'hard');
    assert.ok(generated.exclude.includes('My question')&&generated.exclude.includes('Saved question'));
    assert.equal(await page.inputValue('#release'),'07:00');
    assert.equal(await page.inputValue('#hintTime'),'08:30');
    assert.equal(await page.inputValue('#close'),'10:00');
    assert.match(await page.innerText('#state'),/hard/);
    const suggested=await page.inputValue('#question');
    assert.ok(await page.isDisabled('#generate'));
    assert.equal(calls('saveDraft').length,1,'Generation must not save');
    assert.equal(calls('approve').length,0);
    await day(3);
    assert.equal(await page.inputValue('#question'),'My question');
    page.once('dialog',d=>d.dismiss());
    await click('#replace');
    assert.equal(calls('generate').length,2);
    assert.equal(await page.inputValue('#question'),'My question');
    await page.selectOption('#difficulty','mixed');
    page.once('dialog',d=>d.accept());
    await click('#replace');
    await status('1 suggestion ready');
    const replacement=calls('generate').at(-1);
    assert.deepEqual(replacement.dates,['2026-12-29']);
    assert.equal(replacement.difficulty,'mixed');
    assert.ok(replacement.exclude.includes(suggested));
    assert.equal(await page.inputValue('#release'),'08:45');
    assert.equal(await page.inputValue('#hintTime'),'09:22','Fit a new hint inside the edited morning');
    await page.fill('#answer','Edited answer');
    await click('#review');
    assert.equal(await page.locator('#summary article').count(),5);
    assert.doesNotMatch(await page.innerText('#summary'),/Saved question|Locked question/);
    await page.check('#approved');
    await click('#save');
    await status('5 drafts saved');
    assert.equal(calls('approve').length,0);
    assert.equal(calls('saveDraft').length,2);
    assert.match(await page.innerText('#state'),/easy/);
    await page.reload();
    await page.waitForSelector('#question');
    await day(2);
    assert.equal(await page.inputValue('#answer'),'Edited answer');
    await click('#reviewSchedule');
    assert.equal(await page.locator('#summary article').count(),6);
    assert.match(await page.innerText('#summary'),/09:05 · Hint · Saved hint/);
    assert.match(await page.innerText('#summary'),/09:35 · Reveal · Private answer/);
    assert.match(await page.innerText('#summary'),/Edited answer/);
    assert.equal(await page.innerText('#save'),'Schedule in Games Test');
    assert.ok(await page.isDisabled('#save'));
    await page.check('#approved');
    await click('#back');
    assert.equal(calls('approve').length,0);
    await click('#reviewSchedule');
    assert.ok(await page.isDisabled('#save'),'Each schedule review needs a fresh confirmation');
    teaserError='duplicate';
    await page.check('#approved');
    await click('#save');
    await page.locator('#notice').filter({hasText:'used before'}).waitFor();
    assert.ok(await page.isDisabled('#save'));
    await click('#back');
    teaserError='';
    await click('#reviewSchedule');
    await page.check('#approved');
    await click('#save');
    await status('6 teasers scheduled in Pineapple Games Test');
    const approved=calls('approve').at(-1).entries;
    assert.deepEqual(approved.map(e=>e.revision),[5,2,2,2,2,2]);
    assert.deepEqual(approved.map(e=>e.date),['2026-12-28','2026-12-29',...generated.dates]);
    assert.ok(approved.every(e=>e.approved&&!('difficulty' in e)&&!('enabled' in e)));
    assert.ok(approved.every(e=>e.release>='07:00'&&e.close<='10:00'&&e.release<e.close&&
      e.hintTimes.every(time=>time>e.release&&time<e.close)));
    assert.equal(approved[0].suspense,false);
    assert.deepEqual(approved[0].variants,['Alt']);
    assert.ok(await page.isHidden('#editor'));
    assert.doesNotMatch(await page.innerText('main'),/Edited answer|Private answer/);
    await fits();

    // A mismatched receipt leaves the outcome unknown. No automatic second write.
    await page.reload();
    await page.waitForSelector('#question');
    assert.equal(await page.inputValue('#first'),'2027-01-03');
    await click('#generate');
    await status('7 suggestions ready');
    await click('#reviewSchedule');
    await page.check('#approved');
    badReceipt=true;
    await click('#save');
    await page.locator('#notice').filter({hasText:'Couldn’t confirm'}).waitFor();
    await click('#back');
    assert.ok(await page.isDisabled('#reviewSchedule'));
    assert.equal(calls('approve').length,3);
    assert.deepEqual(errors,[]);
    console.log('Offline weekly, standalone, early reveal and teaser generation, draft and approval checks passed at '+width+'px');
  } finally {await ctx.close();}
}
module.exports=(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{for(const width of [390,1280])await check(browser,width);}
  finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
