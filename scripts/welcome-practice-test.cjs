// CHROMIUM_PATH=/path/to/chromium node scripts/welcome-practice-test.cjs
// Local rules and FAQ practice. Only the synthetic owner sign-in and read are allowed.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),origin='https://welcome-practice.invalid';
const sessionKey='pineapple.community.auth.v1';
const mime={js:'text/javascript',mjs:'text/javascript',html:'text/html',css:'text/css'};
const session=fs.readFileSync(path.join(root,'bot-calendar-session.js'),'utf8')
  .replace(/https:\/\/[\w.-]+\.supabase\.co/g,origin)
  .replace(/^const allowedOrigins = .*;$/m,"const allowedOrigins = new Set(['"+origin+"']);")
  .replace(/^const publishableKey = .*;$/m,"const publishableKey = 'fixture';");

async function check(browser,width,height,guest=false){
  const ctx=await browser.newContext({viewport:{width,height},isMobile:width<600,
    hasTouch:width<600,serviceWorkers:'block'});
  try{
    const {defaults}=await import('../welcome-kit.mjs');
    const config={...defaults(),enabled:false,faqEnabled:false,ack:false};
    const stats={welcomed:3,acknowledged:1,tests:2,failed:0};
    const errors=[],calls=[];
    if(!guest)await ctx.addInitScript(key=>localStorage.setItem(key,'{"refreshToken":"fixture"}'),sessionKey);
    await ctx.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url()),file=url.pathname.slice(1);
      try{
        assert.equal(url.origin,origin);
        if(req.method()==='GET'){
          assert.match(file,/^[a-z0-9-]+\.(css|html|m?js)$/);
          const body=file==='bot-calendar-session.js'?session:fs.readFileSync(path.join(root,file),'utf8');
          return route.fulfill({body,contentType:mime[file.split('.').pop()]+'; charset=utf-8'});
        }
        assert.ok(!guest);
        assert.equal(req.method(),'POST');
        calls.push(file);
        if(file==='auth/v1/token'){
          assert.deepEqual(req.postDataJSON(),{refresh_token:'fixture'});
          return route.fulfill({json:{refresh_token:'fixture',access_token:'fixture'}});
        }
        assert.equal(file,'rest/v1/rpc/pine_welcome_owner_v1');
        assert.equal(req.headers().authorization,'Bearer fixture');
        assert.deepEqual(req.postDataJSON(),{action:'read'});
        return route.fulfill({json:{config,stats,revision:5}});
      }catch(e){errors.push(e.message);return route.abort();}
    });
    const page=await ctx.newPage(),at=s=>page.locator(s);
    page.setDefaultTimeout(5500);
    page.on('pageerror',e=>errors.push(e.message));
    page.on('dialog',d=>{errors.push('Unexpected confirmation');return d.dismiss();});
    await page.goto(origin+'/bot-welcome.html#practice');
    const controls=at('#practiceControls'),actor=at('#practiceActor'),age=at('#practiceAge');
    if(guest){
      await at('#gate').waitFor();
      assert.ok(await at('#desk').isHidden()&&await controls.isHidden());
      assert.deepEqual(calls,[]);
      assert.deepEqual(errors,[]);
      return;
    }
    const count=async text=>assert.ok((await at('#practiceCount').innerText()).includes(text));
    const ack=async(pattern,n)=>{
      await at('#keys button').filter({hasText:/read the rules/i}).click();
      assert.match(await at('#response').innerText(),pattern);
      await count(n);
    };
    const enter=async()=>{
      if(await at('#joinSize').isHidden())await at('#showWelcome').click();
      if(await controls.isHidden())await at('#showPractice').click();
      await controls.waitFor();
    };
    const fit=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await controls.waitFor();
    assert.ok(await at('#test').isHidden());
    assert.ok(await at('#test').isDisabled());
    await at('#test').evaluate(button=>button.click());
    const original=await at('#sample').inputValue();
    const initial=await at('#stats').innerText();
    await ack(/thanks/i,'1 of 1');
    await ack(/already/i,'1 of 1');
    await at('#joinSize').selectOption('2');
    await at('#sample').fill('Practice one');
    await at('#secondName').fill('Practice two');
    await actor.selectOption('other');
    await ack(/new member/i,'0 of 2');
    await actor.selectOption('first');
    assert.ok(await at('#response').isHidden());
    await age.selectOption('expired');
    await ack(/seven days/i,'0 of 2');
    await age.selectOption('within');
    await ack(/thanks/i,'1 of 2');
    await actor.selectOption('second');
    await ack(/thanks/i,'2 of 2');
    await actor.selectOption('first');
    await ack(/already/i,'2 of 2');
    await at('#keys button').filter({hasText:/Group FAQ/i}).click();
    for(const {label,answer} of config.faq){
      await at('#keys button').filter({hasText:label}).click();
      assert.equal(await at('#response').textContent(),answer);
      assert.ok(!(await at('#bubble').innerText()).includes(answer));
    }
    await ack(/already/i,'2 of 2');
    await fit();
    await at('#practiceReset').click();
    await count('0 of 2');
    await at('#joinSize').selectOption('group');
    await actor.selectOption('third');
    await ack(/thanks/i,'1 of 3');
    await at('#showTest').click();
    assert.ok(await controls.isHidden()&&await at('#test').isVisible());
    assert.equal(await at('#sample').inputValue(),original);
    assert.equal(await at('#joinSize').inputValue(),'1');
    assert.equal(await at('#practiceActor option').count(),0);
    assert.equal(await at('#practiceCount').textContent(),'');
    assert.ok(await at('#save').isDisabled());
    if(await at('#faqAnswer').isHidden())await at('#faq summary').click();
    const draft='Draft reply <b>only for the person who tapped</b>';
    await at('#faqAnswer').fill(draft);
    await enter();
    await at('#keys button').filter({hasText:/Group FAQ/i}).click();
    await at('#keys button').filter({hasText:config.faq[0].label}).click();
    assert.equal(await at('#response').textContent(),draft);
    assert.equal(await at('#response b').count(),0);
    assert.equal(await at('#stats').innerText(),initial);
    for(const id of ['enabled','faqEnabled','ack'])assert.ok(!await at('#'+id).isChecked());
    await fit();
    await at('#sample').fill('Temporary');
    await ack(/thanks/i,'1 of 1');
    await at('#showPractice').click();
    assert.ok(await controls.isHidden()&&await at('#response').isHidden());
    assert.equal(await at('#sample').inputValue(),original);
    assert.equal(await at('#practiceCount').textContent(),'');
    await at('header a[href="#practice"]').click();
    await controls.waitFor();
    await count('0 of 1');
    await at('#faqAnswer').fill('\u200B');
    await at('#save').click();
    assert.match(await at('#message').innerText(),/private answer/);
    assert.ok(await at('#faqAnswer').evaluate(el=>el===document.activeElement));
    await at('#faqAnswer').fill(draft);
    await at('#faqLabel').fill(' GETTING   STARTED ');
    await at('#checkLabel').click();
    assert.match(await at('#checkIssues button').innerText(),/same button label/);
    await at('#checkIssues button').click();
    assert.ok(await at('#faqLabel').evaluate(el=>el===document.activeElement));
    await at('#faqLabel').fill(config.faq[1].label);
    await at('#faqChoice').selectOption('0');
    await at('#faqLabel').fill(config.faq[0].label);
    assert.equal(await at('#checkIssues button').count(),0);
    await enter();
    await ack(/thanks/i,'1 of 1');
    await page.evaluate(key=>{
      localStorage.removeItem(key);
      window.dispatchEvent(new StorageEvent('storage',{key,newValue:null}));
    },sessionKey);
    await at('#gate').waitFor();
    assert.ok(await controls.isHidden());
    assert.equal(await at('#faqAnswer').inputValue(),'');
    for(const id of ['response','keys','bubble','stats','practiceActor','practiceCount','checkIssues'])assert.equal(await at('#'+id).textContent(),'');
    assert.deepEqual(calls,['auth/v1/token','rest/v1/rpc/pine_welcome_owner_v1']);
    assert.deepEqual(errors,[]);
    console.log('Rules and private FAQ practice passed at '+width+'px');
  }finally{await ctx.close();}
}

module.exports=(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,
    args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
  try{
    await check(browser,390,800,true);
    for(const [w,h] of [[320,650],[390,800],[1280,860]])await check(browser,w,h);
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
