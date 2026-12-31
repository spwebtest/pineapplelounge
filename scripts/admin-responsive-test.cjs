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
const mime = {'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg'};
const server = http.createServer((req,res)=>{
  const file=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end();}
  res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');
  fs.createReadStream(file).pipe(res);
});
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try {
    for (const width of [390,1024,1440]) {
      const mobile=width===390;
      let unavailable=false,alertsUnavailable=false,pollUnavailable=false,themeFailures=1;
      const context=await browser.newContext({viewport:{width,height:900},isMobile:mobile,hasTouch:mobile});
      await context.route('**/*', async route=>{
        const url=route.request().url();
        if(url.startsWith(base+'/'))return route.continue();
        const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,HEAD,POST,OPTIONS','access-control-expose-headers':'content-range','content-range':'*/0'};
        if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
        if(url.includes('/auth/v1/token'))return route.fulfill({json:{user:{id:fixtureId},refresh_token:'local-fixture',access_token:'local-fixture'},headers});
        const u=new URL(url);
        const fixture=(data)=>route.fulfill({json:data,headers:{...headers,'content-range':'0-'+(data.length-1)+'/'+data.length}});
        if(u.pathname.endsWith('/rpc/pine_hub_v1')||u.pathname.endsWith('/functions/v1/pineapple-hub-clock-owner')){
          const isGame=u.pathname.endsWith('/pineapple-hub-clock-owner');
          if(isGame&&alertsUnavailable)return route.fulfill({status:503,headers});
          const a={area:'attendance',label:'CJs attendance poll',due:1798448400000,reason:'Delivery unconfirmed'};
          return route.fulfill({json:{overview:{alerts:isGame?[a,{...a,area:'teasers',label:'Morning Glory'}]:[a]}},headers});
        }
        if(u.pathname.endsWith('/game_catalogue')&&u.searchParams.get('select')==='readiness'){
          return fixture(['Ready','Testing','Development','Planned'].map(readiness=>({readiness})));
        }
        if(u.pathname.endsWith('/daily_themes')){
          if(unavailable)return route.fulfill({status:503,headers});
          const ready={owner_id:fixtureId,description:'Example',telegram_caption:'Example',is_ready:true,artwork:['media:'+fixtureId+'/sample.jpg']};
          return fixture([ready,{...ready,artwork:[]},{...ready,is_ready:false}]);
        }
        if(route.request().method()==='HEAD'){
          const selected=u.searchParams.get('status');
          const polls=u.pathname.endsWith('/telegram_poll_jobs');
          if(polls&&pollUnavailable)return route.fulfill({status:503,headers});
          const n=selected==='eq.cancelled'?6:selected==='eq.failed'?(polls?3:themeFailures):2;
          return route.fulfill({status:200,headers:{...headers,'content-range':'0-0/'+n}});
        }
        if(url.includes('/rest/v1/')||url.includes('/storage/v1/'))return route.fulfill({json:[],headers});
        return route.abort();
      });
      await context.addInitScript(()=>localStorage.setItem('pineapple.community.auth.v1',JSON.stringify({refreshToken:'local-fixture'})));
      const page=await context.newPage();
      page.setDefaultTimeout(8000);
      page.on('pageerror',err=>console.error('Page error',err.message,err.stack));
      async function expand(selector){
        const card=page.locator(selector);
        if(await card.getAttribute('open')===null)await card.locator(':scope > summary').click();
      }
      async function checkCards(selector,count){
        const result=await page.locator(selector+' .pa-columns').evaluate(e=>({
          columns:getComputedStyle(e).gridTemplateColumns.split(' ').length,
          count:e.querySelectorAll(':scope > details').length,
          width:document.documentElement.scrollWidth, viewport:innerWidth,
          clipped:[...e.querySelectorAll('a,summary,input,button,select')].filter(c=>c.offsetWidth&&c.getBoundingClientRect().right>innerWidth+2).map(c=>c.innerText)
        }));
        console.log(selector,result);
        assert.equal(result.columns,mobile?1:2);
        assert.equal(result.count,count);
        assert.ok(result.width<=result.viewport+2);
        assert.deepEqual(result.clipped,[]);
      }
      async function checkJump(root,id,count){
        const jump=page.locator(root+' .pa-jump');
        assert.equal(await jump.locator('option').count(),count+1);
        assert.ok(await jump.locator('button').isDisabled());
        await jump.locator('select').selectOption(id);
        await jump.locator('button').click();
        assert.equal(new URL(page.url()).hash,'#'+id);
        assert.ok(await page.locator('#'+id+'[open] > summary:focus').isVisible());
        assert.ok(await jump.evaluate(el=>[...el.children].every(item=>{
          const r=item.getBoundingClientRect();
          return r.height>=44 && r.left>=-1 && r.right<=innerWidth+1;
        })));
        if(id==='admin-maintenance'){
          for(const part of ['health','release','backup']){
            assert.ok(await page.locator('#admin-maintenance a[href="bot-release.html#'+part+'"]').isVisible());
          }
        }
      }
      async function checkOwnerSearch(){
        const input=page.locator('#hubToolSearch');
        const first=page.locator('#hubToolResults a').first();
        for(const [term,href] of [['system health','bot-release.html#health'],['release centre','bot-release.html#release'],
          ['bot backup','bot-release.html#backup'],['command manager','bot-commands.html']]){
          await input.fill(term);
          assert.equal(await first.getAttribute('href'),href,term);
        }
        await input.press('Escape');
      }
      if(process.env.ADMIN_HUBS_ONLY){
        await page.goto(base+'/admin.html?workspace=Admin');
        const attention=page.locator('#admin-attention');
        await attention.waitFor();
        const alert=attention.locator('a:has-text("Automation alerts") .pa-value');
        await alert.filter({hasText:/^2$/}).waitFor();
        assert.equal(await attention.locator('a:has-text("Automation alerts")').getAttribute('href'),'bot-management.html');
        await checkCards('#hubTodoWorkspace',6);
        await checkOwnerSearch();
        await checkJump('#hubTodoWorkspace','admin-maintenance',6);
        const themeFailuresShown=attention.locator('a:has-text("Failed theme posts") .pa-value');
        const pollFailuresShown=attention.locator('a:has-text("Failed poll posts") .pa-value');
        assert.equal(await themeFailuresShown.textContent(),'1');
        assert.equal(await pollFailuresShown.textContent(),'3');
        pollUnavailable=true;themeFailures=0;
        await page.locator('.pa-update button').click();
        await pollFailuresShown.filter({hasText:'—'}).waitFor();
        assert.equal(await themeFailuresShown.textContent(),'0');
        await page.getByText('Some checks unavailable',{exact:true}).waitFor();
        pollUnavailable=false;themeFailures=1;
        alertsUnavailable=true;
        await page.locator('.pa-update button').click();
        await alert.filter({hasText:/^1\+$/}).waitFor();
        await page.getByText('Some checks unavailable',{exact:true}).waitFor();
        alertsUnavailable=false;
        await page.locator('.pa-update button').click();
        await alert.filter({hasText:/^2$/}).waitFor();
        await page.locator('#hubWorkspaceNav [data-workspace="Community"]').click();
        await page.locator('#hubCommunityWorkspace').waitFor();
        await checkJump('#hubCommunityWorkspace','community-pinepals',7);
        for(const id of ['community-pinepals','community-clubs','community-themes','community-toolkit','community-news-history','community-achievements','health-fitness'])await expand('#'+id);
        for(const [section,href] of [['community-pinepals','join.html'],['community-pinepals','bot-welcome.html'],['community-clubs','attendance-weekly-test.html'],['community-clubs','community-planning.html?view=clubs&packs=1'],['community-themes','daily-theme-picker.html?posting=rules']])
          assert.ok(await page.locator('#'+section+' a[href="'+href+'"]').isVisible(),href);
        const links=await page.locator('#hubCommunityWorkspace a').evaluateAll(a=>a.map(x=>x.href));
        assert.equal(new Set(links).size,links.length);
        await checkCards('#hubCommunityWorkspace',7);
        await page.goto(base+'/admin.html?workspace=Community#community-pinepals');
        await page.locator('#community-pinepals a[href="join.html"]').waitFor();
        assert.equal(await page.locator('#hubWorkspaceNav [data-workspace="Community"]').getAttribute('aria-pressed'),'true');
        console.log('Admin and Community hub checks passed at '+width+'px');
        await context.close();
        continue;
      }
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
          const modes=page.locator('#gameRunFilter');
          const choose=async mode=>modes.locator('button[data-run="'+mode+'"]').click();
          const games=page.locator('#unifiedGames > :visible');
          const search=page.locator('#gameSearch');
          await choose('bot');
          assert.ok(new URL(page.url()).searchParams.get('run')==='bot');
          // More games become Bot Ready over time. Check the actual matching
          // formats and the known approved baseline rather than a frozen count.
          const botCount=await games.count();
          assert.ok(botCount>=3);
          const titles=(await games.allTextContents()).join(' ');
          for(const title of ['Guess the Movie — Lock In or Pass','Scotty’s Quickie','Five-poll collection'])assert.ok(titles.includes(title));
          assert.ok(!titles.includes('Weekly single poll'));
          await page.locator('#gameViewSwitch button').nth(1).click();
          assert.equal(await games.locator('.run-badge[data-run=bot]:visible').count(),botCount);
          assert.ok(await games.locator('.run-label').evaluateAll(nodes=>nodes.every(node=>parseFloat(getComputedStyle(node).fontSize)<18)));
          await search.fill('Quickie');
          assert.equal(await games.count(),1);
          await search.fill('Showdown');
          await choose('test');
          assert.equal(await games.count(),1);
          assert.match(await games.first().innerText(),/Weekly single poll/);
          await search.fill('');
          const testCount=await games.count();
          assert.ok(testCount>=1);
          assert.equal(await games.locator('.run-badge[data-run=test]:visible').count(),testCount);
          await choose('host');
          await search.fill('Guess the Movie');
          assert.equal(await games.count(),1);
          assert.match(await games.first().innerText(),/Squares/);
          await choose('build');
          assert.ok(await page.locator('#gameEmpty').isVisible());
          await expand('#gameExtraFilters');
          await page.locator('#resetGameFilters').click();
          assert.equal(await modes.locator('button[data-run=all]').getAttribute('aria-pressed'),'true');
          assert.ok(!new URL(page.url()).searchParams.has('run'));
          assert.ok(await games.count()>100);
          await page.locator('#gameExtraFilters>summary').click();
          await page.locator('#gameViewSwitch button').first().click();
          const hub=page.locator('#hubWorkspaceNav');
          const findTool=page.locator('#hubToolSearch');
          const firstResult=page.locator('#hubToolResults a').first();
          await checkOwnerSearch();
          await findTool.fill('mono monday');
          assert.equal(await firstResult.getAttribute('href'),'daily-theme-picker.html?posting=rules');
          await findTool.fill('daily teaser');
          assert.equal(await firstResult.getAttribute('href'),'bot-teaser-week.html');
          await page.locator('#hubToolResults .pa-star').first().click();
          await findTool.press('Escape');
          assert.ok(await firstResult.isHidden());
          await findTool.click();
          assert.equal(await firstResult.getAttribute('href'),'bot-teaser-week.html');
          await findTool.fill('hot & cold');
          assert.equal(await firstResult.getAttribute('href'),'wheres-scotty-hot-cold.html');
          assert.ok(!(await firstResult.textContent()).includes('Bot Ready'));
          await findTool.fill('totally-unmatched-admin-tool');
          assert.ok(await page.locator('#hubFinder').getByText('No tools found.',{exact:false}).isVisible());
          await findTool.press('Escape');
          for(const name of ['Creative','Schedule','Community','Admin','Games']){
            const b=hub.locator('[data-workspace="'+name+'"]');
            await b.click();
            assert.equal(await b.getAttribute('aria-pressed'),'true');
            assert.equal(await page.locator('#hubSectionHelp').getAttribute('href'),'website-guide.html#'+name.toLowerCase());
            assert.ok(await hub.evaluate(n=>n.scrollWidth<=n.clientWidth+1),'All five tabs should fit without sideways scrolling');
            if(name==='Schedule'){
              assert.equal(await b.textContent(),'Schedule & Bot');
              const scope=page.locator('#bot-hub-heading').locator('..');
              for(const id of ['schedule-planning','schedule-posts','schedule-live','schedule-settings']){
                assert.ok(await scope.locator('#'+id).isVisible(),id+' missing or hidden');
              }
              assert.ok(await scope.locator('#schedule-today').isVisible());
              assert.ok(await scope.locator('#schedule-planning a[href="daily-theme-picker.html?plan=week"]').getByText('Daily Theme Hub',{exact:true}).isVisible());
              assert.equal(await page.locator('a[href="community-planning.html?view=themes"]').count(),0);
              const expected={
                'schedule-today':['community-planning.html?view=today'],
                'schedule-planning':['community-planning.html','community-planning.html?view=prepare','community-planning.html?view=games','daily-theme-picker.html?plan=week','schedule.html'],
                'schedule-posts':['bot-sunday.html','bot-game-week.html','bot-teaser-week.html','bot-management.html#automation','attendance-weekly-test.html','telegram-poll-builder.html','community-planning.html?view=clubs&packs=1','bot-management.html#edition'],
                'schedule-live':['bot-host-console.html','bot-lobby.html','bot-lock-in.html','bot-management.html#quickie'],
                'schedule-settings':['bot-posting-settings.html','bot-personality.html','bot-messages.html','bot-welcome.html','bot-management.html#activity','bot-management.html']
              };
              for(const [id,hrefs] of Object.entries(expected)){
                const links=scope.locator('#'+id+' .schedule-tool-link');
                assert.deepEqual(await links.evaluateAll(es=>es.map(e=>e.getAttribute('href'))),hrefs);
                for(const href of hrefs)assert.equal(await scope.locator('a[href="'+href+'"]').count(),1,href+' must be unique');
              }
              assert.equal(await scope.locator('.schedule-tool-link').count(),24);
              assert.ok(await scope.locator('#schedule-settings a[href="bot-personality.html"]').getByText('Personality Studio',{exact:true}).isVisible());
              assert.ok(await scope.locator('#schedule-settings a[href="bot-messages.html"]').getByText('Message Editor',{exact:true}).isVisible());
              assert.ok(await scope.locator('#schedule-posts a[href="community-planning.html?view=clubs&packs=1"]').getByText('Weekly Event Lists',{exact:true}).isVisible());
              const layout=await scope.locator('.schedule-workspace-grid').evaluate(e=>({columns:getComputedStyle(e).gridTemplateColumns.split(' ').length,minHeight:Math.min(...Array.from(e.querySelectorAll('a')).map(a=>a.getBoundingClientRect().height))}));
              assert.equal(layout.columns,mobile?1:2);
              assert.ok(layout.minHeight>=44,'Schedule links must have usable touch targets');
              for(const href of ['daily-theme-picker.html?plan=week','attendance-weekly-test.html','bot-management.html','bot-posting-settings.html','bot-teaser-week.html','community-planning.html?view=prepare']){
                const link=scope.locator('a[href="'+href+'"]');
                assert.equal(await link.count(),1,href+' must have one canonical shortcut');
                assert.ok(await link.isVisible(),href+' missing in Schedule & Bot');
              }
              assert.ok(!(await page.locator('a[href="community-planning.html?view=clubs"]').first().isVisible()));
              assert.ok(await scope.getByText('Check the group and topic before posting.',{exact:true}).isVisible());
              assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
            }
            if(name==='Admin'){
              assert.equal(await hub.locator('[data-workspace="To-Do"]').count(),0,'To-Do should be consolidated into Admin');
              assert.ok(await page.locator('#hubTodoWorkspace a[href="community-planning.html?view=approvals"]').isVisible());
              assert.ok(await page.locator('#admin-tasks[open]').isVisible());
              assert.ok(await page.locator('#admin-attention[open]').isVisible());
              assert.equal(await page.locator('#admin-overview').getAttribute('open'),null);
              await expand('#admin-overview');
              assert.ok(await page.locator('#hubTodoWorkspace #pineTodo').isVisible());
              await page.getByText('1 / 4',{exact:true}).waitFor();
              assert.equal(await page.locator('#paThemes strong').textContent(),'1 / 3');
              assert.deepEqual(await page.locator('#admin-attention .pa-value').allTextContents(),['4','2','1','3','6','1']);
              await checkCards('#hubTodoWorkspace',6);
              for(const [selector,expected] of [
                ['#paGames','game-media-lab.html?artwork=gallery&readiness=Ready'],
                ['#paThemes','daily-theme-picker.html?artwork=ready'],
                ['#admin-attention a:has-text("Themes missing artwork")','daily-theme-picker.html?artwork=missing'],
                ['#admin-attention a:has-text("Failed theme posts")','daily-theme-picker.html?posting=rules&history=failed7#postHistory'],
                ['#admin-attention a:has-text("Failed poll posts")','telegram-poll-builder.html?view=results&history=failed7'],
                ['#admin-attention a:has-text("Automation alerts")','bot-management.html'],
                ['#admin-attention a:has-text("Skipped themes")','daily-theme-picker.html?posting=rules&history=skipped7#postHistory']
              ])assert.equal(await page.locator(selector).getAttribute('href'),expected);
              await page.getByRole('textbox',{name:'Task',exact:true}).fill('Check a poster');
              await page.locator('#paPersonal button[type=submit]').click();
              assert.equal(await page.locator('#admin-tasks .pa-badge').textContent(),'1 open');
              await expand('#admin-guide');
              await expand('#admin-forms');
              await checkJump('#hubTodoWorkspace','admin-maintenance',6);
              assert.ok(await page.locator('#admin-guide a[href="website-guide.html"]').isVisible());
              assert.equal(await page.locator('#admin-forms a').count(),4);
              assert.ok(await page.getByRole('button',{name:'Download tasks'}).isVisible());
              assert.ok(await page.locator('#admin-overview a[href="pinepal-development.html"]').isVisible());
              await checkCards('#hubTodoWorkspace',6);
              alertsUnavailable=true;
              await page.locator('.pa-update button').click();
              await page.getByText('Some checks unavailable',{exact:true}).waitFor();
              assert.equal(await page.locator('#admin-attention a:has-text("Automation alerts") .pa-value').textContent(),'1+');
              alertsUnavailable=false;
              unavailable=true;
              await page.locator('.pa-update button').click();
              await page.getByText('Some checks unavailable',{exact:true}).waitFor();
              assert.equal(await page.locator('#paThemes strong').textContent(),'—');
              assert.equal(await page.locator('#paGames strong').textContent(),'1 / 4');
              unavailable=false;
              await page.locator('.pa-update button').click();
              await page.getByText('1 / 3',{exact:true}).waitFor();
              assert.ok(!(await page.locator('#community-news-history').isVisible()));
              assert.ok(!(await page.locator('#community-workflow').isVisible()));
              const toggle=page.locator('#pineTodoToggle');
              if(await toggle.getAttribute('aria-expanded')!=='true')await toggle.click();
              await page.locator('#pineTodoUnassigned').click();
              assert.equal(await hub.locator('[data-workspace="Games"]').getAttribute('aria-pressed'),'true','task link must open the Games workspace');
            }
            if(name==='Community'){
              await checkJump('#hubCommunityWorkspace','community-pinepals',7);
              await checkCards('#hubCommunityWorkspace',7);
              assert.ok(!(await page.locator('#community-workflow').isVisible()));
              for(const id of ['community-news-history','community-achievements','community-pinepals','community-toolkit','health-fitness'])await expand('#'+id);
              for(const href of ['community-planning.html?view=history','daily-pineapple.html','racing-post.html']){
                assert.ok(await page.locator('#community-news-history a[href="'+href+'"]').isVisible(),href+' missing in Community');
              }
              assert.ok(await page.locator('#community-achievements a[href="scoreboard.html"]').isVisible());
              assert.ok(await page.locator('#community-themes a[href="daily-theme-picker.html?plan=week"]').getByText('Daily Theme Hub',{exact:true}).isVisible());
              assert.ok(await page.locator('#community-themes a[href="daily-theme-picker.html?ecclesia=themes"]').isVisible());
              assert.equal(await page.locator('#hubCommunityWorkspace a[href*="pinepal-development"]').count(),0);
              for(const [section,href] of [['community-pinepals','join.html'],['community-pinepals','bot-welcome.html'],['community-clubs','attendance-weekly-test.html'],['community-clubs','community-planning.html?view=clubs&packs=1'],['community-themes','daily-theme-picker.html?posting=rules']])
                assert.ok(await page.locator('#'+section+' a[href="'+href+'"]').isVisible(),href+' missing in Community');
              const links=await page.locator('#hubCommunityWorkspace a').evaluateAll(a=>a.map(x=>x.href));
              assert.equal(new Set(links).size,links.length);
              await checkCards('#hubCommunityWorkspace',7);
              await page.locator('#community-news-history > summary').click();
              await hub.locator('[data-workspace="Games"]').click();
              await expand('#community-workflow');
              await page.locator('#community-workflow a[href="#unifiedGames"]').click();
              assert.equal(await hub.locator('[data-workspace="Games"]').getAttribute('aria-pressed'),'true');
              await page.locator('#gameHostNav').click();
              assert.ok(await page.locator('#hostGamesPanel a[href="the-missing-notes-guest.html"]').isVisible());
              await page.getByRole('button',{name:'All games',exact:true}).first().click();
              assert.ok(!(await page.locator('#hostGamesPanel').isVisible()));
              await b.click();
              await page.reload();
              await page.locator('#hubCommunityWorkspace').waitFor({state:'visible'});
              assert.equal(await page.locator('#community-news-history').getAttribute('open'),null);
              assert.ok(await page.locator('#community-toolkit a[href="photo-toolkit.html"]').isVisible());
              for(const href of ['community-planning.html?view=clubs','community-planning.html?view=socials','community-planning.html?view=organisers','community-planning.html?abroad=1']){
                assert.ok(await page.locator('#community-clubs a[href="'+href+'"]').first().isVisible(),href+' missing in Community');
              }
              for(const href of ['community-toolkit.html','photo-toolkit.html']){
                assert.ok(await page.locator('#community-toolkit a[href="'+href+'"]').isVisible());
              }
            }
            if(name==='Creative'){
              const tabs=page.locator('#creative-studio > .hub-body > .manager-tabs');
              await tabs.getByRole('button',{name:'PinePal media',exact:true}).click();
              for(const file of ['pinepal-media-factory.html','pinepal-avatar-lab.html','pinepal-encounter-lab.html']){
                assert.ok(await page.locator('#creative-studio a[href="'+file+'"]').isVisible(),file);
              }
              for(const label of ['Artwork','Content','Audio & effects','Games']){
                const tab=tabs.getByRole('button',{name:label,exact:true});
                await tab.click();
                assert.equal(await tab.getAttribute('aria-pressed'),'true');
                if(label==='Content'){
                  const picker=page.locator('#creative-studio a[href="daily-theme-picker.html?plan=week"]');
                  assert.ok(await picker.getByText('Daily Theme Hub',{exact:true}).isVisible());
                  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
                }
              }
            }
          }
        }
        if(url.includes('workspace=audio')){
          await page.getByRole('button',{name:'Batch editor',exact:true}).click();
          await page.getByRole('button',{name:'Single clip',exact:true}).click();
        }
      }
      await page.goto(base+'/website-guide.html#review-creative');
      await page.locator('#review-creative select').selectOption('work');
      await page.locator('#note-creative').fill('Check the illustration');
      await page.locator('#review-creative button').click();
      await page.locator('#admin-tasks .pa-feedback').filter({hasText:'Walkthrough note added'}).waitFor();
      assert.ok(!page.url().includes('reviewTask'));
      await page.getByText('Back to walkthrough',{exact:true}).click();
      assert.equal(await page.locator('#note-creative').inputValue(),'Check the illustration');
      await page.locator('#review-creative button').click();
      await page.locator('#admin-tasks .pa-feedback').filter({hasText:'already on your'}).waitFor();
      assert.equal(await page.locator('#admin-tasks li').count(),2);
      await page.goto(base+'/admin.html#bot-hub-heading',{waitUntil:'load'});
      await page.locator('#schedule-planning').waitFor({state:'visible'});
      assert.equal(await page.locator('#hubWorkspaceNav [data-workspace="Schedule"]').getAttribute('aria-pressed'),'true','legacy Bot Hub backlink should select Schedule');
      await page.goto(base+'/admin.html?workspace=To-Do',{waitUntil:'load'});
      await page.locator('#hubTodoWorkspace').waitFor({state:'visible'});
      assert.equal(await page.locator('#hubWorkspaceNav [data-workspace="Admin"]').getAttribute('aria-pressed'),'true','old To-Do link now opens Admin');
      assert.ok(await page.locator('#paPersonal').getByText('Check a poster',{exact:true}).isVisible());
      await page.goto(base+'/admin.html?workspace=Admin#admin-maintenance',{waitUntil:'load'});
      await page.getByRole('button',{name:'Download tasks'}).waitFor({state:'visible'});
      await page.locator('.pa-start select').selectOption('Creative');
      await page.goto(base+'/admin.html');
      await page.locator('#hubWorkspaceNav [data-workspace="Creative"][aria-pressed=true]').waitFor();
      await page.goto(base+'/admin.html?workspace=PinePals#community-themes',{waitUntil:'load'});
      await page.locator('#community-themes a').first().waitFor({state:'visible'});
      // Exercise the editor with local example messages at every layout width.
      // Never load an owner session or pass test messages to the real transport.
      await page.route(base+'/bot-calendar-session.js*', route=>route.fulfill({
        contentType:'text/javascript',body:`
          import {defaults} from './welcome-kit.mjs';
          export const hubRequest=async()=>[{revision:0,preferences:{}}];
          export const welcomeRequest=async()=>({revision:0,config:defaults()});
          export const lockRequest=async()=>({revision:0,ok:true,lines:{}});
          export const messageTest=async()=>{throw Error("Unexpected send")};
        `
      }));
      await page.goto(base+'/bot-messages.html');
      await page.locator('#desk').waitFor({state:'visible'});
      assert.equal(await page.locator('#group option').count(),15);
      assert.equal(await page.locator('#group').inputValue(),'whats-on');
      for(const club of ['cjs','afterdark','ecclesia']){
        await page.selectOption('#clubPicker',club);
        assert.equal(await page.locator('#preview a').count(),2);
        assert.ok(await page.locator('#sample').isHidden());
        assert.equal(await page.locator('#preview a').last().getAttribute('href'),await page.locator('#clubUrl').inputValue());
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'What’s On overflow');
      }
      await page.selectOption('#group','events');
      await page.locator('#wording').fill('Coming up at {group}');
      assert.match(await page.locator('#preview').textContent(),/^Coming up at Independent socials\n\n• /);
      assert.ok(await page.locator('#save').isEnabled());
      await page.locator('#undo').click();
      assert.ok(await page.locator('#save').isDisabled());
      for(const feature of ['events','games','faq','quick']){
        await page.selectOption('#group',feature);
        assert.ok(await page.locator('#preview').isVisible());
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Message Editor overflow in '+feature);
      }
      await context.close();
    }
    // Restricted guest retains their existing limited navigation; owner-only reorganisation never runs.
    const signedOut=await browser.newContext();
    await signedOut.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
    const landing=await signedOut.newPage();
    await landing.goto(base+'/admin.html?workspace=Admin#admin-tasks');
    assert.equal(await landing.locator('#pineTodo,#hubFinder,#hubWorkspaceNav,#hubTodoWorkspace,#paPersonal').count(),0);
    assert.ok(await landing.locator('#accountLogin').isVisible());
    await landing.goto(base+'/bot-messages.html');
    await landing.locator('#signin').waitFor({state:'visible'});
    assert.ok(await landing.locator('#desk').isHidden());
    await signedOut.close();
    const coralId=admin.match(/coral=auth\.user\.id==='([^']+)'/)[1];
    const guest=await browser.newContext({viewport:{width:390,height:900}});
    await guest.route('**/*',async route=>{
      const url=route.request().url();
      if(url.startsWith(base+'/'))return route.continue();
      const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,HEAD,POST,OPTIONS','access-control-expose-headers':'content-range','content-range':'*/0'};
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
    assert.equal(await gp.locator('#pineTodo,#hubFinder,#hubWorkspaceNav,#hubTodoWorkspace,#paPersonal,#hubCommunityWorkspace').count(),0);
    assert.ok(!(await gp.locator('#bot-hub-heading').isVisible()));
    assert.equal(await gp.locator('a[href="daily-theme-picker.html?plan=week"]:visible').count(),0);
    assert.ok(await gp.locator('a[href*="daily-theme-picker.html?ecclesia=artwork"]').isVisible());
    assert.ok(await gp.getByText('Ecclesia Artwork Gallery',{exact:true}).isVisible());
    await guest.close();
  } finally {await browser.close();server.close();}
  if(process.env.ADMIN_HUBS_ONLY)return;
  await require('./admin-tasks-test.cjs');
  // Follow the Schedule & Bot links through to their isolated screen checks.
  // Exercise every editable variant and the complete rolling month alongside the screen checks.
  for(const suite of ['bot-messages-test.cjs','weekly-event-lists-test.cjs']){
    require('node:child_process').execFileSync(process.execPath,[path.join(__dirname,suite)],{stdio:'inherit'});
  }
  await require('./bot-attendance-test.cjs');
  await require('./bot-welcome-edition-test.cjs');
  await require('./bot-game-automation-test.cjs');
  await require('./bot-sunday-test.cjs');
  await require('./theme-hub-test.cjs');
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
