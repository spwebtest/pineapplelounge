// Run against the real Games UI with local fixtures only. openGames intercepts
// all requests, including sign-in, catalogue and storage requests.
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {openGames} = require('./game-filters-test.cjs');

async function exercise(browser, width) {
  const {page, errors} = await openGames(browser, width);
  try {
    const byId = id => page.locator('#'+id);
    const filter = byId('gameComponentFilter');
    const panel = byId('gameComponents');
    const refresh = byId('refreshComponents');
    const search = byId('componentSearch');
    const view = byId('componentView');
    const rows = page.locator('#gameComponentRows tr[data-game]');
    const visibleRows = page.locator('#gameComponentRows tr[data-game]:visible');
    const games = page.locator('#unifiedGames > :visible');
    const titles = () => games.evaluateAll(nodes => nodes.map(node =>
      node.querySelector('summary,strong')?.dataset.originalTitle || node.querySelector('strong')?.textContent));
    const cell = (id, component) =>
      page.locator('#gameComponentRows tr[data-game="'+id+'"] [data-component="'+component+'"]');
    const state = (id, component) => cell(id, component).getAttribute('data-state');
    async function checkLayout() {
      const clipped = await page.evaluate(() => {
        const nodes = document.querySelectorAll(
          '#gameComponentFilter,#gameComponents,#gameComponents > summary,#componentSearch,#componentView,#refreshComponents'
        );
        return [...nodes].filter(node => {
          const box = node.getBoundingClientRect();
          return box.width && (box.left < -1 || box.right > innerWidth+1);
        }).map(node => node.id || node.tagName);
      });
      assert.deepEqual(clipped, [], 'Clipped controls at '+width+'px');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1),
        'Page overflow at '+width+'px');
    }

    await filter.waitFor();
    await page.evaluate(() => {
      const fixture = window.componentFixture = {calls: [], recovered: false};
      const inventory = {
        'deal-or-no-deal': ['intro', 'background', 'box-selected'],
        'noel-or-no-noel': ['intro', 'background'],
        'wheel-of-misfortune': ['intro', 'background'],
        'horse-race': ['intro', 'background', 'course-video-park'],
        'guess-the-songs': ['opening-poster', 'correct-answer', 'winner-video', 'outro'],
        'pineapple-catchphrase': ['intro']
      };
      window.PineMedia.componentInventory = async folder => {
        fixture.calls.push(folder);
        if (folder === 'pineapple-catchphrase' && !fixture.recovered) throw Error('Offline fixture');
        return inventory[folder] || [];
      };
    });
    const summary = panel.locator(':scope > summary');
    // Test both entry points. A filter can request inventory without opening the dashboard.
    if (width < 720) {
      await filter.selectOption('intro');
      await page.waitForFunction(() => window.componentFixture.calls.includes('horse-race'));
    }
    if (!await panel.evaluate(node => node.open)) await summary.click();
    await page.locator('#gameComponentRows tr[data-game="horse-race"] [data-component="intro"][data-state="saved"]').waitFor();
    await page.waitForFunction(() => !document.querySelector('#refreshComponents').disabled);
    await checkLayout();

    const versions = await rows.count();
    assert.ok(versions >= 54);
    assert.equal(await state('wheel-of-misfortune', 'intro'), 'saved');
    assert.equal(await state('pineapple-catchphrase', 'intro'), 'unknown');
    assert.equal(await state('pineapple-catchphrase', 'outro'), 'unsupported');
    assert.equal(await state('deal-or-no-deal-battle', 'intro'), 'shared');
    assert.equal(await state('deal-or-no-deal-chaos', 'effects'), 'shared');
    assert.equal(await state('deal-or-no-deal-chaos', 'intro'), 'missing');
    assert.equal(await state('guess-the-songs', 'intro'), 'missing', 'An opening poster is not a video');
    for (const key of ['effects','outro','winner']) assert.equal(await state('guess-the-songs', key), 'saved');
    assert.equal(await state('horse-race', 'music'), 'saved');
    const calls = await page.evaluate(() => window.componentFixture.calls);
    assert.equal(calls.filter(id => id === 'deal-or-no-deal').length, 1, 'Classic and Battle share one inventory lookup');
    assert.equal(new Set(calls).size, calls.length, 'One lookup per media folder');

    // Four uploaded intros serve five versions. Only the dashboard counts versions.
    const introTotal = panel.locator('.gc-totals button').filter({hasText:'Intro videos'});
    assert.equal(await introTotal.locator('b').textContent(), '5 / '+versions);
    await introTotal.click();
    assert.equal(await view.inputValue(), 'intro');
    assert.equal(await visibleRows.count(), 5);
    await view.selectOption('unknown');
    assert.equal(await visibleRows.count(), 1);
    assert.ok(await cell('pineapple-catchphrase', 'intro').isVisible());
    await view.selectOption('missing-outro');
    assert.ok(!await cell('deal-or-no-deal', 'outro').isVisible(), 'Unsupported slots are not missing');
    await panel.locator('.gc-all').click();
    assert.equal(await visibleRows.count(), versions);
    await search.fill('Guess the Songs');
    assert.equal(await visibleRows.count(), 1);
    assert.ok(await cell('guess-the-songs','intro').isVisible());
    const media = new URL(await cell('guess-the-songs','effects').locator('a').getAttribute('href'), page.url());
    assert.equal(media.searchParams.get('game'), 'guess-the-songs');
    assert.equal(media.searchParams.get('cue'), 'correct-answer');
    await search.fill('');
    if (width >= 720) await filter.selectOption('intro');
    const intros = await titles();
    for (const name of ['Pineapple Horse Racing','Wheel of Misfortune','Deal or No Deal Games']) {
      assert.ok(intros.includes(name), 'Expected intro on '+name);
    }
    assert.ok(!intros.includes('Guess the Songs') && !intros.includes('Catchphrase'));
    await filter.selectOption('missing-intro');
    const missing = await titles();
    assert.ok(missing.includes('Guess the Songs'));
    for (const name of ['Catchphrase','Wheel of Misfortune','Guess the Song']) {
      assert.ok(!missing.includes(name), 'Unknown, saved and unsupported intros must not be counted as missing');
    }

    if (width >= 720) {
      for (const key of ['winner','outro','effects']) {
        await filter.selectOption(key);
        assert.ok((await titles()).includes('Guess the Songs'));
      }
      await filter.selectOption('music');
      assert.ok((await titles()).includes('Pineapple Horse Racing'));
      assert.ok(!(await titles()).includes('Guess the Songs'));
    }
    await filter.selectOption('intro');
    await byId('gameMediaFilter').selectOption('video');
    await byId('gameNoTyping').click();
    assert.ok((await titles()).includes('Pineapple Horse Racing'));
    assert.ok(!(await titles()).includes('Wheel of Misfortune'), 'A typed round rules out no-typing mode');
    await byId('gameResponseFilter').selectOption('spectator');
    await byId('gameSearch').fill('Pineapple Horse Racing');
    assert.deepEqual(await titles(), ['Pineapple Horse Racing']);
    assert.equal(await page.evaluate(() => window.componentFixture.calls.length), calls.length,
      'Changing filters must reuse the inventory');
    assert.ok(await cell('guess-the-songs','intro').isVisible(), 'The dashboard has an independent search');

    const reset = byId('resetGameFilters');
    if (!await reset.isVisible()) await page.locator('#gameExtraFilters > summary').click();
    await reset.click();
    assert.equal(await filter.inputValue(), '');
    assert.ok(!new URL(page.url()).searchParams.has('component'));
    assert.ok((await titles()).length > 100);
    await filter.selectOption('intro');
    await page.evaluate(() => { window.componentFixture.recovered = true; });
    if (!await panel.evaluate(node => node.open)) await summary.click();
    await refresh.click();
    await page.locator('#gameComponentRows tr[data-game="pineapple-catchphrase"] [data-component="intro"][data-state="saved"]').waitFor();
    assert.ok((await titles()).includes('Catchphrase'), 'Refresh must update active filters');
    assert.equal(await introTotal.locator('b').textContent(), '6 / '+versions);
    await checkLayout();
    assert.deepEqual(errors, []);
    console.log('Games components passed at '+width+'px');
  } finally {
    await page.close();
  }
}

(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH});
  try {
    for (const width of [320, 1280]) await exercise(browser, width);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
