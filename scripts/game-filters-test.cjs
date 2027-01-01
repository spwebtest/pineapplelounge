// Exercise the real Games workspace in an isolated browser. All HTTP requests
// are intercepted, including application scripts and local test auth.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const origin='https://games.test';
const fixtureId=fs.readFileSync(path.join(root,'admin.html'),'utf8').match(/scott=auth\.user\.id==='([^']+)'/)[1];
const headers={'access-control-allow-origin':origin,'access-control-allow-headers':'apikey,authorization,content-type,prefer,range',
 'access-control-allow-methods':'GET,HEAD,POST,OPTIONS','access-control-expose-headers':'content-range','content-range':'*/0'};
const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json'};
async function openGames(browser,width){
 const mobile=width<720;
 const page=await browser.newPage({viewport:{width,height:860},isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
 const errors=[];
 page.setDefaultTimeout(12000);
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>{
  const req=route.request(),url=new URL(req.url()),file=url.pathname.slice(1);
  if(url.origin===origin){
   const type=mime[path.extname(file)];
   if(!type||!/^[a-z0-9.-]+$/.test(file))return route.abort();
   const source=path.join(root,file);
   if(!fs.existsSync(source)){errors.push('Missing asset '+file);return route.abort();}
   return route.fulfill({body:fs.readFileSync(source),contentType:type+'; charset=utf-8'});
  }
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
  if(url.pathname==='/auth/v1/token')return route.fulfill({headers,json:{user:{id:fixtureId},refresh_token:'local-fixture',access_token:'local-fixture'}});
  if(url.pathname.startsWith('/rest/v1/')||url.pathname.startsWith('/storage/v1/'))return route.fulfill({headers,json:[]});
  if(url.pathname.endsWith('/pineapple-hub-clock-owner'))return route.fulfill({headers,json:{overview:{alerts:[]}}});
  return route.abort();
 });
 await page.addInitScript(()=>localStorage.setItem('pineapple.community.auth.v1',JSON.stringify({refreshToken:'local-fixture'})));
 await page.goto(origin+'/admin.html?workspace=Games');
 await page.locator('#gameRunFilter').waitFor();
 return {page,errors};
}
module.exports={openGames};

async function exercise(browser,width){
 const {page,errors}=await openGames(browser,width);
 try{
  const byId=id=>page.locator('#'+id);
  const response=byId('gameResponseFilter'),media=byId('gameMediaFilter'),quiet=byId('gameNoTyping');
  const search=byId('gameSearch'),games=page.locator('#unifiedGames > :visible');
  const mode=name=>page.locator('#gameRunFilter button[data-run="'+name+'"]');
  const changeView=index=>page.locator('#gameViewSwitch button').nth(index).click();
  const query=()=>new URL(page.url()).searchParams;
  const titles=()=>games.evaluateAll(nodes=>nodes.map(el=>
   el.querySelector('summary,strong')?.dataset.originalTitle||el.querySelector('strong')?.textContent));
  async function checkLayout(){
   const overflows=await page.evaluate(()=>{
    const nodes=document.querySelectorAll('#gameResponseFilter,#gameMediaFilter,#gameNoTyping,#unifiedGames .game-traits,#unifiedGames .game-traits > *');
    return [...nodes].filter(el=>{
     const rect=el.getBoundingClientRect();
     const card=el.closest('#unifiedGames > *')?.getBoundingClientRect();
     return rect.width>0&&(rect.left< -1||rect.right>innerWidth+1||
      (card&&(rect.left<card.left-1||rect.right>card.right+1||rect.bottom>card.bottom+1)));
    }).map(el=>el.id||el.textContent);
   });
   assert.deepEqual(overflows,[],'Clipped controls or badges at '+width+'px');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Page overflow at '+width+'px');
  }
  async function badgeCheck(){
   const count=await games.count();
   assert.ok(count>0);
   assert.equal(await games.locator('.game-traits:visible').count(),count,'One visible trait group per result');
   const badges=games.locator('.game-traits .trait-badge:visible');
   assert.equal(await badges.count(),count*2,'A response and a media badge per result');
   assert.ok(await badges.evaluateAll(nodes=>nodes.every(el=>
    el.getAttribute('aria-label')&&el.querySelector('svg')?.getBoundingClientRect().width>=12&&
    parseFloat(getComputedStyle(el).fontSize)>=12&&el.innerText.trim())));
   assert.ok((await byId('gameCount').textContent()).startsWith('Showing '+count+' of '));
   await checkLayout();
  }
  async function reset(){
   const resetButton=byId('resetGameFilters');
   if(!await resetButton.isVisible())await page.locator('#gameExtraFilters > summary').click();
   await resetButton.click();
   assert.equal(await response.inputValue(),'');
   assert.equal(await media.inputValue(),'');
   assert.equal(await quiet.getAttribute('aria-pressed'),'false');
   assert.equal(await mode('all').getAttribute('aria-pressed'),'true');
   assert.equal(await search.inputValue(),'');
   for(const key of ['response','media','noTyping','run'])assert.equal(query().has(key),false);
   assert.ok(await games.count()>100);
  }

  await response.waitFor();
  assert.ok(await media.isVisible()&&await quiet.isVisible());
  await checkLayout();

  // The single-title private Lock In and the multi-title video are different games.
  await search.fill('Guess the Song');
  assert.deepEqual((await titles()).sort(),['Guess the Song','Guess the Songs']);
  await response.selectOption('multiple');
  assert.deepEqual(await titles(),['Guess the Songs']);
  await media.selectOption('video');
  assert.deepEqual(await titles(),['Guess the Songs']);
  assert.equal(query().get('response'),'multiple');
  assert.equal(query().get('media'),'video');
  assert.match(await games.locator('.trait-reply').innerText(),/multiple typed answers/i);
  assert.match(await games.locator('.trait-media').innerText(),/video/i);
  await badgeCheck();
  await changeView(1);
  await badgeCheck();
  await changeView(0);
  await response.selectOption('private');
  assert.equal(await games.count(),0);
  assert.ok(await byId('gameEmpty').isVisible());
  await media.selectOption('text');
  assert.deepEqual(await titles(),['Guess the Song']);
  await reset();

  // References outside editable game tiles must filter by variant as well.
  await response.selectOption('poll');
  await media.selectOption('text');
  await quiet.click();
  assert.equal(await quiet.getAttribute('aria-pressed'),'true');
  assert.equal(query().get('noTyping'),'1');
  await mode('bot').click();
  if(width===390){
   await page.reload();
   await response.waitFor();
   assert.equal(await response.inputValue(),'poll');
   assert.equal(await media.inputValue(),'text');
   assert.equal(await quiet.getAttribute('aria-pressed'),'true');
   assert.equal(await mode('bot').getAttribute('aria-pressed'),'true');
  }
  await search.fill('Showdown Saturday');
  assert.deepEqual(await titles(),['Showdown Saturday']);
  assert.match(await games.first().innerText(),/Five-poll collection/i);
  await badgeCheck();
  await mode('test').click();
  assert.deepEqual(await titles(),['Showdown Saturday']);
  assert.match(await games.first().innerText(),/Weekly single poll/i);
  if(width===390){
   await page.locator('#gameRunFilter .clear-traits').click();
   assert.equal(await response.inputValue(),'');
   assert.equal(await media.inputValue(),'');
   assert.equal(await quiet.getAttribute('aria-pressed'),'false');
   assert.equal(await mode('test').getAttribute('aria-pressed'),'true');
   assert.equal(await search.inputValue(),'Showdown Saturday');
   for(const key of ['response','media','noTyping'])assert.equal(query().has(key),false);
  }
  await reset();

  // Rating polls are tap-only, while an unknown or mixed, partly typed
  // game must not slip into the no-typing list just because it has a poll.
  await response.selectOption('rating');
  for(const name of ['Crime Ratings','Rate the Flirt'])assert.ok((await titles()).includes(name));
  await response.selectOption('mixed');
  const mixed=await titles();
  assert.ok(mixed.length>0);
  assert.ok(!mixed.includes('Crime Ratings'));
  await response.selectOption('typed');
  await media.selectOption('mixed');
  assert.ok((await titles()).length>0);
  await media.selectOption('');
  await quiet.click();
  assert.deepEqual(await titles(),[]);
  assert.ok(await byId('gameEmpty').isVisible());
  await response.selectOption('');
  const visible=await titles();
  assert.ok(visible.includes('Showdown Saturday'));
  assert.ok(visible.includes('Rate the Flirt'));
  assert.ok(!visible.includes('Guess the Song')&&!visible.includes('Guess the Songs'));
  const unexpected=await games.evaluateAll(nodes=>nodes.filter(el=>{
   const name=el.querySelector('summary,strong')?.dataset.originalTitle||el.querySelector('strong')?.textContent;
   const variant=el.querySelector('.run-variant')?.textContent||'';
   const {responses}=window.PineGameTraits(name,variant);
   return !responses.length||responses.some(id=>['typed','multiple','private'].includes(id));
  }).map(el=>el.querySelector('summary,strong')?.innerText));
  assert.deepEqual(unexpected,[]);
  await badgeCheck();
  if(width===390){
   await response.selectOption('gif');
   assert.ok((await titles()).includes('GIF Challenge'));
   assert.match(await games.locator('a').first().getAttribute('href'),/telegram-creative-builder\.html\?variant=Thank%20GIF/);
   await response.selectOption('button');
   assert.ok((await titles()).includes('Roll the Dice'));
   await response.selectOption('unknown');
   assert.equal(await games.count(),0);
   await response.selectOption('');
  }
  await quiet.click();
  assert.equal(await quiet.getAttribute('aria-pressed'),'false');
  assert.ok((await titles()).includes('Guess the Songs'));
  assert.deepEqual(errors,[]);
  console.log('Games filters passed at '+width+'px');
 }finally{await page.close();}
}
async function run(){
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{for(const width of [320,390,1280])await exercise(browser,width);}
 finally{await browser.close();}
}
if(require.main===module)run().catch(error=>{console.error(error);process.exitCode=1;});
