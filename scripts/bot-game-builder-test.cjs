// Run the real builder, selection handoff and session adapter with all HTTP
// intercepted, no external calls, credentials or real game data.
const {chromium}=require('playwright');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const origin='https://thepineapplelounge.co.uk';
const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'apikey,authorization,content-type',
 'Access-Control-Allow-Methods':'POST, OPTIONS'};
const fixture=(name,i)=>({id:name+i,question:name+' question '+i+'?',answer:'Answer '+i,revision:1,category:'Samples',difficulty:'easy',
 stage:'approved',usage:'unused',day:null,engines:[],variants:[],hint:''});
const library=Array.from({length:16},(_,i)=>fixture('Test',i+1));
(async()=>{
 const browser=await chromium.launch(),errors=[];
 try{
  for(const width of [320,390,1280]){
   const p=await browser.newPage({viewport:{width,height:860}});
   const data=[],assigns=[],runner=[];
   let id=0,block=false,playing=false;
   p.setDefaultTimeout(5500);
   p.on('pageerror',e=>errors.push(e.message));
   p.on('dialog',d=>d.accept());
   await p.addInitScript(()=>localStorage.setItem('pineapple.community.auth.v1',JSON.stringify({refreshToken:'test-session'})));
   await p.route('**/*',route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname;
    const send=(body,status=200)=>route.fulfill({status,headers:cors,json:body});
    const rows=rows=>send({ok:true,rows});
    if(url.origin===origin){
     const file=path.slice(1);
     if(file==='favicon.ico')return route.fulfill({status:204});
     if(!/^[a-z-]+\.(html|css|js|mjs)$/.test(file)||!fs.existsSync(file)){errors.push('unexpected asset '+file);return route.abort();}
     return route.fulfill({body:fs.readFileSync(file),contentType:(file.endsWith('.html')?'text/html':file.endsWith('.css')?'text/css':'text/javascript')+'; charset=utf-8'});
    }
    if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
    if(path==='/auth/v1/token')return send({refresh_token:'test-session',access_token:'test-access'});
    if(req.headers().authorization!=='Bearer test-access'){errors.push('Missing auth');return route.abort();}
    if(block)return send({},403);
    const body=req.postDataJSON(),args=body.p;
    if(path.endsWith('/pineapple-calendar-owner')&&body.op==='questions'&&body.request.action==='list')return rows(library);
    if(path.endsWith('/pine_question_bank_v1')&&args.action==='list')return rows([fixture('Quick',1)]);
    if(path.endsWith('/pine_question_content_v1')&&args.action==='list')return rows([fixture('Saved',1)]);
    if(path.endsWith('/pine_mixed_library_v1')){
     if(args.action==='polls')return rows([{...fixture('Poll',1),options:['A','B'],answer:'B'}]);
     if(args.action==='catalogue')return rows([{id:'example',name:'Existing game'}]);
     if(args.action==='assign'){assigns.push(args);return send({ok:true,added:3,skipped:0});}
     if(args.action==='list')return rows(data);
     if(args.action==='save'){
      const g=args.game;
      if(g.title==='Conflict')return send({ok:false,error:'conflict'});
      const item={...g,archived:false,id:g.id||'saved'+(++id),revision:g.revision+1};
      if(!g.id)data.unshift(item);else data[data.findIndex(x=>x.id===g.id)]=item;
      return send({ok:true,rows:data,id:item.id});
     }
     if(['archive','restore'].includes(args.action)){
      const game=data.find(g=>g.id===args.id);game.archived=args.action==='archive';game.revision++;
      return send({ok:true,rows:data,id:game.id});
     }
    }
    if(path.endsWith('/pine_mixed_game_v1')){
     if(args.action!=='status'){runner.push(args);playing=args.action==='start';}
     return send({ok:true,active:playing,phase:playing?'waiting':'idle',round:1,count:3,due:null,run:'test-run',title:'My game'});
    }
    errors.push('unexpected endpoint '+path);return route.abort();
   });
   const at=id=>p.locator('#'+id),click=id=>at(id).click(),fill=(id,v)=>at(id).fill(v),choose=(id,v)=>at(id).selectOption(v);
   const closed=()=>at('sheet').waitFor({state:'hidden'}),submit=async()=>{await click('submit');await closed();};
   const checkLayout=async()=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1&&
     [...document.querySelectorAll('dialog[open]')].every(x=>x.scrollWidth<=x.clientWidth+1)),'Layout at '+width);
   const ready=()=>p.waitForFunction(()=>document.getElementById('state').textContent==='Saved'&&!document.getElementById('work').inert);
   await p.goto(origin+'/bot-question-library.html');await at('workspace').waitFor();
   for(const item of (await p.locator('.question input').all()).slice(0,3))await item.check();
   await click('buildGame');await at('roundEditor').waitFor();
   assert.equal(await at('question').inputValue(),'Test question 1?');
   assert.equal(await p.evaluate(()=>sessionStorage.getItem('pineapple.builder.selection.v1')),null);
   assert.ok(!p.url().includes('Answer'));await checkLayout();
   await fill('title','My game');
   await choose('format','poll');assert.equal(await at('option0').inputValue(),'Answer 1');
   await fill('option1','Another choice');await fill('seconds','30');await checkLayout();
   await choose('format','open');assert.equal(await at('answer').inputValue(),'Answer 1');
   await choose('format','poll');assert.equal(await at('option1').inputValue(),'Another choice');
   await click('next');await choose('format','true-false');await fill('question','One plus one is two.');await choose('truth','True');
   await click('down');assert.equal(await at('roundNumber').innerText(),'Round 3 of 3');
   await click('saveTemplate');await fill('templateName','Reusable three');await submit();
   assert.equal(data.length,1);assert.equal(data[0].kind,'template');
   assert.ok(data[0].rounds.every(r=>!r.question&&!r.answer&&!r.options.length));
   assert.deepEqual(data[0].rounds.map(r=>r.type),['poll','open','true-false']);
   await click('save');await ready();
   assert.equal(data[0].rounds[0].answer,'Answer 1');assert.equal(data[0].rounds[0].seconds,30);
   assert.equal(data[0].rounds[1].question,'Test question 3?');assert.equal(library[1].question,'Test question 2?');
   assert.ok(data[0].rounds.every(r=>!('memory' in r)));
   await click('previewGame');await p.locator('.mh-exit').click();
   await click('play');await p.locator('.mh-exit').click();
   await click('assignGame');await choose('destination','example');await submit();
   assert.deepEqual(assigns,[{action:'assign',id:data[0].id,revision:1,gameId:'example'}]);
   await click('newGame');await checkLayout();
   await at('myPresets').getByText('Reusable three').click();
   assert.equal(await at('seconds').inputValue(),'30');assert.equal(await at('question').inputValue(),'');
   await click('pick');await p.locator('.choice input').first().check();await choose('bank','quickie');
   await p.getByText('Quick question 1?',{exact:false}).waitFor();await p.locator('#sheetBody .choice input').first().check();
   await checkLayout();await submit();assert.equal(await at('question').inputValue(),'Test question 1?');
   await click('next');assert.equal(await at('question').inputValue(),'Quick question 1?');
   await click('swap');await choose('bank','polls');await p.getByText('Poll question 1?',{exact:false}).waitFor();
   await p.locator('#sheetBody .choice input').first().check();await submit();
   assert.equal(await at('format').inputValue(),'poll');assert.ok(await at('correct1').isChecked());
   await click('opinion');await click('batch');await fill('allSeconds','90');await submit();
   assert.equal(await at('seconds').inputValue(),'90');
   await click('newGame');await at('presetGrid').getByText('Big Quiz').click();
   assert.equal(await p.locator('.roundLine').count(),15);await click('add');
   assert.equal(await p.locator('.roundLine').count(),16);await click('remove');
   await click('saved');await at('sheetBody').getByRole('button',{name:'Open',exact:true}).click();
   await choose('mode','bot');await click('save');await ready();
   await click('play');await click('submit');await at('sheetError').waitFor();
   assert.equal(runner.length,0);
   await click('confirmTest');await submit();await at('stop').waitFor();
   assert.deepEqual(runner,[{action:'start',id:data[0].id,revision:2,confirm:'games-test'}]);
   await click('stop');await submit();assert.deepEqual(runner[1],{action:'stop',run:'test-run'});
   await fill('title','Conflict');await click('save');await p.getByText(/changed since you opened/).waitFor();
   block=true;await click('reload');await at('signIn').waitFor();assert.equal(await at('question').inputValue(),'');
   assert.equal(await p.locator('.roundLine').count(),0);
   await p.close();console.log('Mixed game builder passed at '+width+'px');
  }
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
