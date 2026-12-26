// Playwright smoke and regression checks. Every page, session and response is local.
// CHROMIUM_PATH=/path/to/chromium node scripts/welcome-preview-test.cjs
'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const root=path.resolve(__dirname,'..');
const origin='https://welcome-preview.invalid';
const sessionKey='pineapple.community.auth.v1';
const settings='/rest/v1/rpc/pine_welcome_owner_v1',send='/functions/v1/pineapple-welcome-test';
const url=origin+'/bot-welcome.html#previewPanel';
const mime={html:'text/html',css:'text/css',js:'text/javascript',mjs:'text/javascript'};
// Isolate even the public service configuration. Keep the actual session checks and UI.
const session=fs.readFileSync(path.join(root,'bot-calendar-session.js'),'utf8')
  .replace(/^const authEndpoint = .*;$/m,"const authEndpoint = '"+origin+"/auth/v1/token';")
  .replace(/^const publishableKey = .*;$/m,"const publishableKey = 'fixture';")
  .replace(/^const calendarEndpoint = .*;$/m,"const calendarEndpoint = '"+origin+"/unused';")
  .replace(/^const allowedOrigins = .*;$/m,"const allowedOrigins = new Set(['"+origin+"']);");
assert.ok(session.includes("publishableKey = 'fixture'")&&session.includes(origin+'/auth/v1/token'));

