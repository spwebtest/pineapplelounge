// Offline browser regression. Only synthetic events, in-memory assets and mock bookings.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
const base=path.basename(__dirname)==='scripts'?path.resolve(__dirname,'..'):path.join(__dirname,'site');
const read=name=>fs.readFileSync(path.join(
  path.basename(__dirname)!=='scripts'&&name.startsWith('club-preview.')?__dirname:base,name),'utf8');
const origin='https://clubs.invalid';
const week='2026-12-28', time='2026-12-28T09:15';
const names={cjs:'CJ’s',afterdark:'Afterdark',ecclesia:'Ecclesia'};
const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const links={pineLabel:'🍍 More at the Lounge',pineUrl:'https://lounge.example/diary'};
for(const [topic,name] of Object.entries(names)){
  links[topic+'Label']='🌐 Book with '+name;
  links[topic+'Url']='https://'+topic+'.example/visit?day=Monday&mode=events';
}
const event=(n,club,title,event_date,extra={})=>({
  id:uid(n),club,title,event_date,event_time:'19:00:00',category:'Club Events',approval_status:'Approved',...extra
});
const booking={
  status:'queued',due:'2026-12-28T09:00:00Z',attached:false,ref:uid(99),
  poll:{question:'Already booked for this week?',options:['Tuesday','Saturday','Still deciding','Neither'],multiple_answers:true,anonymous:false}
};
const fixture={
  week,range_start:week,range_end:'2027-01-28',links,clock_active:true,
  clubs:[
    {topic:'cjs',version:'a'.repeat(64),blocked:false,booking,events:[
      event(1,"CJ's",'Tuesday','2026-12-29'),
      event(2,"CJ's",'Saturday','2027-01-02'),
      event(3,"CJ's",'Later in January','2027-01-17')
    ]},
    {topic:'afterdark',version:'b'.repeat(64),blocked:false,booking:null,events:[
      event(4,'Independent','Pre-drinks','2026-12-30',{category:'Community Socials',event_time:'17:00:00',associated_club:'afterdark'}),
      event(5,'Afterdark','Club night','2026-12-30'),
      event(6,'Afterdark','Later in January','2027-01-17')
    ]},
    {topic:'ecclesia',version:'c'.repeat(64),blocked:false,booking:null,events:[
      event(7,'Ecclesia','Thursday gathering','2026-12-31')
    ]}
  ]
};

