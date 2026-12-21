/* Management theme smoke test, isolated from live data and bot actions. */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const root = path.resolve(__dirname, '..');
const files = fs.readdirSync(root).filter(p => p.endsWith('.html'));
const pages = files.filter(p => /data-pine-management=/.test(fs.readFileSync(path.join(root,p),'utf8')));
assert.ok(pages.length >= 30, 'Management opt-in inventory unexpectedly small');
for (const name of ['index.html','schedule.html','games.html','game-format-builder.html','daily-pineapple.html','horse-race.html','scores-and-tallies.html']) {
  assert.ok(!pages.includes(name), name + ' must retain presentation styling');
}
const server = http.createServer((req,res) => {
  const file = path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end();}
  res.setHeader('Content-Type', file.endsWith('.css')?'text/css':file.endsWith('.html')?'text/html; charset=utf-8':'application/octet-stream');
  fs.createReadStream(file).pipe(res);
});
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch();
  try {
    for (const width of [390,1440]) {
      const context=await browser.newContext({viewport:{width,height:900},javaScriptEnabled:false,isMobile:width===390,hasTouch:width===390});
      await context.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
      const page=await context.newPage();
      for (const name of pages) {
        const response=await page.goto(base+'/'+name,{waitUntil:'load'});
        assert.ok(response.ok(),name);
        const actual=await page.evaluate(()=>{
          const css=[...document.styleSheets].find(s=>s.href?.includes('pineapple-management.css'));
          return {bg:getComputedStyle(document.body).backgroundColor, rules:css?.cssRules.length||0,
            hidden:[...document.querySelectorAll('[hidden]')].every(e=>getComputedStyle(e).display==='none')};
        });
        assert.ok(actual.rules>10,name+' missing shared CSS');
        assert.equal(actual.bg,'rgb(243, 242, 248)',name+' page background');
        assert.ok(actual.hidden,name+' hidden controls must remain hidden');
      }
      await page.goto(base+'/game-media-lab.html');
      const stage=await page.locator('.stage').first().evaluate(e=>getComputedStyle(e).backgroundImage);
      assert.match(stage,/radial-gradient/,'media preview retains its gradient');
      await page.goto(base+'/community-planning.html');
      await page.evaluate(()=>document.body.classList.add('screenshotView'));
      assert.notEqual(await page.evaluate(()=>getComputedStyle(document.body).backgroundColor),'rgb(243, 242, 248)','screenshot mode retains previous style');
      console.log(width, pages.length+' management pages checked');
      await context.close();
    }
  } finally {await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