async function scenario(browser,width,height,role='owner'){
  const ctx=await browser.newContext({viewport:{width,height},isMobile:width<600,hasTouch:width<600,
    serviceWorkers:'block',timezoneId:'America/Los_Angeles'});
  const {defaults}=await import('../welcome-kit.mjs');
  const config={...defaults(),enabled:true,faqEnabled:false,ack:true};
  const fixture={config,revision:7,stats:{tests:2}};
  const errors=[],prompts=[],tests=[];
  let reads=0,accept=false,receipt,hold;
  if(role!=='guest')await ctx.addInitScript(key=>{
    localStorage.setItem(key,JSON.stringify({refreshToken:'fixture'}));
  },sessionKey);
  await ctx.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url()),p=u.pathname;
    const deny=reason=>{errors.push(reason);return route.abort()};
    if(u.origin!==origin)return deny('Unexpected external request');
    if(req.method()==='GET'&&/^\/[a-z-]+\.(html|css|m?js)$/.test(p)){
      const local=path.join(root,p);
      const contentType=mime[p.split('.').at(-1)]+'; charset=utf-8';
      if(p==='/bot-calendar-session.js')return route.fulfill({body:session,contentType});
      if(fs.existsSync(local))return route.fulfill({path:local,contentType});
    }
    if(req.method()!=='POST'||role==='guest')return deny('Unexpected request or guest operation');
    const body=req.postDataJSON();
    if(p==='/auth/v1/token'&&body.refresh_token==='fixture'){
      return route.fulfill({json:{access_token:'fixture',refresh_token:'fixture'}});
    }
    if(req.headers().authorization!=='Bearer fixture')return deny('Unexpected session');
    if(p===settings&&body.action==='read'){
      reads++;
      return role==='owner'?route.fulfill({json:fixture}):route.fulfill({status:403,json:{}});
    }
    if(p===send&&body.action==='test'&&role==='owner'){
      tests.push(body);
      if(hold)await hold;
      if(receipt==='offline')return route.abort('connectionreset');
      return route.fulfill({json:{...fixture,test:receipt}});
    }
    return deny('Unexpected action, including any settings write');
  });
  try{
    const page=await ctx.newPage();
    page.setDefaultTimeout(6000);
    page.on('pageerror',e=>errors.push(e.message));
    page.on('dialog',d=>{prompts.push(d.message());return accept?d.accept():d.dismiss()});
    const at=s=>page.locator(s);
    const text=s=>at(s).innerText();
    const fit=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),
      'Horizontal overflow at '+width+'px');
    const visibleAnswer=async expected=>{
      await at('#response').waitFor();
      assert.ok((await text('#response')).includes(expected),'Unexpected FAQ or acknowledgement answer');
      await page.waitForFunction(()=>{
        const rect=document.querySelector('#response').getBoundingClientRect();
        const bar=document.querySelector('#bar').getBoundingClientRect();
        return rect.top>=Math.max(0,bar.bottom)-1&&rect.bottom<=innerHeight+1;
      });
    };
    await page.goto(url);
    if(role!=='owner'){
      await at('#gate').waitFor();
      assert.ok(await at('#desk').isHidden()&&await at('#save').isDisabled());
      assert.equal(reads,role==='guest'?0:1);
      assert.deepEqual(tests,[]);
      assert.deepEqual(errors,[]);
      return;
    }
    await at('#joinSize').waitFor();
    const size=at('#joinSize'),first=at('#sample'),second=at('#secondName'),test=at('#test');
    const faqButton=at('#keys button').filter({hasText:/Group FAQ/i});
    await at('#showWelcome').click();
    assert.equal(await size.inputValue(),'1');
    assert.ok(await second.isHidden());
    await first.fill('Avery <guest> @');
    assert.match(await text('#bubble'),/Avery guest!/);
    assert.equal(await at('#bubble *').count(),0);
    assert.equal(await faqButton.count(),0,'Automatic preview respects the saved FAQ switch');
    assert.equal(await at('#keys a').count(),3);
    await at('#keys button').filter({hasText:/read the rules/i}).click();
    await visibleAnswer('records nothing');
    await fit();

    await size.selectOption('2');
    for(const input of [size,first,second])assert.ok((await input.boundingBox()).height>=44);
    await first.fill('Avery');
    await second.fill('Terry');
    assert.match(await text('#bubble'),/Avery & Terry!/);
    const next=at('#nextGreeting');
    for(let step=1;step<=config.messages.length;step++){
      const index=step%config.messages.length;
      await next.click();
      assert.equal(await at('#variant').inputValue(),String(index));
      assert.equal(await at('#bubble').textContent(),config.messages[index].replace('{name}','Avery & Terry'));
      assert.ok(await at('#save').isDisabled(),'Previewing a variant must not mark settings as changed');
    }
    await first.fill('A'.repeat(40));
    await second.fill('B'.repeat(40));
    assert.ok((await text('#bubble')).includes('A'.repeat(28)+' & '+'B'.repeat(28)+'!'));
    await fit();
    await size.selectOption('group');
    assert.match(await text('#bubble'),/new PinePals!/);
    assert.doesNotMatch(await text('#bubble'),/AAAA|BBBB/);
    await at('#showTest').click();
    assert.match(await text('#bubble'),/New PinePal!/);
    assert.match(await text('#previewTopic'),/MAIN CHAT.*TEST GROUP/i);
    assert.ok(await first.isHidden()&&await second.isHidden());
    assert.equal(await faqButton.count(),1,'A sample offers the FAQ even when disabled for welcomes');
    await faqButton.click();
    await at('#keys button').filter({hasText:config.faq[0].label}).first().waitFor();
    assert.equal(await at('#keys a').count(),3,'Opening the sample FAQ keeps its guide links');
    await at('#showFaq').click();
    assert.match(await text('#previewTopic'),/PINEAPPLE GAMES.*FAQ/i);
    assert.ok(await next.isHidden());
    const questions=at('#keys button');
    assert.equal(await questions.count(),8);
    for(const [i,item] of config.faq.entries()){
      const btn=questions.nth(i);
      assert.equal(await btn.innerText(),item.label);
      await btn.click();
      await visibleAnswer(item.answer);
    }
    await fit();
    assert.equal(reads,1);
    assert.deepEqual(tests,[],'Local previews must never request delivery');
    assert.deepEqual(prompts,[]);

    await at('#showTest').click();
    await test.click();
    assert.equal(prompts.length,1);
    assert.match(prompts[0],/New PinePal.*test group/i);
    assert.deepEqual(tests,[],'Declining confirmation sends nothing');
    accept=true;
    for(const result of ['partial','failed',undefined,'unknown','offline','sent']){
      receipt=result;
      if(result==='sent')await next.click();
      const n=tests.length,dialogs=prompts.length;
      let release;
      hold=new Promise(resolve=>release=resolve);
      const start=page.waitForRequest(req=>req.url()===origin+send);
      try{
        await test.evaluate(button=>{button.click();button.click()});
        await start;
        assert.ok(await test.isDisabled(),'A second click must be blocked while sending');
      }finally{release();hold=null}
      await at('#reload:enabled').waitFor();
      assert.equal(prompts.length,dialogs+1);
      assert.equal(tests.length,n+1);
      assert.deepEqual(tests[n],{action:'test',index:result==='sent'?1:0,revision:7});
      if(result==='sent'){
        assert.ok(await test.isEnabled());
        assert.match(await text('#message'),/sent/i);
        break;
      }
      assert.match(await text('#message'),/check.*test group/i);
      assert.ok(await test.isDisabled(),'Block further sends after '+String(result));
      await at('#showWelcome').click();
      await at('#showTest').click();
      await test.evaluate(button=>button.click());
      assert.equal(prompts.length,dialogs+1,'Switching tabs must preserve the send lock');
      assert.equal(tests.length,n+1);
      if(result==='offline'){
        const original=await at('#greeting').inputValue();
        await at('#greeting').fill('A local edit for {name}');
        assert.ok(await at('#save').isEnabled(),'The sample lock should not prevent editing settings');
        await at('#greeting').fill(original);
        assert.ok(await test.isDisabled(),'The sample lock persists after editing');
      }
      await at('#reload').click();
      await at('#test:enabled').waitFor();
      assert.equal(reads,n+2);
      await at('#showTest').click();
    }

    await at('#showWelcome').click();
    if(!await at('#faqLabel').isVisible())await at('#faq summary').click();
    assert.ok((await at('#faqLabel').boundingBox()).height>=44);
    await size.selectOption('2');
    await first.fill('Fixture A');
    await second.fill('Fixture B');
    await at('#showFaq').click();
    await at('#keys button').first().click();
    await visibleAnswer(config.faq[0].answer);
    await page.evaluate(key=>{
      localStorage.removeItem(key);
      window.dispatchEvent(new StorageEvent('storage',{key,newValue:null}));
    },sessionKey);
    await at('#gate').waitFor();
    assert.ok(await at('#desk').isHidden()&&await test.isDisabled());
    for(const input of [first,second,at('#greeting'),at('#faqAnswer')])assert.equal(await input.inputValue(),'');
    for(const id of ['keys','bubble','response'])assert.equal(await at('#'+id).textContent(),'');
    assert.deepEqual(errors,[]);
    console.log('Welcome, FAQ, sample receipt and logout checks passed at '+width+'px');
  }finally{await ctx.close()}
}
module.exports=(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,
    args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
  try{
    for(const role of ['guest','denied'])await scenario(browser,390,800,role);
    for(const [w,h] of [[320,650],[390,800],[1280,850]])await scenario(browser,w,h);
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
