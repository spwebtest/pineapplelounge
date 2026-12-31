// Two isolated browser contexts share a fake owner database. All external requests fail.
const {chromium}=require('playwright');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
(async()=>{
 const {voices}=await import('../personality-voices.mjs');
 const {moods}=await import('../bot-personality.mjs');
 const b=await chromium.launch();
 const origin='https://studio.test/', studio=origin+'bot-personality.html';
 const errors=[];
 function database(){
  const rows=Object.entries(voices).flatMap(([voice,content])=>Object.keys(moods).map(kind=>
   ({voice,kind,revision:0,lines:content[kind]})));
  assert.equal(rows.length,50);
  return {rows,calls:[],writes:0,chat:{enabled:true,voice:'cheeky',match:true,level:7,jokes:true,useLibrary:false,revision:1}};
 }
 async function device(db,width,options={}){
  const p=await b.newPage({viewport:{width,height:850}});
  p.setDefaultTimeout(5000);
  p.on('pageerror',e=>errors.push(e.message));
  await p.exposeFunction('ownerFixture',async request=>{
   db.calls.push(request);
   if(options.guest)return {fail:'signin'};
   if(request.action==='read'){
    assert.deepEqual(request,{action:'read'});
    return {ok:true,rows:db.rows,chat:db.chat};
   }
   if(request.action==='chat'){
    assert.deepEqual(Object.keys(request).sort(),['action','enabled','jokes','level','match','revision','useLibrary','voice']);
    if(options.hold)await options.hold;
    if(options.unavailable)return {fail:'unavailable'};
    if(db.chat.revision!==request.revision)return {conflict:true};
    const {action,...chat}=request;
    db.chat={...chat,revision:chat.revision+1};
    return {ok:true,chat:db.chat};
   }
   assert.deepEqual(Object.keys(request).sort(),['action','kind','lines','revision','voice']);
   assert.equal(request.action,'save');
   if(options.hold)await options.hold;
   if(options.unavailable)return {fail:'unavailable'};
   const row=db.rows.find(r=>r.voice===request.voice&&r.kind===request.kind);
   assert.ok(row);
   if(row.revision!==request.revision)return {conflict:true};
   row.lines=request.lines;row.revision++;db.writes++;
   return {ok:true,row};
  });
  await p.route('**/*',r=>{
   const url=r.request().url();
   if(!url.startsWith(origin)||r.request().method()!=='GET'){errors.push('Unexpected request');return r.abort();}
   const file=new URL(url).pathname.slice(1);
   if(file==='bot-calendar-session.js')return r.fulfill({contentType:'text/javascript',body:`
    import {defaults} from './welcome-kit.mjs';
    export const hubRequest=async()=>[{revision:1,preferences:{}}];
    export const welcomeRequest=async()=>({revision:1,config:defaults()});
    export const lockRequest=async()=>({revision:1,ok:true,lines:{}});
    export const messageTest=async()=>{throw Error('Unexpected test')};
    export async function personalityRequest(p){
     const result=await window.ownerFixture(p);
     if(result.fail)throw Error(result.fail);
     return result;
    }
   `});
   if(!/^[a-z.-]+$/.test(file))return r.abort();
   const mime=file.endsWith('css')?'text/css':file.endsWith('html')?'text/html':'text/javascript';
   return r.fulfill({body:fs.readFileSync(path.resolve(__dirname,'..',file)),contentType:mime+'; charset=utf-8'});
  });
  return p;
 }
 async function library(p){
  if(!await p.locator('#library').evaluate(e=>e.open))await p.click('#library summary');
  await p.waitForSelector('#lines:enabled');
 }
 async function save(p){
  await p.click('#save');
  await p.locator('#notice').filter({hasText:/saved and ready/i}).waitFor();
 }
 try{
  for(const width of [320,390,768,1280]){
   const db=database(),p=await device(db,width);
   const fit=async()=>assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow at '+width);
   const practice=async text=>{await p.fill('#input',text);await p.press('#input','Enter')};
   const scene=()=>p.locator('#conversation').textContent();
   await p.goto(studio);
   await p.waitForSelector('#lines:enabled',{state:'attached'});
   await fit();
   assert.match(await scene(),/piece of fruit/);
   await p.click('#another');assert.doesNotMatch(await scene(),/piece of fruit/);
   await p.selectOption('#via','other');assert.match(await scene(),/No reply/);
   await p.selectOption('#via','mention');
   await p.click('#clear');
   await practice('Any decent jokes?');
   assert.match(await p.textContent('#reason'),/A joke/);
   const firstJoke=await p.locator('#conversation .bot').last().textContent();
   await practice('I didn’t get it');
   assert.match(await p.textContent('#reason'),/The punchline/);
   await practice('One more please');
   assert.match(await p.textContent('#reason'),/A joke/);
   assert.notEqual(await p.locator('#conversation .bot').last().textContent(),firstJoke);
   await p.click('#clear');
   await practice('You are amazing!');assert.match(await p.textContent('#reason'),/Warm reply/);
   await practice('Not funny 😂');assert.match(await p.textContent('#reason'),/Take it seriously/);
   await practice('Sorry');assert.match(await p.textContent('#reason'),/Fresh start/);
   await practice('Please stop replying.');assert.match(await scene(),/No reply/);
   await p.click('#clear');await p.selectOption('#voice','scottish');
   await practice('<img src=x onerror=alert(1)>');
   assert.equal(await p.locator('#conversation img').count(),0);
   assert(!await p.evaluate(()=>JSON.stringify(localStorage).includes('onerror')));
   if(width<801)await p.click('#expand');
   await p.click('#match');assert(await p.locator('#level').isHidden());
   await p.click('#match');
   await p.click('#jumpTest');
   assert.match(await p.textContent('#testState'),/Replies on/);
   assert.equal(await p.inputValue('#testVoice'),'cheeky','Practice never changes test settings');
   assert.equal(await p.isChecked('#testLibrary'),false);
   await p.click('#copyPractice');assert.equal(await p.inputValue('#testVoice'),'scottish');
   await p.click('#testMatch');assert(await p.locator('#testLevel').isHidden());
   await p.click('#testMatch');await p.click('#testLibrary');await fit();
   assert(db.calls.every(r=>r.action==='read'));
   await p.selectOption('#testVoice','cheeky');await p.click('#testLibrary');
   assert(await p.locator('#testSave').isDisabled());
   await library(p);
   await p.fill('#lines','No links https://example.invalid');assert(await p.locator('#save').isDisabled());
   await p.fill('#lines','A wee test reply.');
   assert(db.calls.every(r=>JSON.stringify(r)==='{"action":"read"}'),'Only reads until explicit save');
   await save(p);await fit();
   assert.deepEqual(db.calls.find(c=>c.action==='save'),{action:'save',kind:'bold',voice:'scottish',lines:['A wee test reply.'],revision:0});
   await p.reload();await library(p);assert.match(await scene(),/A wee test reply/);
   await p.click('#restore');await save(p);
   assert.doesNotMatch(await scene(),/A wee test reply/);
   await p.selectOption('#voice','dad');
   await p.click('[data-mode=games]');
   assert(await p.locator('#telegram').isHidden());
   await p.selectOption('#stage','winner');await p.selectOption('#slot','friendly');await p.click('#another');
   await fit();assert.match(await scene(),/Lettuce/);
   await p.click('#review');
   await p.waitForSelector('#studioPanel');
   assert.equal(await p.inputValue('#tone'),'friendly');
   assert.equal(await p.inputValue('#message'),'winner');
   assert(await p.locator('#save').isDisabled());
   await p.click('#useDraft');assert.match(await p.inputValue('#wording'),/Lettuce/);await fit();
   await p.click('#undo');
   await p.goto(studio);
   await p.click('[data-mode=welcome]');await fit();
   await p.click('#review');await p.click('#useDraft');
   assert.match(await p.inputValue('#wording'),/\{name\}/);assert.match(await p.textContent('#preview'),/New PinePal/);
   await p.click('#undo');await p.close();
   assert.equal(db.writes,2);
   console.log(width,'chat, saved replies, games, welcome and editor handoff passed');
  }

  const testDb=database(),sim={};
  const testPhone=await device(testDb,390,sim),testDesk=await device(testDb,1280);
  await testPhone.goto(studio+'#telegram');await testDesk.goto(studio+'#telegram');
  await testDesk.waitForSelector('#testVoice:enabled');
  await testPhone.selectOption('#testVoice','dad');await testPhone.click('#testLibrary');
  await testPhone.focus('#testLevel');await testPhone.press('#testLevel','ArrowRight');
  await testPhone.click('#testJokes');await testPhone.click('#testSave');
  await testPhone.locator('#testNotice[data-state=ready]').waitFor();
  assert.deepEqual(testDb.chat,{voice:'dad',match:true,jokes:false,level:8,enabled:true,useLibrary:true,revision:2});
  assert.match(await testPhone.textContent('#libraryUsage'),/Main Chat/);
  assert.equal(await testPhone.inputValue('#voice'),'cheeky');
  await testDesk.click('#testEnabled');await testDesk.click('#testSave');
  await testDesk.locator('#testNotice[data-state=error]').waitFor();
  assert.match(await testDesk.textContent('#testNotice'),/elsewhere/);
  assert(await testDesk.locator('#testSave').isDisabled());
  assert.equal(testDb.chat.enabled,true);
  await testDesk.click('#testRefresh');await testDesk.waitForSelector('#testVoice:enabled');
  assert.equal(await testDesk.inputValue('#testVoice'),'dad');
  assert(await testDesk.isChecked('#testLibrary'));
  await testDesk.click('#testEnabled');await testDesk.click('#testSave');
  await testDesk.locator('#testState').filter({hasText:/Replies off/}).waitFor();
  assert.equal(testDb.chat.enabled,false);assert.equal(testDb.chat.revision,3);
  await testPhone.reload();await testPhone.waitForSelector('#testVoice:enabled');
  assert.equal(await testPhone.isChecked('#testEnabled'),false);
  sim.unavailable=true;
  await testPhone.click('#testEnabled');await testPhone.click('#testSave');
  await testPhone.locator('#testNotice[data-state=error]').waitFor();
  assert.match(await testPhone.textContent('#testNotice'),/unconfirmed/);
  assert(await testPhone.locator('#testSave').isDisabled());
  assert.equal(testDb.calls.filter(c=>c.action==='chat').length,4);
  testDb.chat=undefined;
  await testPhone.click('#testRefresh');await testPhone.waitForSelector('#testVoice',{state:'hidden'});
  assert(await testPhone.locator('#testSave').isDisabled());
  await testDesk.evaluate(()=>window.dispatchEvent(new StorageEvent('storage',{key:'pineapple.community.auth.v1',newValue:null})));
  assert(await testDesk.locator('#testOwner').isVisible());
  assert(await testDesk.locator('#testSave').isHidden());assert.equal(await testDesk.isChecked('#testLibrary'),false);
  await testPhone.close();await testDesk.close();
  console.log('Separate practice and Telegram drafts, opt-in, save, conflict, lost response, missing settings and logout passed');
  const db=database(),options={};
  const phone=await device(db,390,options),desktop=await device(db,1280);
  await phone.goto(studio);await library(phone);
  await desktop.goto(studio);await library(desktop);
  const earlier='Keep this unsaved draft.';
  await desktop.fill('#lines',earlier);
  const lines=Array.from({length:7},(_,i)=>'New reply number '+(i+1)+'.').join('\n');
  await phone.fill('#lines',lines);
  let release;
  options.hold=new Promise(resolve=>{release=resolve});
  await phone.click('#save');
  assert(await phone.locator('#save').isDisabled());
  assert.doesNotMatch(await phone.textContent('#notice'),/saved and ready/i);
  release();await phone.locator('#notice').filter({hasText:/saved and ready/i}).waitFor();
  assert.equal(db.writes,1);
  assert(!JSON.stringify(db.calls).includes(earlier));
  await desktop.click('#save');
  await desktop.locator('#status,#notice').filter({hasText:/conflict|changed|newer|reload|another|elsewhere|different/i}).first().waitFor();
  assert.equal(await desktop.inputValue('#lines'),earlier);assert.equal(db.writes,1);
  await desktop.click('#retryRead');
  await desktop.waitForSelector('#latest');
  assert.equal(await desktop.inputValue('#latest'),lines);
  await desktop.click('#keepDraft');
  assert.equal(await desktop.inputValue('#lines'),earlier);
  assert.equal(db.writes,1);
  await desktop.close();

  const tablet=await device(db,768);
  await tablet.goto(studio);await library(tablet);
  assert.equal(await tablet.inputValue('#lines'),lines);
  assert(!await tablet.evaluate(()=>JSON.stringify(localStorage).includes('New reply number')));
  await tablet.close();
  options.unavailable=true;
  const uncertain='Keep this text after a failed save.';
  await phone.fill('#lines',uncertain);
  await phone.click('#save');
  await phone.locator('#status,#notice').filter({hasText:/unconfirmed|unavailable|reload|couldn|failed|check|unable|confirm/i}).first().waitFor();
  assert.equal(await phone.inputValue('#lines'),uncertain);
  assert.doesNotMatch(await phone.textContent('#notice'),/saved and ready/i);
  assert.equal(db.calls.filter(r=>r.action==='save').length,3,'No automatic retry');
  await phone.click('#retryRead');
  await phone.waitForSelector('#save:enabled');
  assert.equal(await phone.inputValue('#lines'),uncertain);
  assert.equal(db.writes,1);
  await phone.close();
  const guest=await device(db,390,{guest:true});
  await guest.goto(studio);await guest.click('#library summary');
  await guest.waitForFunction(()=>/sign in|sign-in|owner/i.test(document.getElementById('status').textContent));
  assert(await guest.locator('#save').isDisabled()||await guest.locator('#save').isHidden());
  assert(await guest.locator('#testSave').isHidden());
  assert(!await guest.evaluate(()=>document.body.textContent.includes('New reply number')||document.querySelector('#lines').value.includes('New reply number')));
  assert.equal(db.writes,1);await guest.close();
  console.log('Shared library, large reply sets, conflicting edits, uncertain saves and guest access passed');
  assert.deepEqual(errors,[]);
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
