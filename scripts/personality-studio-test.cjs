// Isolated browser checks. Only fixtures are available, even on the editor page.
const {chromium}=require('playwright');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch();
 const origin='https://studio.test/';
 const errors=[];
 try{
  for(const width of [320,390,768,1280]){
   const p=await b.newPage({viewport:{width,height:850}});
   p.setDefaultTimeout(4500);
   p.on('pageerror',e=>errors.push(e.message));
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
    `});
    if(!/^[a-z.-]+$/.test(file))return r.abort();
    const mime=file.endsWith('css')?'text/css':file.endsWith('html')?'text/html':'text/javascript';
    return r.fulfill({body:fs.readFileSync(path.resolve(__dirname,'..',file)),contentType:mime+'; charset=utf-8'});
   });
   const fit=async()=>assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow at '+width);
   const practice=async text=>{await p.fill('#input',text);await p.press('#input','Enter')};
   const scene=()=>p.locator('#conversation').textContent();
   await p.goto(origin+'bot-personality.html');
   await fit();
   assert.match(await scene(),/piece of fruit/);
   await p.click('#another');assert.doesNotMatch(await scene(),/piece of fruit/);
   await p.selectOption('#via','other');assert.match(await scene(),/No reply/);
   await p.selectOption('#via','mention');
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
   await p.click('summary');
   await p.fill('#lines','No links https://example.invalid');assert(await p.locator('#save').isDisabled());
   await p.fill('#lines','A wee test reply.');await p.click('#save');await fit();
   await p.reload();assert.match(await scene(),/A wee test reply/);
   await p.click('summary');await p.click('#restore');await p.click('#save');
   assert.doesNotMatch(await scene(),/A wee test reply/);
   await p.selectOption('#voice','dad');
   await p.click('[data-mode=games]');
   await p.selectOption('#stage','winner');await p.selectOption('#slot','friendly');await p.click('#another');
   await fit();assert.match(await scene(),/Lettuce/);
   await p.click('#review');
   await p.waitForSelector('#studioPanel');
   assert.equal(await p.inputValue('#tone'),'friendly');
   assert.equal(await p.inputValue('#message'),'winner');
   assert(await p.locator('#save').isDisabled());
   await p.click('#useDraft');assert.match(await p.inputValue('#wording'),/Lettuce/);await fit();
   await p.click('#undo');
   await p.goto(origin+'bot-personality.html');
   await p.click('[data-mode=welcome]');await fit();
   await p.click('#review');await p.click('#useDraft');
   assert.match(await p.inputValue('#wording'),/\{name\}/);assert.match(await p.textContent('#preview'),/New PinePal/);
   await p.click('#undo');await p.close();
   console.log(width,'chat, saved replies, games, welcome and editor handoff passed');
  }
  assert.deepEqual(errors,[]);
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