async function run(browser,width){
  const context=await browser.newContext({viewport:{width,height:890},offline:true,serviceWorkers:'block',timezoneId:'America/Los_Angeles'});
  try{
    const page=await context.newPage(),errors=[],unexpected=[];
    page.setDefaultTimeout(5500);
    page.on('pageerror',e=>errors.push(e.message));
    const css=[...read('attendance-weekly-test.html').matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map(m=>m[1]).join('\n');
    const shell='<!doctype html><html lang="en-GB" data-pine-management="workspace"><meta charset="utf-8">'+
      '<meta name="viewport" content="width=device-width, initial-scale=1">'+
      '<link rel="stylesheet" href="/pineapple-management.css"><style>'+css+'</style>'+
      '<link rel="stylesheet" href="/club-preview.css"><main class="compact-tool poll-tool"><section><details open id="attendance"><summary>Weekly attendance</summary>'+
      '<div id="clubRoot"></div></details></section></main><script src="/weekly-event-lists.js"></script></html>';
    const assets=new Map([['/',[shell,'text/html']],['/pineapple-management.css',[read('pineapple-management.css'),'text/css']],
      ['/club-preview.css',[read('club-preview.css'),'text/css']],
      ['/weekly-event-lists.js',[read('weekly-event-lists.js'),'text/javascript']],
      ['/club-preview.mjs',[read('club-preview.mjs'),'text/javascript']]]);
    await context.route('**/*',route=>{
      const u=new URL(route.request().url()),asset=assets.get(u.pathname);
      if(u.origin!==origin||!asset||route.request().method()!=='GET'){
        unexpected.push(u.pathname);
        return route.abort();
      }
      return route.fulfill({body:asset[0],contentType:asset[1]+'; charset=utf-8'});
    });
    await page.clock.setFixedTime(new Date('2026-12-27T12:00:00Z'));
    await page.goto(origin+'/');
    const render=async(data=fixture)=>page.evaluate(async({week,data})=>{
      const {showClubWeek}=await import('/club-preview.mjs');
      const root=document.getElementById('clubRoot');
      root.replaceChildren();
      const state=window.fixture={calls:[],prompts:[],confirm:false,fresh:true,refreshes:0};
      window.confirm=question=>{state.prompts.push(question);return state.confirm};
      await showClubWeek({
        root,week,data,current:()=>state.fresh,refresh:async()=>{state.refreshes++},
        formatQuestion:q=>'Fixture · '+q,
        request:async(action,payload)=>{
          state.calls.push({action,payload:structuredClone(payload)});
          if(state.reject)throw Error('Offline fixture');
          const ref=data.clubs.find(c=>c.topic===payload.topic)?.booking;
          return {status:ref?'attached':'queued',scheduled_at:ref?.due??new Date(payload.local_time+'Z').toISOString()};
        }
      });
      await Promise.all([...root.querySelectorAll('img')].map(img=>img.decode()));
    },{week,data});
    const calls=()=>page.evaluate(()=>window.fixture.calls.length);
    const card=topic=>page.locator('article.cw-card[data-topic="'+topic+'"]');
    const disabled=async el=>!(await el.count())||await el.isDisabled();
    const fit=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Weekly club preview overflows '+width+'px');
    await render();
    await fit();
    for(const [topic,title] of Object.entries(names)){
      const c=card(topic);
      assert.ok((await c.locator('h3').first().innerText()).replaceAll("'","’").includes(title));
      assert.ok(await c.locator('.cw-posters img').evaluateAll(images=>images.length===1&&images.every(i=>i.naturalWidth>0)));
      assert.deepEqual(await c.locator('h4').allTextContents(),['1 · What’s On','2 · Useful links','3 · Who’s Going?']);
      const a=c.locator('.cw-links a');
      assert.deepEqual(await a.allTextContents(),[links.pineLabel,links[topic+'Label']]);
      assert.deepEqual(await a.evaluateAll(xs=>xs.map(x=>x.href)),[links.pineUrl,links[topic+'Url']]);
      assert.doesNotMatch(await c.locator('.cw-links').innerText(),/Later in January|Thursday gathering|Club night/);
      assert.equal(await c.locator('input.cw-approve').isChecked(),false);
      assert.ok(await c.locator('button.cw-book').isDisabled());
      assert.equal(await c.locator('p.cw-result[role=status]').count(),1);
      assert.equal(await c.locator('.cw-time[type=datetime-local]').count(),topic==='cjs'?0:1);
    }
    const booked=card('cjs'),after=card('afterdark'),single=card('ecclesia');
    for(const field of ['.cw-question','.cw-options']){
      const el=booked.locator(field);
      assert.equal(await el.isEditable(),false);
      assert.equal(await el.inputValue(),field==='.cw-question'?booking.poll.question:booking.poll.options.join('\n'));
    }
    const choices=async c=>(await c.locator('textarea.cw-options').inputValue()).split('\n').map(t=>t.trim()).filter(Boolean);
    assert.deepEqual(await choices(after),['Pre-drinks only','Club only','Both','Still deciding','Can’t make it']);
    assert.doesNotMatch((await choices(single)).join('\n'),/Pre-drinks|Club only|Later in January/);
    assert.match(await single.locator('.cw-question').inputValue(),/^Fixture · /);
    assert.equal(await calls(),0,'Rendering must never queue a post');
    await single.locator('.cw-time').fill('2026-12-31T19:01');
    assert.ok(await single.locator('.cw-approve').isDisabled(),'Do not schedule after the first event');
    await single.locator('.cw-time').fill(time);
    assert.ok(await single.locator('.cw-approve').isEnabled());
    for(const topic of ['afterdark','ecclesia','cjs']){
      const c=card(topic);
      const approved=c.locator('input.cw-approve'),button=c.locator('button.cw-book'),q=c.locator('textarea.cw-question');
      const n=await calls();
      if(topic!=='cjs'){
        await c.locator('.cw-time').fill(time);
        await approved.check();
        await q.fill('Who is coming to '+names[topic]+'?');
        assert.equal(await approved.isChecked(),false,'An edit should clear approval');
        assert.ok(await button.isDisabled());
      }
      const poll={question:await q.inputValue(),options:await choices(c),multiple_answers:topic==='cjs',anonymous:false};
      await approved.check();
      assert.equal(await calls(),n);
      assert.ok(await button.isEnabled());
      await page.evaluate(()=>{window.fixture.confirm=false});
      await button.click();
      assert.equal(await calls(),n,'Cancelling the confirmation must not book anything');
      const prompt=await page.evaluate(()=>window.fixture.prompts.at(-1));
      assert.match(prompt,/TEST/);
      assert.ok(prompt.includes(names[topic])&&prompt.includes(topic==='cjs'?'09:00':'09:15'));
      await page.evaluate(()=>{window.fixture.confirm=true});
      if(!await approved.isChecked())await approved.check();
      await button.click();
      await page.waitForFunction(n=>window.fixture.calls.length>n,n);
      assert.equal(await calls(),n+1);
      const {action,payload}=await page.evaluate(i=>window.fixture.calls[i],n);
      assert.equal(action,'book_club_week');
      const {images,...fields}=payload;
      const source=fixture.clubs.find(row=>row.topic===topic);
      assert.deepEqual(fields,{topic,week,version:source.version,ref:source.booking?.ref??null,poll,local_time:source.booking?null:time});
      assert.equal(images.length,1);
      for(const image of images){
        const bytes=Buffer.from(image,'base64');
        assert.ok(bytes.length>24&&image===bytes.toString('base64'),'Expected bare base64 image data');
        assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
      }
      assert.ok(await disabled(button),'A successful booking must not be bookable twice');
      assert.match(await c.locator('.cw-result').textContent(),topic==='cjs'?/existing poll/:/scheduled/i);
      await fit();
    }
    const next=structuredClone(fixture);
    next.clubs[0].booking.attached=true;
    next.clubs[1].blocked=true;
    next.clubs[2].events=[];
    next.links.pineLabel='Updated Lounge wording';
    next.links.cjsUrl='https://booking.example/updated';
    await render(next);
    assert.ok(await disabled(booked.locator('.cw-book')));
    assert.ok(await disabled(after.locator('.cw-book')));
    assert.ok(await booked.locator('.cw-approve').isDisabled());
    assert.ok(await after.locator('.cw-approve').isDisabled());
    assert.ok(await single.locator('.cw-skipped').isVisible());
    assert.ok(await disabled(single.locator('.cw-book')));
    assert.equal(await calls(),0);
    await fit();
    await render({...fixture,links:next.links});
    assert.equal(await booked.locator('.cw-links a').first().textContent(),next.links.pineLabel);
    assert.equal(await booked.locator('.cw-links a').last().getAttribute('href'),next.links.cjsUrl);
    assert.equal(await calls(),0);
    // A stale preview and an ambiguous response must never trigger blind retries.
    await booked.locator('.cw-approve').check();
    await page.evaluate(()=>{window.fixture.confirm=true;window.fixture.fresh=false});
    await booked.locator('.cw-book').click();
    assert.equal(await calls(),0);
    await page.evaluate(()=>{window.fixture.fresh=true;window.fixture.reject=true});
    await booked.locator('.cw-approve').check();
    await booked.locator('.cw-book').click();
    assert.match(await booked.locator('.cw-result').innerText(),/unconfirmed/i);
    assert.ok(await booked.locator('.cw-book').isDisabled());
    assert.equal(await calls(),1);
    await render({...fixture,clock_active:false});
    for(const topic of Object.keys(names))assert.ok(await card(topic).locator('.cw-approve').isDisabled());
    assert.equal(await calls(),0);
    assert.deepEqual(errors,[]);
    assert.deepEqual(unexpected,[]);
    console.log(width+'px · all three previews, saved links, consent, mock booking and duplicate guards passed.');
  }finally{await context.close()}
}
(async()=>{
  const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});
  try{for(const width of [320,390,1280])await run(browser,width)}
  finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
