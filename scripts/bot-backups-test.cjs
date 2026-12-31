// Isolated browser checks. All owner data and responses are fixtures.
const {chromium}=require('playwright');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const path=require('node:path');
const root=path.resolve(__dirname,'..'),origin='https://recovery.test/';
const tasks='pineapple.admin.owner.tasks.v1',review='pineapple.websiteGuide.review.v2.';
const task={id:'fixture',title:'Review a feature',done:false,priority:'Normal'};
const saved=(id,kind)=>({id,created:'2027-01-06T15:23:07Z',kind,counts:{welcome:1,commands:1,themes:5,preferences:1}});
const write=(p,raw)=>p.setInputFiles('.bk-personal input',{name:'backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(raw))});
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
  for(const width of [320,390,768,1280]){
   const p=await b.newPage({viewport:{width,height:840}});
   p.setDefaultTimeout(5000);
   const calls=[],errors=[],rows=[saved('initial','daily')];
   let conflict=false,denied=false,accept=false,uncertain=false,lastDialog='';
   p.on('pageerror',e=>errors.push(e.message));
   p.on('dialog',d=>{lastDialog=d.message();return accept?d.accept():d.dismiss()});
   await p.exposeFunction('cloud',async request=>{
     calls.push(request);if(denied)return {error:'denied'};
     if(request.action==='create')rows.unshift(saved('second','manual'));
     if(request.action==='preview')return {ok:true,token:'preview',sections:[
       {key:'welcome',label:'Welcomes and FAQ',saved:1,current:1,changed:1,missing:0,extra:0},
       {key:'commands',label:'Custom commands',saved:1,current:1,changed:0,missing:1,extra:1},
       {key:'themes',label:'Themes',saved:5,current:5,changed:0,missing:0,extra:0},
       {key:'preferences',label:'Bot settings',saved:1,current:1,changed:0,missing:0,extra:0}]};
     if(request.action==='download')return {ok:true,archive:{format:'test-archive',id:request.id}};
     if(request.action==='restore'){
       if(conflict)return {conflict:true};
       if(uncertain)return {error:'unavailable'};
       rows.unshift(saved('safety','safety'));
       return {ok:true,rows,safetyId:rows[0].id};
     }
     return {ok:true,rows};
   });
   await p.route('**/*',r=>{
     if(!r.request().url().startsWith(origin)||r.request().method()!=='GET'){errors.push('Unexpected network request');return r.abort();}
     const f=new URL(r.request().url()).pathname.slice(1);
     if(f==='bot-calendar-session.js')return r.fulfill({contentType:'text/javascript',body:'export async function backupRequest(p){const r=await window.cloud(p);if(r.error)throw Error(r.error);return r;}'});
     if(f==='bot-release.js')return r.fulfill({contentType:'text/javascript',body:`
       import {mountBackups} from './bot-backups.js?v=1';
       const area=document.querySelector('#backup');area.hidden=false;
       window.restores=0;window.cleanup=mountBackups(area,()=>window.denied=true,()=>window.restores++);`});
     if(!/^[a-z.-]+$/.test(f)||!fs.existsSync(path.join(root,f)))return r.abort();
     return r.fulfill({body:fs.readFileSync(path.join(root,f)),contentType:f.endsWith('.html')?'text/html; charset=utf-8':f.endsWith('.css')?'text/css':'text/javascript'});
   });
   await p.goto(origin+'bot-release.html#backup');await p.waitForSelector('.bk-create:enabled');
   const fit=async()=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Overflow at '+width);
   const download=async fn=>{
     const [d]=await Promise.all([p.waitForEvent('download'),fn()]);
     const raw=JSON.parse(fs.readFileSync(await d.path(),'utf8'));await d.delete();return raw;
   };
   await fit();assert.deepEqual(calls,[{action:'list'}]);
   await p.click('.bk-create');await p.waitForSelector('.bk-select option[value=second]',{state:'attached'});
   assert.equal(await p.inputValue('.bk-select'),'second');
   assert.deepEqual(await download(()=>p.click('.bk-download')),{format:'test-archive',id:'second'});
   await p.click('.bk-open');await p.waitForSelector('.bk-review h3');
   assert.ok(await p.isDisabled('.bk-restore'));
   assert.equal(await p.locator('.bk-review input').count(),2);
   await p.check('.bk-review input[value=commands]');await fit();
   await p.click('.bk-restore');assert.match(lastDialog,/Custom commands/);
   assert.equal(calls.filter(c=>c.action==='restore').length,0);
   accept=true;conflict=true;await p.click('.bk-restore');
   await p.locator('.bk-notice').filter({hasText:'data changed'}).waitFor();
   assert.ok(await p.isHidden('.bk-review'));
   conflict=false;await p.click('.bk-open');await p.check('.bk-review input[value=commands]');
   await p.click('.bk-restore');await p.locator('.bk-notice').filter({hasText:'Selection restored'}).waitFor();
   assert.equal(await p.evaluate(()=>window.restores),1);
   assert.deepEqual(calls.at(-1),{action:'restore',id:'second',token:'preview',sections:['commands'],confirm:true});
   const last=calls.length;
   await p.evaluate(({tasks,review,task})=>{
     localStorage.setItem(tasks,JSON.stringify({format:tasks,tasks:[{...task,junk:'not exported'}]}));
     localStorage.setItem(review+'games',JSON.stringify({state:'done',note:'Existing'}));
     localStorage.setItem('pineapple.websiteGuide.review.v1','["creative"]');
     localStorage.setItem('pineapple.community.auth.v1','never-export');
   },{tasks,review,task});
   await p.click('.bk-personal summary');await fit();
   const archive=await download(()=>p.getByText('Download personal copy',{exact:true}).click());
   assert.deepEqual(archive.tasks,[task]);assert.equal(archive.review.creative.state,'done');
   assert.ok(!JSON.stringify(archive).includes('never-export'));
   await write(p,{...archive,tasks:[{...task,id:'../bad'}]});
   await p.locator('.bk-note').filter({hasText:'Choose a valid'}).waitFor();
   await write(p,{...archive,review:{...archive.review,games:{state:'work',note:'changed'},schedule:{state:'revisit',note:'Review'}}});
   await p.locator('.bk-note').filter({hasText:'Added 0 tasks'}).waitFor();
   assert.equal(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).note,review+'games'),'Existing');
   assert.equal(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).note,review+'schedule'),'Review');
   await write(p,{format:tasks,tasks:[{...task,id:'another'}]});
   await p.locator('.bk-note').filter({hasText:'Added 1 task'}).waitFor();
   assert.equal(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).tasks.length,tasks),2);
   assert.equal(calls.length,last);await fit();
   uncertain=true;await p.click('.bk-open');await p.check('.bk-review input[value=commands]');await p.click('.bk-restore');
   await p.locator('.bk-notice').filter({hasText:'Couldn’t confirm'}).waitFor();
   assert.ok(await p.isHidden('.bk-tools'));
   denied=true;await p.click('.bk-refresh');await p.waitForFunction(()=>window.denied);
   assert.equal(await p.textContent('#backup'),'');assert.deepEqual(errors,[]);await p.close();
   console.log('Backups, preview, safe restore, browser merge, conflicts and denied access passed at '+width+'px');
  }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
