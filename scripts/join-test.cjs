// Run with Node and Playwright. Every request is intercepted. No live messages,
// website requests, Supabase calls, or operating system clipboard writes.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const site = 'https://thepineapplelounge.co.uk';
const files = new Set(['/index.html', '/join.html', '/game-rules.html', '/join.css', '/join.js',
  '/assets/avatars/default-pineapple.jpg', '/assets/join-couple.webp']);

(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined});
  try {
    const external = [], errors = [];
    const context = await browser.newContext();
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === site && files.has(url.pathname)) return route.fulfill({path: path.join(root,url.pathname)});
      if (url.origin === site && url.pathname === '/favicon.ico') return route.fulfill({status:204});
      if (!url.href.includes('/rest/v1/game_catalogue?')) external.push(url.origin + url.pathname);
      return route.abort();
    });
    context.on('page', page => page.on('pageerror', error => errors.push(error.message)));
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {value:{writeText:async text => {
        if(window.noCopy) throw Error('denied');
        window.copied = text;
      }}});
      Object.defineProperty(navigator, 'share', {value:async data => {window.shared = data;}});
    });
    const page = await context.newPage();
    page.setDefaultTimeout(4500);
    const visible = id => page.locator('#'+id).isVisible();
    const confirm = async p => {
      await p.check('#agree');
      await p.click('#review button');
      assert(await p.isVisible('#ready'));
    };
    const fits = async p => assert(await p.evaluate(() =>
      document.documentElement.scrollWidth <= innerWidth &&
      [...document.images].every(image => image.naturalWidth > 0)
    ));
    for (const [width,height] of [[320,568],[390,844],[1440,900]]) {
      const viewport = {width,height};
      await page.setViewportSize(viewport);
      await page.goto(site+'/index.html');
      await fits(page);
      await page.click('a[href="join.html"]');
      await page.waitForLoadState();
      assert(await visible('individual'));
      await fits(page);
      await page.click('#review button');
      assert(!await visible('ready'), 'agreement required');
      await confirm(page);
      assert(!await visible('share'));
      assert.match(await page.inputValue('#message'), /as an individual/);
      await page.click('[data-copy="message"]');
      assert.equal(await page.evaluate(()=>window.copied),await page.inputValue('#message'));
      await page.click('#back');
      await page.check('#agree');
      await page.check('[value=couple]');
      assert(!await page.isChecked('#agree'), 'switching modes clears agreement');
      assert.match(await page.innerText('#couple'), /separate Telegram account/);
      await fits(page);
      await confirm(page);
      await fits(page);
      assert(await visible('share'));
      const invite = await page.inputValue('#link');
      const message = await page.inputValue('#message');
      assert.match(invite, /^https:\/\/thepineapplelounge\.co\.uk\/join\.html#couple=[0-9A-F]{12}$/);
      const ref = invite.split('=')[1];
      const code = ref.slice(0,6)+'-'+ref.slice(6);
      assert(message.includes(code));
      await page.click('[data-share="link"]');
      assert.deepEqual(await page.evaluate(()=>window.shared),{url:invite});
      await page.click('[data-share="message"]');
      assert.deepEqual(await page.evaluate(()=>window.shared),{text:message});
      await page.click('[data-copy="link"]');
      assert.equal(await page.evaluate(()=>window.copied),invite);
      await page.evaluate(()=>{window.noCopy=true;});
      await page.click('[data-copy="message"]');
      assert.match(await page.innerText('#messageStatus'), /Copy option/);
      await page.reload();
      assert(!await page.isChecked('#agree'));
      await confirm(page);
      assert.equal(await page.inputValue('#link'), invite);
      const partner = await context.newPage();
      await partner.setViewportSize(viewport);
      await partner.goto(invite);
      assert(await partner.isChecked('[value=couple]'));
      assert(!await partner.isChecked('#agree'), 'partner must choose independently');
      await confirm(partner);
      assert(!await partner.isVisible('#share'));
      assert((await partner.inputValue('#message')).includes(code));
      await fits(partner);
      assert.deepEqual(await partner.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0]);
      await partner.close();
      await page.goto(site+'/join.html#couple=broken');
      await page.waitForSelector('#invalid');
      assert(!await visible('join'));
      await page.click('#invalid a');
      await page.waitForSelector('#individual');
      assert.equal(await page.locator('.accept a').getAttribute('href'),'game-rules.html#group');
      await page.goto(site+'/game-rules.html#group');
      assert.match(await page.innerText('#groupPanel'),/separate Telegram account/);
      console.log(width, 'individual, couple, partner, agreement, sharing and recovery passed');
    }
    assert.deepEqual(external,[]);
    assert.deepEqual(errors,[]);
  } finally {
    await browser.close();
  }
})().catch(error => {console.error(error);process.exitCode=1;});
