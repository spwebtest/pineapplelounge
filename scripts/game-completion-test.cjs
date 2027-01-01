// Local Games UI only. openGames intercepts every request, including auth.
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {openGames} = require('./game-filters-test.cjs');

async function exercise(browser, width) {
  const {page, errors} = await openGames(browser, width);
  try {
    // Keep successful writes in memory so a reload exercises the real load path.
    const headers = {
      'access-control-allow-origin':'https://games.test',
      'access-control-allow-headers':'apikey,authorization,content-type,prefer,range',
      'access-control-allow-methods':'GET,HEAD,POST,OPTIONS'
    };
    const writes = [], saved = new Map();
    let reject = true;
    await page.route('**/rest/v1/game_catalogue_progress*', async route => {
      const request = route.request();
      if (request.method()==='OPTIONS') return route.fulfill({status:204,headers});
      if (request.method()==='GET') return route.fulfill({headers,json:[...saved.values()]});
      if (request.method()!=='POST') {
        errors.push('Unexpected catalogue method '+request.method());
        return route.abort();
      }
      const records = [request.postDataJSON()].flat();
      writes.push(...records);
      if (reject) return route.fulfill({headers,status:503,json:{message:'Test unavailable'}});
      for (const row of records) saved.set(row.game_key+':'+row.field, row);
      return route.fulfill({headers,status:204});
    });

    const panel = page.locator('#gameCompletion');
    const filter = panel.locator('#completionFilter');
    const search = panel.locator('#completionSearch');
    const main = page.locator('#gameSearch');
    const rows = panel.locator('#completionRows .finish-row:visible');
    const row = key => rows.and(page.locator('[data-game="'+key+'"]'));
    const wordle = row('wordle');
    const approve = wordle.locator('.finish-approve');
    const save = wordle.locator('.finish-save');
    const check = id => wordle.locator('.finish-check[data-check="'+id+'"] select');
    async function open() {
      await page.locator('#catalogueSync').filter({hasText:'Database connected'}).waitFor({state:'attached'});
      if (!await panel.evaluate(el => el.open)) await panel.locator(':scope > summary').click();
      await search.waitFor();
      await filter.selectOption('');
    }
    async function layout() {
      const clips = await panel.evaluate(el => [...el.querySelectorAll('button,select,input')].filter(control => {
        const box = control.getBoundingClientRect();
        return box.width && (box.left < -1 || box.right > innerWidth+1);
      }).map(control => control.id || control.className || control.tagName));
      assert.deepEqual(clips, [], 'Controls clipped at '+width+'px');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1),
        'Page overflow at '+width+'px');
    }
    async function editWordle() {
      await filter.selectOption('');
      await search.fill('Wordle');
      if (!await approve.isVisible()) await wordle.locator('.finish-toggle').click();
      await approve.waitFor();
    }
    async function completeWordle() {
      await editWordle();
      assert.ok(await approve.isDisabled(), 'Missing required checks must prevent launch approval');
      for (const id of ['art','rules','content','host','test']) await check(id).selectOption('yes');
      assert.ok(await approve.isEnabled(), 'Optional media must not prevent approval');
      await approve.check();
    }
    async function submit(status) {
      const response = page.waitForResponse(r => r.request().method()==='POST' &&
        new URL(r.url()).pathname==='/rest/v1/game_catalogue_progress');
      await save.click();
      assert.equal((await response).status(),status);
      const last = writes.at(-1);
      assert.equal(last.game_key,'wordle');
      assert.equal(last.field,'readiness');
    }

    // Score actual catalogue facts. A general Ready label, a different version
    // and an intro must never clear a missing test, round video or rules check.
    const result = await page.evaluate(()=>{
      const {report,linkEvidence,decode,encode,mergeLegacy}=window.PineCompletionModel;
      const facts={key:'guessthesongs',name:'Guess the Songs',mode:'host',stage:'Ready',engine:'Clues'};
      linkEvidence(facts,[{title:facts.name,rules:'Reply with just the number.'}],[],[]);
      const first=report(facts,decode([]));
      const required=first.pending.map(c=>c.id);
      const movie={key:'guessthemovielockinorpass',name:'Guess the Movie — Lock In or Pass',mode:'bot',engine:'Lock-In'};
      const pack={stage:'Ready',kind:'lockin',variant:'Guess the Movie',game_id:'format-ready'};
      linkEvidence(movie,[],[pack,{...pack,stage:'Draft'},{...pack,variant:'Guess the Song'},{...pack,game_id:'format-test-1'}],[]);
      const ok=decode(['Rules','Artwork']);
      ok.approved=true;
      const passed=report(movie,ok);
      const test=report({...movie,mode:'test'},ok);
      const held=report({...movie,stage:'On hold'},ok);
      const manual=decode(['Rules','Tested presentation']);
      manual.approved=true;
      manual.choices.art='skip';
      manual.choices.content='skip';
      const engineFree=report({name:'Social',mode:'host',engine:'none'},manual);
      const changed=decode(mergeLegacy(encode(manual),['Rules']));
      return {required,wrong:!!facts.ruleWarning,packCount:movie.packs,passed:passed.ready,
        pending:test.pending.map(c=>c.id),held:held.ready,percent:engineFree.score,
        revoked:!changed.approved,kept:changed.choices.art};
    });
    assert.deepEqual(result.required,['art','rules','content','host','media','test']);
    assert.deepEqual(result.pending,['bot','test']);
    assert.ok(result.wrong && result.passed && !result.held && result.revoked);
    assert.equal(result.packCount,1);
    assert.equal(result.percent,100);
    assert.equal(result.kept,'skip');
    await page.evaluate(()=>{
      window.PineMedia.status=async id=>({state:id==='daily-teaser'?'saved':'missing'});
      window.PineMedia.quickiePosterAvailable=async()=>true;
      window.PineMedia.themePosterMatch=async label=>({state:label==='Flirt or Divert'?'saved':'missing'});
    });
    await main.fill('Where’s Scotty');
    await open();
    await panel.locator('#completionArt').click();
    await page.waitForFunction(()=>!document.getElementById('completionArt').disabled);
    for (const name of ['Morning Glory','Rate the Flirt','Scotty’s Quickie','Crime Ratings']) {
      await search.fill(name);
      await filter.selectOption('art-missing');
      assert.equal(await rows.count(),0,name+' incorrectly marked missing');
      await filter.selectOption('');
      assert.equal(await rows.count(),1,name+' should have one review');
    }
    await search.fill('Showdown Saturday');
    assert.equal(await rows.count(),2,'One version per Showdown format, independent of catalogue search');
    const variants = await rows.allInnerTexts();
    assert.ok(variants.some(text => /five.poll collection/i.test(text)));
    assert.ok(variants.some(text => /weekly single poll/i.test(text)));
    await search.fill('Guess the Song');
    assert.equal(await rows.count(),2);
    assert.ok(await row('guessthesong').isVisible());
    assert.ok(await row('guessthesongs').isVisible());
    await filter.selectOption('media');
    assert.ok(await row('guessthesongs').isVisible(),'Video required for Guess the Songs');
    assert.ok(!await row('guessthesong').isVisible(),'Private Lock In is a separate format');
    assert.equal(await main.inputValue(),'Where’s Scotty');
    await editWordle();
    await layout();
    await completeWordle();
    assert.deepEqual(writes,[],'Opening, filtering and drafting must never save');

    // A failed write must not mark the game ready. Retry with the same game.
    await submit(503);
    await panel.getByText(/not saved|could not save|couldn.t save|failed to save|unable to save|save failed/i).first().waitFor();
    assert.equal(writes.length,1);
    assert.equal(saved.size,0);
    // Keep the session response faster than the catalogue script to cover the
    // startup race that used to leave Host Games missing on the first visit.
    await page.route('**/game-completion.js*',async r=>{
      await new Promise(resolve=>setTimeout(resolve,350));
      await r.fallback();
    },{times:1});
    await page.reload();
    await open();
    assert.equal(await page.locator('#gameHostNav').count(),1);
    await search.fill('Wordle');
    await filter.selectOption('ready');
    assert.equal(await rows.count(),0);
    reject = false;
    await completeWordle();
    await submit(204);
    await page.reload();
    await open();
    await search.fill('Wordle');
    await filter.selectOption('ready');
    await wordle.waitFor();
    assert.equal(await wordle.getAttribute('data-score'),'100','Optional media excluded from score');
    await editWordle();
    assert.ok(await approve.isChecked(),'Saved approval survives reload');
    await check('test').selectOption('no');
    assert.ok(await approve.isDisabled(),'A failed test blocks launch');
    await layout();
    const movieLink = new URL(await page.url());
    movieLink.searchParams.set('completion','1');
    movieLink.searchParams.set('reviewGame','guessthemovielockinorpass');
    movieLink.hash='gameCompletion';
    await page.goto(movieLink.href);
    await row('guessthemovielockinorpass').locator('.finish-editor').waitFor();
    assert.match(await search.inputValue(),/Guess the Movie.*Lock In or Pass/i);
    assert.equal(await rows.count(),1);
    await layout();
    await panel.locator('#completionClear').click();
    assert.ok(await rows.count()>1);
    movieLink.searchParams.set('reviewGame','not-a-catalogue-game');
    await page.goto(movieLink.href);
    await rows.first().waitFor();
    assert.equal(await search.inputValue(),'');
    assert.equal(await panel.locator('.finish-editor').count(),0);
    assert.equal(writes.length,2,'No implicit writes during review');
    assert.equal(saved.size,1);
    assert.deepEqual(errors,[]);
    console.log('Game completion passed at '+width+'px');
  } finally { await page.close(); }
}

(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try { for (const width of [320,1280]) await exercise(browser,width); }
  finally { await browser.close(); }
})().catch(error => { console.error(error);process.exitCode=1; });
