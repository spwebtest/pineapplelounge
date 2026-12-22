/* Offline owner-task checks. Only the browser's isolated fixture storage is used. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const read = name => fs.readFileSync(path.resolve(__dirname,'..',name), 'utf8');
const base = 'https://tasks.test/';
const key = 'pineapple.admin.owner.tasks.v1';
const styles = read('admin.html').split('</head>')[0].match(/<style[^>]*>[\s\S]*?<\/style>/g).join('');
const html = `<!doctype html><html data-pine-management="admin"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${styles}
<style>${read('admin-desktop.css')} ${read('pineapple-management.css')} ${read('admin-tasks.css')}</style>
</head><body><main><section id="dashboard">
<div id="tasks"></div><div id="backup"></div></section></main>
<script>${read('admin-tasks.js')}</script>
<script>PineAdminTasks.mount(document.getElementById('tasks'), n => window.openTasks = n);
PineAdminTasks.backup(document.getElementById('backup'));</script></body></html>`;

module.exports = (async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH});
  try {
    for (const width of [320, 390, 1440]) {
      const context = await browser.newContext({viewport:{width,height:860},hasTouch:width<800});
      await context.route('**/*', r => r.request().url() === base
        ? r.fulfill({body: html,contentType:'text/html'}) : r.abort());
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', err => errors.push(err.message));
      page.on('dialog', d => d.accept());
      const task = page.getByRole('textbox',{name:'Task'});
      const button = name => page.getByRole('button',{name,exact:true});
      const count = async expected => assert.equal(await page.evaluate(() => window.openTasks),expected);
      const rows = page.locator('#tasks > ul li');
      const upload = page.locator('#backup input');
      const load = buffer => upload.setInputFiles({name:'tasks.json',mimeType:'application/json',buffer});
      const add = async (title, level='Normal') => {
        await task.fill(title);
        await page.getByLabel('Priority').selectOption(level);
        await button('Add').click();
      };
      await page.goto(base);
      await count(0);
      await add('   ');
      await count(0);
      await add('Check artwork','Low');
      await add('Check message','High');
      await count(2);
      assert.equal(await rows.first().locator('label').textContent(),'Check message');
      await task.fill('Draft');
      await button('Edit Check artwork').click();
      await task.fill('Revised');
      await button('Cancel').click();
      assert.equal(await task.inputValue(),'Draft');
      await button('Edit Check artwork').click();
      await task.fill('Revised');
      await button('Save').click();
      await page.reload();
      await page.getByRole('checkbox',{name:'Revised'}).click();
      await count(1);
      await page.locator('#tasks details summary').click();
      await page.getByRole('checkbox',{name:'Revised'}).click();
      await count(2);
      await add('<img src=x onerror=alert(1)>'+'x'.repeat(120));
      assert.equal(await page.locator('#tasks img').count(),0);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const downloading = page.waitForEvent('download');
      await button('Download tasks').click();
      const file = await downloading;
      const saved = fs.readFileSync(await file.path());
      assert.equal(JSON.parse(saved).tasks.length,3);
      await button('Delete Revised').click();
      await count(2);
      await load(Buffer.from('{"format":"invalid","tasks":[]}'));
      await page.getByText('Choose a valid Pineapple task backup',{exact:false}).waitFor();
      await count(2);
      await load(saved);
      await page.locator('#backup [role=status]').filter({hasText:'Restored 1 task'}).waitFor();
      await count(3);
      await load(saved);
      await page.getByText('No new tasks in this backup.').waitFor();
      await count(3);
      const other = await context.newPage();
      await other.goto(base);
      await other.getByRole('textbox').fill('Shared');
      await other.getByRole('button',{name:'Add',exact:true}).click();
      await page.waitForFunction(() => window.openTasks === 4);
      await other.close();
      await page.evaluate(key => localStorage.setItem(key,'broken'),key);
      await page.reload();
      await add('Temporary');
      await count(1);
      assert.equal(await page.evaluate(key => localStorage.getItem(key),key),'broken');
      assert.match(await page.locator('.pa-storage').textContent(),/could not be read/);
      await page.evaluate(key => localStorage.removeItem(key),key);
      await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new Error('Unavailable'); }; });
      await page.reload();
      await add('No quota');
      await count(1);
      assert.match(await page.locator('.pa-storage').textContent(),/unavailable/);
      assert.deepEqual(errors,[]);
      await context.close();
      console.log('Personal tasks passed at',width);
    }
  } finally {
    await browser.close();
  }
})().catch(error => {console.error(error);process.exitCode=1;});
