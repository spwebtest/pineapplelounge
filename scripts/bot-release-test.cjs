// Exercise the owner workflow without any outgoing network calls.
const {chromium}=require('playwright');
const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const root=path.resolve(__dirname,'..'),origin='https://release.test/';
async function run(b,width){
 const page=await b.newPage({viewport:{width,height:828},timezoneId:'Asia/Tokyo'});
 const board={ok:true,rows:[],commands:{test:2,live:0},clubMode:'auto',lobby:'sent',lobbyLocked:true,menusEnabled:true,
   latestBackup:'2026-12-31T19:31:30Z'};
 const site={jobs:{themes:true,daily:true,polls:true,quickie:true,teasers:true},pollsEnabled:true,
   themeSettings:{destination:'test',main_enabled:false,enabled:true,posting_time:'07:00:00',timezone:'Europe/London'},
   community:{enabled:true,faqEnabled:true,chatEnabled:true},paper:{revision:12,next:'2027-01-01T08:00:00Z',time:'08:00',issues:[]},
   quickie:{mode:'auto',phase:'scheduled',due:'2027-01-03T11:03:00Z',window:{start:'10:05',end:'20:00',frequency:'surprise'}},
   overview:{photo:{day:'2027-01-01',time:'07:00',title:'Happy Friday'},alerts:[{area:'attendance',label:'Afterdark attendance',due:Date.now(),reason:'Check <img src=x> before retrying.'}],
     modes:{themes:'review'},reviewClock:true,drafts:[]}};
 const games={jobs:{games:false},overview:{modes:{games:'manual',teasers:'review'},timer:'armed',reviewClock:true,
  noticeClock:true,teaser:{opensAt:Date.now(),phase:'draft'},game:null,alerts:[],drafts:[]}};
 const health={ok:true,checkedAt:'2027-01-01T08:05:00Z',
   checks:['telegram','webhook','delivery','database','schedules','artwork'].map(id=>({id,state:id==='delivery'?'review':'ok',detail:'Check · '+id}))};
 let allow=false,failHealth=false,offlineGames=false,conflict=false,denied=false,uncertain=false,prompt='';
 const logs=[],errors=[];
 page.setDefaultTimeout(5000);
 page.on('pageerror',e=>errors.push(e.message));
 page.on('dialog',d=>{prompt=d.message();return allow?d.accept():d.dismiss();});
 await page.exposeFunction('send',async(method,p,side,opts)=>{
  logs.push({method,p,side,opts});
  if(denied)return {error:'denied'};
  if(method==='health')return failHealth?{error:'unavailable'}:health;
  if(method==='backup')return {ok:true,rows:[]};
  if(method==='hub'){
   if(p.action==='read')assert.equal(opts.includeThemeSettings,true);
   else if(p.action==='pause')(side==='games'?games:site).jobs[p.feature]=false;
   else if(p.action==='paper_stop'){assert.equal(p.revision,12);site.jobs.daily=false;}
   else throw Error('Unexpected action');
   return [side==='games'?null:site,offlineGames||side==='main'?null:games];
  }
  if(p.action==='mark'){
    if(conflict)return {conflict:true};
    board.rows=board.rows.filter(r=>r.feature!==p.feature);
    board.rows.push({...p,revision:p.revision+1,updated:'2027-01-03T11:31:00Z'});
  }else if(p.action==='pause'||p.action==='resume'){
   if(uncertain)return {error:'unavailable'};
   if(p.feature==='menus')board.menusEnabled=p.action==='resume';
   else if(p.feature==='commands')board.commands={test:0,live:0};
   else if(p.feature==='events')board.clubMode='manual';
   else site.community[{chat:'chatEnabled',welcome:'enabled',faq:'faqEnabled'}[p.feature]]=false;
  }else assert.equal(p.action,'read');
  return board;
 });
 await page.route('**/*',r=>{
  const url=r.request().url(),file=new URL(url).pathname.slice(1);
  if(!url.startsWith(origin)||!/^[-a-z0-9.]+$/.test(file)||r.request().method()!=='GET'){errors.push('Unexpected request');return r.abort();}
  if(file==='bot-calendar-session.js')return r.fulfill({contentType:'text/javascript',body:`
   let active=false;
   async function send(...args){
    if(active)throw Error('Racing requests');
    active=true;
    try{const r=await window.send(...args);if(r.error)throw Error(r.error);return r;}finally{active=false;}
   }
   export const releaseRequest=p=>send('release',p);
   export const healthRequest=()=>send('health',{});
   export const releaseHubRequest=(side,p,opts)=>send('hub',p,side,opts);
   export const backupRequest=p=>send('backup',p);
  `});
  if(!fs.existsSync(root+'/'+file))return r.abort();
  const mime=file.endsWith('.css')?'text/css':file.endsWith('.html')?'text/html':'text/javascript';
  return r.fulfill({path:root+'/'+file,contentType:mime+'; charset=utf-8'});
 });
 const fit=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow '+width);
 const card=key=>page.locator('[data-feature="'+key+'"]');
 const settled=()=>page.waitForSelector('#reloadFeatures:enabled');
 const next=async key=>{await page.locator('nav a[href="#'+key+'"]').click();await page.locator('#'+key).waitFor();if(key==='release')await settled();};
 const toggle=async key=>{await card(key).getByRole('button',{name:/Pause|Resume/}).click();await settled();};
 const run=async()=>{await page.click('#run');await page.waitForSelector('#run:enabled');};
 const review=async key=>{await card(key).locator('[data-stage]').click();await page.waitForSelector('#stage');};
 try{
  await page.goto(origin+'bot-release.html');
  await page.waitForSelector('#health');await fit();
  assert.equal(await page.locator('.rc-check').count(),8);
  assert.match(await page.innerText('#summary'),/08:05 UK/);
  assert.equal(await page.locator('#alerts img').count(),0);
  assert.equal(await page.locator('#alerts a').getAttribute('href'),'attendance-weekly-test.html#attendanceMonitor');
  assert.deepEqual(logs.map(x=>x.method),['release','hub','health']);
  if(process.env.PINE_CAPTURE)await page.screenshot({path:'/tmp/release-health-'+width+'.png'});
  failHealth=true;offlineGames=true;await run();
  assert.match(await page.innerText('#summary'),/unavailable/);
  assert.ok(await page.isVisible('#emergency'));
  await next('release');assert.match(await card('games').innerText(),/Test · Check/);
  assert.equal(await card('games').locator('.rc-pause').count(),0);
  failHealth=offlineGames=false;
  await page.click('#reloadFeatures');await settled();
  assert.equal(await page.locator('.rc-card').count(),16);await fit();
  if(process.env.PINE_CAPTURE)await page.screenshot({path:'/tmp/release-features-'+width+'.png'});
  assert.match(await card('photo').innerText(),/Live · Off/);
  assert.match(await card('games').innerText(),/Live · Test only/);
  await review('photo');await fit();await page.selectOption('#stage','ready');await page.fill('#reviewNote','Tested <img src=x> '+('a'.repeat(204)));
  await page.click('#save');await page.waitForSelector('#review',{state:'hidden'});await settled();
  assert.equal(board.rows[0].stage,'ready');assert.equal(site.jobs.themes,true);
  assert.equal(await card('photo').locator('img').count(),0);await fit();
  await page.selectOption('#filter','ready');assert.equal(await page.locator('.rc-card').count(),1);
  await page.selectOption('#filter','live');assert.equal(await page.locator('.rc-card').count(),0);
  await page.selectOption('#filter','all');
  await toggle('photo');assert.equal(site.jobs.themes,true);assert.match(prompt,/Live/);
  allow=true;await toggle('photo');assert.equal(site.jobs.themes,false);
  for(const feature of ['paper','chat','quickie','welcome','events','polls','teaser','menus','menus']){
    await toggle(feature);assert.match(await card(feature).locator('.rc-msg').textContent(),/paused|resumed/);
  }
  assert.equal(board.menusEnabled,true);assert.equal(site.community.faqEnabled,true);
  games.jobs.games=true;board.commands.live=1;
  await page.click('#reloadFeatures');await settled();
  await toggle('announcement');assert.equal(games.jobs.games,false);
  await toggle('commands');assert.match(prompt,/Test and Live/);assert.equal(board.commands.live,0);
  uncertain=true;await toggle('faq');assert.match(await card('faq').innerText(),/unconfirmed/);
  assert.ok(await card('faq').locator('.rc-pause').isDisabled());uncertain=false;
  await page.click('#reloadFeatures');await settled();conflict=true;
  await review('photo');await page.fill('#reviewNote','Unsaved');await page.click('#save');
  await page.locator('#problem').filter({hasText:'elsewhere'}).waitFor();
  assert.equal(await page.inputValue('#reviewNote'),'Unsaved');await page.click('#cancel');
  await next('backup');await page.waitForSelector('.bk-refresh');await fit();
  await next('health');await page.waitForSelector('#run:enabled');
  assert.equal(await page.locator('.bk-refresh').count(),0);
  denied=true;await page.click('#run');await page.waitForSelector('#login');
  assert.equal(await page.locator('.rc-card').count(),0);
  assert.equal(await page.textContent('#alerts'),'');assert.ok(await page.isVisible('#emergency'));
  assert.deepEqual(errors,[]);
  console.log(width+'px health, partial checks, reviews, pause controls, access and backups passed.');
 }catch(e){console.log(errors,await page.textContent('#status'));throw e;}
 finally{await page.close();}
}
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{for(const width of [320,390,768,1280])await run(b,width);}
 finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
