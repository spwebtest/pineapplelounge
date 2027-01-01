// A local route handles every browser request including the actual owner session
// transport. No credentials, real data, storage or Telegram destination needed.
const {chromium}=require('playwright');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const origin='https://thepineapplelounge.co.uk';
const key='pineapple.community.auth.v1';
const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'apikey,authorization,content-type',
 'Access-Control-Allow-Methods':'POST, OPTIONS'};
const question=(name,i)=>({id:name+i,revision:1,question:name+' sample '+i+'?',answer:'A'+i,category:'Example',
 difficulty:'medium',variants:['Example '+i],hint:'Clue',engines:[],stage:'approved',usage:'unused',day:null});
(async()=>{
 const browser=await chromium.launch(),errors=[];
 try{
  for(const width of [320,390,1280]){
   const p=await browser.newPage({viewport:{width,height:844}});
   const data={teaser:Array.from({length:26},(_,i)=>question('Morning',i)),quickie:[0,1,2].map(i=>question('Quick',i)),content:[question('Saved',0)]};
   Object.assign(data.teaser[1],{usage:'scheduled',day:'2030-01-03'});
   Object.assign(data.teaser[2],{usage:'used',day:'2030-01-02'});
   data.teaser[3].stage='draft';
   data.teaser[0].question='Test <img src=x> & sample';
   let denied=false,offline='',writes=0;
   p.setDefaultTimeout(6000);
   p.on('pageerror',e=>errors.push(e.message));
   p.on('dialog',d=>d.accept());
   await p.addInitScript(key=>localStorage.setItem(key,JSON.stringify({refreshToken:'test-session'})),key);
   await p.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url());
    const json=(x,status=200)=>route.fulfill({status,headers:cors,json:x});
    if(u.origin===origin){
     const file=u.pathname.slice(1);
     if(file==='favicon.ico')return route.fulfill({status:204});
     if(!/^[a-z-]+\.(html|css|js|mjs)$/.test(file)||!fs.existsSync(file)){
      errors.push('unexpected asset '+file);return route.abort();
     }
     return route.fulfill({body:fs.readFileSync(file),contentType:(file.endsWith('.html')?'text/html':file.endsWith('.css')?'text/css':'text/javascript')+'; charset=utf-8'});
    }
    if(req.method()==='OPTIONS')return route.fulfill({headers:cors,status:204});
    if(u.pathname==='/auth/v1/token')return json({refresh_token:'test-session',access_token:'test-access'});
    const bank={'/rest/v1/rpc/pine_question_bank_v1':'quickie','/rest/v1/rpc/pine_question_content_v1':'content',
     '/functions/v1/pineapple-calendar-owner':'teaser'}[u.pathname];
    const body=req.postDataJSON();
    if(!bank||req.headers().authorization!=='Bearer test-access'||(bank==='teaser'&&body.op!=='questions')){
     errors.push('Unexpected API request');return route.abort();
    }
    if(denied)return json({},403);
    if(offline===bank)return json({},503);
    const request=bank==='teaser'?body.request:body.p;
    const rows=data[bank];
    if(request.action==='list')return json({ok:true,rows});
    writes++;
    if(bank==='content'&&['assign','remove'].includes(request.action)){
     for(const item of request.rows){
      let row=rows.find(q=>q.question===item.question);
      if(!row)rows.push(row={...item,id:'copy'+rows.length,stage:'draft',usage:'unused',engines:[]});
      if(request.action==='remove')row.engines=[];
      else if(request.engine!=='unassigned-content')row.engines=[request.engine];
     }
     return json({ok:true,[request.action==='assign'?'added':'removed']:1,skipped:0});
    }
    if(request.action!=='save'){errors.push('Unsupported action');return route.abort();}
    for(const x of request.rows){
     if(x.question==='Stale?')return json({ok:false,error:'conflict',row:1});
     if(x.id)Object.assign(rows.find(y=>y.id===x.id),x,{revision:x.revision+1});
     else rows.push({...x,id:'new'+rows.length,revision:1,usage:'unused'});
    }
    return json({ok:true,rows});
   });
   const get=id=>p.locator('#'+id),click=id=>get(id).click(),close=()=>get('panel').waitFor({state:'hidden'});
   const layout=async()=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1&&
     [...document.querySelectorAll('dialog[open]')].every(x=>x.scrollWidth<=x.clientWidth+1)),'width '+width);
   const checkFirst=()=>p.locator('.question input').first().check();
   const tab=bank=>p.locator('[data-bank="'+bank+'"]').click();
   const submit=async()=>{await click('submit');await close();};
   await p.goto(origin+'/bot-question-library.html');
   await get('workspace').waitFor();
   assert.equal(await get('resultCount').textContent(),'26 of 26 questions');
   assert.equal(await p.locator('#results img').count(),0);await layout();
   await click('reveal');assert.equal(await p.locator('#results details[open]').count(),24);
   await checkFirst();await click('next');await checkFirst();
   assert.equal(await get('selected').textContent(),'2 selected');
   await click('prev');await get('usage').selectOption('scheduled');
   await p.locator('.question button').first().click();
   for(const id of ['prompt','level','hint','newStage'])assert.equal(await get(id).isDisabled(),true);
   await layout();await click('close');await click('clear');
   await click('bulk');await layout();
   await get('paste').fill('Hard | Sample import? | Four | Count | 4 / IV | Maths\nSample import|again\nMorning sample 2?|old\nMissing answer|');
   await click('submit');assert.equal(writes,0);
   assert.equal(await p.locator('.review-list .issue').count(),3);await layout();
   await submit();assert.equal(data.teaser.length,27);assert.equal(data.teaser.at(-1).stage,'draft');
   assert.equal(await get('batchOnly').isChecked(),true);assert.equal(await get('resultCount').innerText(),'1 of 27 questions');
   assert.deepEqual(data.teaser.at(-1).variants,['4','IV']);
   await click('all');await click('approve');await submit();assert.equal(data.teaser.at(-1).stage,'approved');
   assert.equal(data.teaser[3].stage,'draft');
   await click('clear');assert.equal(await get('batchOnly').isChecked(),false);await get('search').fill('Maths');await checkFirst();await click('archive');await submit();
   assert.equal(data.teaser.at(-1).stage,'archived');
   await p.locator('.question button').first().click();await get('newStage').selectOption('draft');await submit();
   assert.equal(data.teaser.at(-1).stage,'draft');
   await checkFirst();await click('assign');assert.equal(await p.locator('#pickEngine option').count(),35);
   await get('pickEngine').selectOption('puzzle');await submit();
   assert.equal(await p.locator('.pill.engine').innerText(),'Puzzle');
   await checkFirst();await click('assign');await get('changeEngine').selectOption('remove');await get('pickEngine').selectOption('puzzle');
   await submit();assert.equal(await p.locator('.pill.engine').count(),0);
   await checkFirst();await click('copy');await get('to').selectOption('quickie');await click('submit');await submit();
   assert.equal(await get('bankHeading').textContent(),'Scotty’s Quickie');
   assert.equal(data.quickie.at(-1).stage,'draft');await layout();
   await click('bulk');await get('importFile').setInputFiles({name:'sample.csv',mimeType:'text/csv',buffer:Buffer.from('Question,Answer\n"One, two?",Three')});
   await p.waitForFunction(()=>document.getElementById('paste').value.includes('Three'));
   await click('submit');await submit();assert.equal(data.quickie.at(-1).question,'One, two?');
   assert.equal(await get('batchOnly').isChecked(),true);assert.equal(await get('resultCount').innerText(),'1 of 5 questions');
   await click('all');await click('classify');await get('batchCategory').fill('Counting');await submit();
   assert.equal(data.quickie.at(-1).category,'Counting');
   assert.equal(data.quickie.at(-2).category,'Maths');
   await click('clear');await click('all');await click('archive');await click('submit');
   assert.match(await get('problem').innerText(),/two approved/);await click('close');
   await tab('content');assert.equal(await get('create').isVisible(),false);await checkFirst();await layout();
   await click('host');assert.equal(await get('hostEngine').inputValue(),'quiz');await click('close');
   await tab('teaser');await click('create');await get('prompt').fill('Stale?');await get('answer').fill('Value');await click('submit');
   await get('problem').waitFor();assert.match(await get('problem').innerText(),/Changed elsewhere/);await click('close');
   offline='teaser';await click('refresh');await p.waitForSelector('[data-bank=teaser]:disabled');
   assert.equal(await get('bankHeading').innerText(),'Scotty’s Quickie');
   denied=true;await click('refresh');await get('login').waitFor();assert.equal(await get('workspace').isVisible(),false);
   assert.equal(await get('resultsList').textContent(),'');await p.close();
   console.log('Question library passed at '+width+'px.');
  }
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
