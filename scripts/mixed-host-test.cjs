// node scripts/mixed-host-test.cjs • fixture-only modal, no owner or chat endpoints.
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..');
const origin='https://mixed-host.invalid';
const game={title:'Fixture night',mode:'manual',rounds:[
  {type:'open',question:'Which <img src="bad.png"> fixture?',answer:'Hidden answer',options:[],seconds:15},
  {type:'poll',question:'Which choice?',answer:'Bravo',options:['Alpha','Bravo','Charlie'],seconds:120},
  {type:'poll',question:'Vote for a favourite',answer:'',options:Array.from({length:12},(_,i)=>i+'_'+('O'.repeat(96))),seconds:600},
  {type:'true-false',question:'A or B?',answer:'False',options:['True','False'],seconds:30}
]};

async function helpers(){
  const {roundClock,questionCopy}=await import(pathToFileURL(path.join(root,'mixed-host.mjs')));
  assert.equal(questionCopy(game.title,game.rounds[0],1,4),
    'Fixture night\nRound 1 of 4 · Open question\n\nWhich <img src="bad.png"> fixture?');
  assert.equal(questionCopy(game.title,game.rounds[1],2,4),
    'Fixture night\nRound 2 of 4 · Poll\n\nWhich choice?\n\nA. Alpha\nB. Bravo\nC. Charlie');
  let now=5000;
  const timer=roundClock(600,()=>now);
  assert.equal(timer.read().display,'10:00');
  timer.play();
  now+=11700;
  timer.play();
  assert.equal(timer.read().display,'9:49');
  timer.pause();now+=29000;
  assert.equal(timer.read().remaining,588300);
  timer.play();now+=588300;
  assert.equal(timer.read().phase,'expired');
  timer.play();
  assert.equal(timer.read().display,'0:00');
  timer.reset();
  assert.equal(timer.read().phase,'ready');
  assert.equal(timer.read().display,'10:00');
  console.log('Clipboard formatting and deadline tests passed.');
}

async function browserTests(){
  const shell='<!doctype html><html lang="en" data-pine-management="original"><meta charset="utf-8">'+
    '<meta name="viewport" content="width=device-width,initial-scale=1">'+
    ['bot-management.css','pineapple-management.css','bot-game-builder.css','mixed-host.css'].map(file=>
      '<link rel="stylesheet" href="'+file+'">').join('')+
    '<body><button id="launch">Start</button><input id="draft" value="Untouched">'+
    '<script type="module">import {openMixedHost} from "./mixed-host.mjs";'+
    'window.now=1000;Date.now=()=>window.now;window.closedCount=0;'+
    'Object.defineProperty(navigator,"clipboard",{value:{async writeText(t){if(window.blocked)throw Error();window.last=t;}}});'+
    'window.start=opts=>{window.done=openMixedHost('+JSON.stringify(game)+',{...opts,onClose(){window.closedCount++}})};'+
    'document.getElementById("launch").onclick=()=>window.start({preview:true});</script>';
  const browser=await chromium.launch();
  try{
    for(const width of [320,390,1280]){
      const page=await browser.newPage({viewport:{width,height:812}});
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      page.setDefaultTimeout(4500);
      await page.route('**/*',route=>{
        const url=new URL(route.request().url()),name=url.pathname.slice(1);
        if(url.origin===origin){
          if(!name)return route.fulfill({body:shell,contentType:'text/html; charset=utf-8'});
          if(name==='favicon.ico')return route.fulfill({status:204});
          if(['bot-management.css','pineapple-management.css','bot-game-builder.css','mixed-host.css','mixed-host.mjs'].includes(name)){
            const contentType=(name.endsWith('.mjs')?'text/javascript':'text/css')+'; charset=utf-8';
            return route.fulfill({contentType,body:fs.readFileSync(path.join(root,name))});
          }
        }
        errors.push(url.href);
        return route.abort();
      });
      const dialog=page.locator('dialog.mh-host');
      const by=name=>dialog.getByRole('button',{name,exact:true});
      const click=name=>by(name).click();
      const text=cls=>dialog.locator('.mh-'+cls).textContent();
      const fit=async()=>assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Width '+width);
      const advance=ms=>page.evaluate(ms=>{window.now+=ms;document.dispatchEvent(new Event('visibilitychange'))},ms);
      await page.goto(origin);
      await page.locator('#launch').click();
      assert.equal(await text('mode'),'Preview');
      assert.equal(await dialog.locator('.mh-scores,img').count(),0);
      assert.doesNotMatch(await dialog.textContent(),/Hidden answer/);
      await fit();
      await click('Start timer');await advance(4500);
      assert.equal(await text('digits'),'0:11');
      await click('Pause');await advance(16000);
      assert.equal(await text('digits'),'0:11');
      await click('Resume');await advance(11000);
      assert.equal(await text('phase'),'Time’s up');
      assert.doesNotMatch(await dialog.innerText(),/Hidden answer/);
      await click('Reset');assert.equal(await text('digits'),'0:15');
      await click('Copy question');assert.doesNotMatch(await page.evaluate(()=>window.last),/Hidden answer/);
      await click('Reveal answer');assert.match(await text('reveal'),/Hidden answer/);
      await click('Copy answer');assert.match(await page.evaluate(()=>window.last),/Hidden answer/);
      await click('Hide answer');assert.doesNotMatch(await dialog.textContent(),/Hidden answer/);
      await click('Next');assert.equal(await text('digits'),'2:00');
      assert.equal(await dialog.locator('.mh-choice').count(),3);
      assert.equal(await dialog.locator('.mh-correct').count(),0);
      await click('Reveal answer');assert.match(await text('correct'),/Bravo/);
      await click('Next');assert.equal(await dialog.locator('.mh-choice').count(),12);await fit();
      await click('End poll');assert.equal(await by('Copy answer').count(),0);
      await click('Next');assert.equal(await dialog.locator('.mh-correct').count(),0);
      await click('Reveal answer');assert.match(await text('correct'),/False/);
      await click('Previous');assert.equal(await text('reveal'),'');
      await page.keyboard.press('Escape');
      assert.equal(await dialog.count(),0);
      assert.equal(await page.locator('#draft').inputValue(),'Untouched');
      await page.evaluate(()=>window.start({start:3}));
      assert.equal(await text('mode'),'Manual host');
      await dialog.locator('summary').click();
      const input=dialog.getByLabel('Player or team');
      await input.fill('Sample');await click('+1 point');await dialog.locator('.mh-player').click();
      await click('Undo last point');assert.equal(await text('player'),'Sample1');
      await page.evaluate(()=>{window.blocked=true});
      await click('Copy question');
      assert.match(await dialog.locator('textarea').inputValue(),/A. True\nB. False/);
      await click('Finish');assert.equal(await dialog.locator('textarea').count(),0);
      assert.equal(await text('player'),'Sample1');
      await fit();await click('Back to builder');
      await page.evaluate(()=>window.start({}));
      await click('Start timer');
      await page.evaluate(()=>{window.done();window.done()});
      assert.equal(await dialog.count(),0);
      assert.equal(await page.evaluate(()=>window.closedCount),3);
      assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
      assert.deepEqual(errors,[]);
      await page.close();
      console.log('Manual play, preview, timing, scores, copy and close passed at '+width+'px.');
    }
  }finally{await browser.close();}
}
helpers().then(()=>process.argv.includes('--helpers-only')?null:browserTests()).catch(e=>{console.error(e);process.exitCode=1;});
