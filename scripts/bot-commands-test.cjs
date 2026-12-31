// Test the Command Manager against isolated owner and attachment fixtures.
const {chromium}=require('playwright');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const origin='https://commands.test/', pageURL=origin+'bot-commands.html';
const pixel='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP0+08AApEBXuM65pIAAAAASUVORK5CYII=';
const media='aaaa0000-aaaa-aaaa-aaaa-aaaaaaaaaaaa.png';
const png={name:'sample.png',mimeType:'image/png',buffer:Buffer.from(pixel,'base64')};
(async()=>{
 const browser=await chromium.launch();
 const errors=[];
 async function start(width,db){
  const page=await browser.newPage({viewport:{width,height:860}});
  page.setDefaultTimeout(4500);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('dialog',d=>{db.lastDialog=d.message();return db.reject?d.dismiss():d.accept()});
  await page.exposeFunction('upload',name=>{db.uploads.push(name);return media;});
  await page.exposeFunction('command',request=>{
   db.calls.push(request);
   if(db.guest)return {error:'signin'};
   if(request.action==='read')return {ok:true,rows:db.rows};
   if(db.conflict)return {conflict:true};
   if(db.fail)return {error:'unavailable'};
   if(request.action==='save'){
    const {item}=request;
    assert.equal(request.confirmLive,item.enabled&&item.environment==='live');
    const next={...item,id:item.id||'test-'+db.calls.length,revision:item.revision+1};
    db.rows=db.rows.filter(r=>r.id!==item.id).concat(next);
   }else{
    assert.equal(request.action,'delete');
    assert.ok(db.rows.some(r=>r.id===request.id&&r.revision===request.revision));
    db.rows=db.rows.filter(r=>r.id!==request.id);
   }
   return {ok:true,rows:db.rows};
  });
  await page.route('**/*',r=>{
   const url=r.request().url();
   if(!url.startsWith(origin)||r.request().method()!=='GET'){errors.push('Unexpected network request');return r.abort();}
   const file=new URL(url).pathname.slice(1);
   if(file==='bot-calendar-session.js')return r.fulfill({contentType:'text/javascript',body:`
     export async function commandRequest(p){const r=await window.command(p);if(r.error)throw Error(r.error);return r;}
     export async function commandUpload(file){return window.upload(file.name)}
     export async function commandMedia(){return URL.createObjectURL(new Blob([Uint8Array.from(atob('${pixel}'),c=>c.charCodeAt(0))],{type:'image/png'}));}
   `});
   if(!/^[a-z.-]+$/.test(file))return r.abort();
   const mime=file.endsWith('css')?'text/css':file.endsWith('html')?'text/html':'text/javascript';
   return r.fulfill({body:fs.readFileSync(path.resolve(__dirname,'..',file)),contentType:mime+'; charset=utf-8'});
  });
  await page.goto(pageURL);
  await page.waitForSelector(db.guest?'#login':'#create:enabled');
  return page;
 }
 try{
  for(const width of [320,390,768,1280]){
   const db={rows:[],calls:[],uploads:[]},p=await start(width,db);
   const fit=async()=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow at '+width);
   await fit();await p.click('#protected summary');await fit();
   assert.match(await p.textContent('#system'),/\/topics/);
   assert.doesNotMatch(await p.textContent('#system'),/pintest|topicid/);
   await p.click('#create');await fit();
   assert.deepEqual(await p.locator('#topics :checked').evaluateAll(es=>es.map(e=>e.value)),['main']);
   assert.equal(await p.isChecked('#live'),false);
   await p.fill('#name','/HELP');await p.click('#save');
   assert.match(await p.textContent('#problem'),/protected/);
   await p.fill('#name','/Today');await p.fill('#description','What’s happening today');
   await p.fill('#text','Hello <img src=x onerror=alert(1)>');
   assert.equal(await p.locator('#reply img').count(),0);
   await p.fill('#url','javascript:alert(1)');await p.click('#save');assert.match(await p.textContent('#problem'),/https/);
   await p.fill('#url','https://example.test/'+('a'.repeat(140)));
   await p.check('#topics [value=any]');
   assert.equal(await p.locator('#topics :checked').count(),1);
   await p.check('#topics [value=games]');await p.check('#topics [value=polls]');
   assert.equal(await p.isChecked('#topics [value=any]'),false);
   await p.selectOption('#access','admins');
   assert.match(await p.textContent('#accessHint'),/Everyone/);
   await p.setInputFiles('#file',png);
   await p.waitForSelector('#attachment img');
   await fit();
   assert.equal(db.calls.length,1);assert.deepEqual(db.uploads,[]);
   await p.click('#save');await p.waitForSelector('#desk');
   assert.equal(db.rows[0].name,'today');assert.equal(db.rows[0].media,media);
   assert.equal(db.rows[0].access,'admins');assert.deepEqual(db.rows[0].topics,['games','polls']);
   assert.equal(db.rows[0].environment,'test');assert.deepEqual(db.uploads,['sample.png']);
   await p.getByRole('button',{name:'Disable'}).click();
   await p.getByRole('button',{name:'Enable'}).waitFor();
   assert.equal(db.rows[0].enabled,false);
   await p.getByRole('button',{name:'Edit'}).click();
   await p.waitForSelector('#attachment img');
   await p.click('#remove');await p.check('#live');await p.check('#enabled');
   assert.equal(await p.locator('#topics input').count(),1);
   assert.match(await p.textContent('#groupHint'),/separate copy/);
   db.reject=true;await p.click('#save');assert.equal(db.rows.length,1);
   assert.match(db.lastDialog,/LIVE/);
   db.reject=false;await p.click('#save');await p.waitForSelector('#desk');
   assert.equal(db.rows.length,2);assert.equal(db.rows[1].environment,'live');
   assert.equal(db.rows[1].enabled,true);assert.equal(db.rows[1].media,'');
   await fit();
   const liveCard=p.locator('.command').filter({hasText:'Live'});
   await liveCard.getByRole('button',{name:'Edit'}).click();
   assert.match(await p.textContent('#liveHint'),/active in Live/);
   db.reject=true;await p.click('#delete');assert.equal(db.rows.length,2);
   db.reject=false;await p.click('#delete');await p.waitForSelector('#desk');
   assert.equal(db.rows.length,1);
   await p.getByRole('button',{name:'Edit'}).click();
   db.conflict=true;await p.fill('#text','Unsaved');await p.click('#save');
   await p.waitForSelector('#save:disabled');
   await p.locator('#problem').filter({hasText:'changed elsewhere'}).waitFor();
   assert.equal(await p.inputValue('#text'),'Unsaved');await fit();
   await p.click('#refresh');await p.waitForSelector('#desk');db.conflict=false;
   await p.getByRole('button',{name:'Edit'}).click();db.fail=true;
   await p.fill('#text','Another edit');await p.click('#save');
   await p.locator('#problem').filter({hasText:'unconfirmed'}).waitFor();
   await p.evaluate(()=>window.dispatchEvent(new StorageEvent('storage',{key:'pineapple.community.auth.v1',newValue:null})));
   await p.waitForSelector('#login');
   assert.equal(await p.inputValue('#text'),'');assert.equal(await p.textContent('#list'),'');
   await p.close();
   console.log('Command Manager passed at '+width+'px');
  }
  const guest=await start(390,{guest:true,calls:[]});
  assert.equal(await guest.isVisible('#desk'),false);
  assert.equal(await guest.isVisible('#editor'),false);
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
