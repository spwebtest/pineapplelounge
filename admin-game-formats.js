/* Games workspace only. A play format's bot test is independent of catalogue
   readiness, a planner booking and whether posting is switched on. */
window.PineGameFormats = (() => {
  'use strict';
  const modes = {
    all: ['All', ''],
    bot: ['Bot Ready', '<path d="M12 3v4m-2-4h4M2 12v4m20-4v4"/><rect x="4" y="7" width="16" height="14" rx="4"/><path d="M9 12v1m6-1v1m-6 4h6"/>'],
    test: ['Bot testing', '<path d="M8 3h8M10 3v6L4 18a2 2 0 0 0 2 3h12a2 2 0 0 0 2-3l-6-9V3M7.4 13h9.2M10 17h.1m4.4 1h.1"/>'],
    host: ['You host', '<rect x="8.5" y="2" width="7" height="13" rx="3.5"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4m-3 0h6"/>'],
    build: ['In progress', '<path d="M21 6.6a6 6 0 0 1-7.9 7.8l-6.5 6.5a2.48 2.48 0 0 1-3.5-3.5l6.5-6.5A6 6 0 0 1 17.4 3l-4.2 4.2 3.6 3.6z"/>']
  };
  const key = text => text.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g,'');
  // Exact version names from the 26 December review. Never infer a successful
  // round from a partial title match or a general Ready flag.
  const labels = new Map();
  function register(mode, aliases, variant='') {
    for (const name of aliases) labels.set(key(name), {mode, variant});
  }
  register('bot', ['Guess the Movie — Lock In or Pass','Guess the Movie — Movie Lock In'],'Lock In');
  // 20 December: live guesses, temperature replies and a found result confirmed; 31 December: artwork and live replies reconfirmed.
  // Hot & Cold is Bot Ready; recurring scheduling is a separate setting.
  register('bot', ['Where’s Scotty? – Hot and Cold','Where’s Scotty? — Hot & Cold'],'Hot & Cold');
  // 30 December: all six clues and the reveal confirmed in Games Test.
  register('bot', ['Where’s Scotty Lock-In','Where’s Scotty? — Lock In'],'Lock In');
  register('bot', ['Mystery Monday · Lock-In','Who Am I? — Celebrity Lock In'],'Lock In');
  register('bot', ['Guess the Song'],'Lock In');
  register('test', ['Mystery Member'],'Lock In');
  register('test', ['Custom Lock-In'],'Your own clues');
  register('test', ['Daily Teaser','Morning Glory'],'Daily teaser');
  register('host', ['Catchphrase','Pineapple Catchphrase','Celebrity Guess by Squares','Code Cracker',
    'Deal or No Deal Games','Deal or No Deal Classic','Memory Mayhem','Missing Letters','Mr & Mrs',
    'Pineapple Fortunes','Pineapple Horse Racing','Horse Racing','Pineapple Murder Mystery','Roll the Dice',
    'The Flirt Factor','Missing Notes','The Missing Notes','The Polo Game','Polo – Kiss or Miss',
    'What’s Missing?', 'Wheel of Misfortune','Word Ladder','Word Scramble','Wordle','Wordle – Guess the Word',
    'Insult Generator','Square Reveal','GIF Challenge','AI Photo Transformation','Word Scramble · Word Play']);
  register('host', ['Guess the Movie by Squares'],'Square reveal');
  register('host', ['Guess the Songs'],'Multiple songs');
  register('build', ['Showdown Poll'],'Standalone poll');
  register('build', ['Mystery Box'],'Points and penalties');

  // Independent versions without an editable game tile. Keep these references
  // out of the catalogue editor, saved favourites, artwork scans and bot queues.
  const versions = [
    ['bot','Scotty’s Quickie','60-second round','The bot gives everyone one minute to answer, then reveals the answer.','bot-management.html#quickie','Quickie settings'],
    ['bot','Showdown Saturday','Five-poll collection','The bot posted all five polls and their results in testing. The weekly single poll is tested separately.','telegram-poll-builder.html','Poll Builder'],
    ['test','Crime Ratings','Poll collection','Players rate fictional offences. Automatic results for the full set still need checking.','telegram-poll-builder.html','Poll Builder'],
    ['bot','Guess the Celebrity','Lock In','All six clues, a correct private lock and the answer reveal were confirmed in Games Test.','bot-lock-in.html','Lock In'],
    ['test','Morning Glory','Daily teaser','A morning puzzle with hints and a reveal. A complete round still needs confirming.','bot-teaser-week.html','Morning Glory'],
    ['test','Mystery Box','Weekly six-clue round','Guess the item from six clues. The points and penalties game is separate.','bot-game-week.html','Weekly games'],
    ['bot','Mystery Monday','Lock In','All six clues and the final reveal were confirmed in Games Test. Private answer registration is shared with the tested Celebrity version.','bot-lock-in.html','Lock In'],
    ['test','Rate the Flirt','Poll collection','Players rate chat-up lines. The full set still needs a complete test.','telegram-poll-builder.html','Poll Builder'],
    ['test','Showdown Saturday','Weekly single poll','One six-minute vote. Names and choices are visible in the group.','bot-game-week.html','Weekly games']
  ];
  function element(tag, cls, text) {
    const node = document.createElement(tag);
    node.className = cls;
    if (text) node.textContent = text;
    return node;
  }
  function label(mode, variant='') {
    const badge = element('span','run-badge');
    badge.dataset.run = mode;
    const [name,path] = modes[mode];
    if (path) {
      const icon = element('span','run-icon');
      icon.setAttribute('aria-hidden','true');
      icon.innerHTML = '<svg viewBox="0 0 24 24">'+path+'</svg>';
      badge.append(icon);
    }
    badge.append(element('span','run-label',name));
    if (variant) badge.append(element('span','run-variant',variant));
    return badge;
  }
  function reference([mode, name, variant, description, href, action]) {
    const row = element('details','run-format');
    row.dataset.name=key(name+' '+variant);
    const heading = element('summary','');
    heading.append(element('strong','',name),label(mode,variant));
    const link = element('a','',action+' →');
    link.href = href;
    row.append(heading,element('p','',description),link);
    return {row,mode,name,variant,query:key(name+' '+variant)};
  }
  function mount(search, grid, render) {
    const params = new URLSearchParams(location.search);
    let chosen = params.get('run');
    if (!Object.hasOwn(modes,chosen)) chosen = 'all';
    const panel = element('div','');
    panel.id = 'gameRunFilter';
    const group = element('div','run-options');
    group.setAttribute('role','group');
    group.setAttribute('aria-label','Filter by who runs the game');
    const hint = element('div','run-hint');
    panel.append(group,hint);
    search.after(panel);
    for (const mode of Object.keys(modes)) {
      const b = element('button','');
      b.type='button';
      b.dataset.run=mode;
      b.setAttribute('aria-controls','unifiedGames');
      b.append(label(mode));
      b.onclick=()=>{chosen=mode;render()};
      group.append(b);
    }
    document.getElementById('resetGameFilters').addEventListener('click',()=>{chosen='all'},true);
    const extras = versions.map(reference);
    const present = new Set();
    let browsing=false;
    function sync(view,url) {
      browsing = view==='Individual'||view==='All Games';
      if (!browsing) chosen='all';
      panel.hidden=!browsing;
      if (chosen==='all') url.searchParams.delete('run');
      else url.searchParams.set('run',chosen);
      for (const b of group.children) b.setAttribute('aria-pressed',String(chosen===b.dataset.run));
      hint.textContent = ({
        all:'',bot:'These versions completed a full test round. Scheduling is separate.',
        test:'These versions still need a complete bot test.',
        host:'You lead the round using the host tools or instructions.',
        build:'These games are still being prepared.'
      })[chosen];
      hint.hidden=!hint.textContent;
      present.clear();
      for (const {row} of extras) row.remove();
    }
    function matches(tile,name) {
      const term=search.value.trim().toLowerCase();
      if (!term) return true;
      const id=key(name);
      const query=key(term);
      if (query && (id+key(labels.get(id)?.variant||'')).includes(query)) return true;
      // With a format selected, search the title and variant, not hidden editor choices.
      if (browsing && chosen!=='all') return false;
      return tile.textContent.toLowerCase().includes(term);
    }
    function check(tile,name) {
      const id=key(name);
      const {mode,variant=''}=labels.get(id)||{mode:tile.dataset.progress==='Ready'?'host':'build'};
      tile.dataset.run=mode;
      tile.dataset.runVariant=variant;
      if (!browsing || tile.hidden) return true;
      if (chosen!=='all' && chosen!==mode) return false;
      present.add(id);
      return true;
    }
    function append({restricted, sort, limit, count}) {
      if (!browsing || restricted) return count;
      const term = key(search.value);
      for (const {row,mode,name,variant,query} of extras) {
        if ((chosen!=='all' && chosen!==mode) || !query.includes(term)) continue;
        if (present.has(query) || (present.has(key(name)) && labels.get(key(name))?.variant===variant)) continue;
        if (++count>limit) continue;
        let before=null;
        if (sort==='az'||sort==='za') {
          const sign=sort==='az'?1:-1;
          before=[...grid.children].find(el=>{
            if(el.hidden)return false;
            const h=el.querySelector('summary,strong');
            return h && sign*(el.dataset.name||key(h.dataset.originalTitle||h.textContent)).localeCompare(query)>0;
          });
        }
        grid.insertBefore(row,before||null);
      }
      return count;
    }
    return {sync,check,append,matches};
  }
  function decorate(tile, heading) {
    if (!heading || !tile.dataset.run) return;
    const mode=tile.dataset.run, variant=tile.dataset.runVariant;
    const x=heading.querySelector(':scope > .run-badge');
    if (x?.dataset.run===mode && (x.querySelector('.run-variant')?.textContent||'')===variant) return;
    const badge=label(mode,variant);
    if (x) x.replaceWith(badge);
    else heading.append(badge);
  }
  return {mount,decorate};
})();
