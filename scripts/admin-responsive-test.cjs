/* Isolated layout regression: never reads or changes production data. */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const admin = fs.readFileSync(path.join(root, 'admin.html'), 'utf8');
for(const file of ["community-planning.html","daily-theme-picker.html","game-prompt-maker.html","attendance-weekly-test.html","pinepal-media-factory.html","pinepal-avatar-lab.html","pinepal-encounter-lab.html","animation-engine-ideas.html"]){
  const source=fs.readFileSync(path.join(root,file),'utf8');
  assert.ok(source.includes('class="compact-tool '),file+' missing compact marker');
  assert.ok(source.includes('admin-desktop.css?v=20261218-2'),file+' missing versioned stylesheet');
}
const fixtureId = admin.match(/scott=auth\.user\.id==='([^']+)'/)[1];
const mime = {'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg'};
const server = http.createServer((req,res)=>{
  const file=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end();}
  res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');
  fs.createReadStream(file).pipe(res);
});
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch();
  try {
    for (const width of [390,1024,1440]) {
      const mobile=width===390;
      const context=await browser.newContext({viewport:{width,height:900},isMobile:mobile,hasTouch:mobile});
      await context.route('**/*', async route=>{
        const url=route.request().url();
        if(url.startsWith(base+'/'))return route.continue();
        const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS','content-range':'*/0'};
        if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
        if(url.includes('/auth/v1/token'))return route.fulfill({json:{user:{id:fixtureId},refresh_token:'local-fixture',access_token:'local-fixture'},headers});
        if(url.includes('/rest/v1/')||url.includes('/storage/v1/'))return route.fulfill({json:[],headers});
        return route.abort();
      });
      await context.addInitScript(()=>localStorage.setItem('pineapple.community.auth.v1',JSON.stringify({refreshToken:'local-fixture'})));
      const page=await context.newPage();
      for(const [url,nav,ready] of [
        ['admin.html?workspace=Creative&organiser=1','#creative-studio > .hub-body > .manager-tabs','#centralGameOrganiser'],
        ['admin.html?workspace=Games','#hubWorkspaceNav','#unifiedGames'],
        ['game-media-lab.html?workspace=audio','.media-nav','#audioWorkshop'],
        ['game-artwork-library.html','.artTabs','.artTabs']
      ]){
        await page.goto(base+'/'+url,{waitUntil:'load'});
        await page.locator(ready).waitFor({state:'visible',timeout:15000});
        const bar=page.locator(nav).first();
        await bar.waitFor({state:'visible'});
        const result=await bar.evaluate(e=>({display:getComputedStyle(e).display,button:e.querySelector('button,a').getBoundingClientRect().height,scroll:document.documentElement.scrollWidth,viewport:innerWidth}));
        console.log(width,url,result);
        if(!mobile){
          assert.equal(result.display,'flex','Desktop navigation should be horizontal');
          assert.ok(result.button<=42,'Desktop navigation is too tall');
        } else {
          assert.ok(result.button>=40,'Mobile navigation must retain large tap targets');
        }
        assert.ok(result.scroll<=result.viewport+2,'Page has horizontal overflow');
        if(url.includes('organiser=1')){
          for(const name of ['Bulk assign','Missing assignments','Engine review','Edit a game']){
            const b=page.getByRole('button',{name,exact:true});
            await b.click();
            assert.equal(await b.getAttribute('aria-pressed'),'true');
          }
        }
        if(url.includes('workspace=Games')){
          const hub=page.locator('#hubWorkspaceNav');
          for(const name of ['Creative','Schedule','Community','Admin','Games']){
            const b=hub.locator('[data-workspace="'+name+'"]');
            await b.click();
            assert.equal(await b.getAttribute('aria-pressed'),'true');
            if(name==='Schedule'){
              assert.equal(await b.textContent(),'Schedule & Bot');
              const scope=page.locator('#bot-hub-heading').locator('..');
              for(const id of ['schedule-planning','schedule-posts','schedule-live','schedule-settings']){
                assert.ok(await scope.locator('#'+id).isVisible(),id+' missing or hidden');
              }
              assert.ok(await scope.locator('#schedule-today').isVisible());
              const expected={
                'schedule-today':['community-planning.html?view=today'],
                'schedule-planning':['community-planning.html','community-planning.html?view=prepare','community-planning.html?view=games','community-planning.html?view=themes','schedule.html'],
                'schedule-posts':['bot-game-week.html','bot-teaser-week.html','bot-management.html#automation','attendance-weekly-test.html','telegram-poll-builder.html','community-planning.html?view=clubs&packs=1','bot-management.html#edition'],
                'schedule-live':['bot-host-console.html','bot-lobby.html','bot-lock-in.html','bot-management.html#quickie'],
                'schedule-settings':['bot-posting-settings.html','bot-welcome.html','bot-management.html#activity','bot-management.html']
              };
              for(const [id,hrefs] of Object.entries(expected)){
                const links=scope.locator('#'+id+' .schedule-tool-link');
                assert.deepEqual(await links.evaluateAll(es=>es.map(e=>e.getAttribute('href'))),hrefs);
                for(const href of hrefs)assert.equal(await scope.locator('a[href="'+href+'"]').count(),1,href+' must be unique');
              }
              assert.equal(await scope.locator('.schedule-tool-link').count(),21);
              const layout=await scope.locator('.schedule-workspace-grid').evaluate(e=>({columns:getComputedStyle(e).gridTemplateColumns.split(' ').length,minHeight:Math.min(...Array.from(e.querySelectorAll('a')).map(a=>a.getBoundingClientRect().height))}));
              assert.equal(layout.columns,mobile?1:2);
              assert.ok(layout.minHeight>=44,'Schedule links must have usable touch targets');
              for(const href of ['community-planning.html?view=themes','attendance-weekly-test.html','bot-management.html','bot-posting-settings.html','bot-teaser-week.html','community-planning.html?view=prepare']){
                const link=scope.locator('a[href="'+href+'"]');
                assert.equal(await link.count(),1,href+' must have one canonical shortcut');
                assert.ok(await link.isVisible(),href+' missing in Schedule & Bot');
              }
              assert.ok(!(await page.locator('a[href="community-planning.html?view=clubs"]').first().isVisible()));
              assert.ok(await scope.getByText('Main group posting on hold.',{exact:true}).isVisible());
              assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
            }
            if(name==='Admin'){
              assert.equal(await hub.locator('[data-workspace="To-Do"]').count(),0,'To-Do should be consolidated into Admin');
              assert.ok(await page.locator('#hubTodoWorkspace a[href="community-planning.html?view=approvals"]').isVisible());
              assert.ok(await page.locator('#hubTodoWorkspace #pineTodo').isVisible());
              assert.ok(await page.locator('#dashboard > a[href="website-guide.html"]').isVisible());
              assert.ok(await page.locator('#dashboard .section-heading.forms').isVisible());
              assert.ok(!(await page.locator('#community-news-history').isVisible()));
              assert.ok(!(await page.locator('#community-workflow').isVisible()));
              const toggle=page.locator('#pineTodoToggle');
              if(await toggle.getAttribute('aria-expanded')!=='true')await toggle.click();
              await page.locator('#pineTodoUnassigned').click();
              assert.equal(await hub.locator('[data-workspace="Games"]').getAttribute('aria-pressed'),'true','task link must open the Games workspace');
            }
            if(name==='Community'){
              for(const href of ['community-planning.html?view=history','daily-pineapple.html','racing-post.html']){
                assert.ok(await page.locator('#community-news-history a[href="'+href+'"]').isVisible(),href+' missing in Community');
              }
              const workflow=page.locator('#community-workflow');
              assert.ok(await workflow.isVisible());
              if(await workflow.getAttribute('open')===null)await workflow.locator('summary').click();
              await workflow.locator('a[href="#unifiedGames"]').click();
              assert.equal(await hub.locator('[data-workspace="Games"]').getAttribute('aria-pressed'),'true','workflow Play must open Games');
              await b.click();
              for(const href of ['community-planning.html?view=clubs','community-planning.html?view=socials','community-planning.html?view=organisers','community-planning.html?abroad=1']){
                assert.ok(await page.locator('a.tile[href="'+href+'"]').first().isVisible(),href+' missing in Community');
              }
              for(const href of ['community-toolkit.html','photo-toolkit.html']){
                assert.ok(await page.locator('#community-toolkit a[href="'+href+'"]').isVisible());
              }
            }
            if(name==='Creative'){
              const tabs=page.locator('#creative-studio > .hub-body > .manager-tabs');
              for(const label of ['Artwork','Content','Audio & effects','Games']){
                const tab=tabs.getByRole('button',{name:label,exact:true});
                await tab.click();
                assert.equal(await tab.getAttribute('aria-pressed'),'true');
              }
            }
          }
        }
        if(url.includes('workspace=audio')){
          await page.getByRole('button',{name:'Batch editor',exact:true}).click();
          await page.getByRole('button',{name:'Single clip',exact:true}).click();
        }
      }
      await page.goto(base+'/admin.html#bot-hub-heading',{waitUntil:'load'});
      await page.locator('#schedule-planning').waitFor({state:'visible'});
      assert.equal(await page.locator('#hubWorkspaceNav [data-workspace="Schedule"]').getAttribute('aria-pressed'),'true','legacy Bot Hub backlink should select Schedule');
      await page.goto(base+'/admin.html?workspace=To-Do',{waitUntil:'load'});
      await page.locator('#hubTodoWorkspace').waitFor({state:'visible'});
      assert.equal(await page.locator('#hubWorkspaceNav [data-workspace="Admin"]').getAttribute('aria-pressed'),'true','old To-Do link now opens Admin');
      await context.close();
    }
    // Restricted guest retains their existing limited navigation; owner-only reorganisation never runs.
    const coralId=admin.match(/coral=auth\.user\.id==='([^']+)'/)[1];
    const guest=await browser.newContext({viewport:{width:390,height:900}});
    await guest.route('**/*',async route=>{
      const url=route.request().url();
      if(url.startsWith(base+'/'))return route.continue();
      const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS','content-range':'*/0'};
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
      if(url.includes('/auth/v1/token'))return route.fulfill({json:{user:{id:coralId},refresh_token:'local-guest',access_token:'local-guest'},headers});
      if(url.includes('/rest/v1/')||url.includes('/storage/v1/'))return route.fulfill({json:[],headers});
      return route.abort();
    });
    await guest.addInitScript(()=>localStorage.setItem('pineapple.community.auth.v1',JSON.stringify({refreshToken:'local-guest'})));
    const gp=await guest.newPage();
    await gp.goto(base+'/admin.html#bot-hub-heading',{waitUntil:'load'});
    await gp.locator('#dashboard').waitFor({state:'visible'});
    assert.equal(await gp.locator('#schedule-planning').count(),0);
    assert.ok(!(await gp.locator('#bot-hub-heading').isVisible()));
    assert.ok(await gp.getByText('Ecclesia Artwork Gallery',{exact:true}).isVisible());
    await guest.close();
  } finally {await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
