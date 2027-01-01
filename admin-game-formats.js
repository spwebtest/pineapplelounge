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
    ['host','GIF Challenge','Thank GIF It’s Friday','Share a prompt and let members reply with a GIF.',window.PineGameMatch.route('GIF Challenge').href,'Open prompts'],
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
  // Keys are also used in bookmarks. Pair each icon with a visible label,
  // including in the compact two-column view on phones.
  const responses = {
    poll: ['Poll', '<path d="M5 20v-7m7 7V4m7 16V9"/>'],
    typed: ['Typed answer', '<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M6 10h.1m4 0h.1m4 0h.1m4 0h.1M8 14h8"/>'],
    multiple: ['Multiple typed answers', '<path d="M9 5h12M9 12h12M9 19h12M3 5h1m-1 7h1m-1 7h1"/>'],
    rating: ['Rating', '<path d="m12 2 3 6.5 7 1-5 5 1 7-6-3.4-6 3.4 1-7-5-5 7-1z"/>'],
    private: ['Private answer', '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/>'],
    button: ['Button selection', '<path d="m9 8 12 5-5 2 3 5-3 1-3-5-4 4ZM5 5 3 3m6 1V1M4 9H1m4 4-2 2M13 5l2-2"/>'],
    photo: ['Photo submission', '<path d="M3 7h5l2-3h4l2 3h5v13H3z"/><circle cx="12" cy="13" r="3.5"/>'],
    gif: ['GIF submission', '<rect x="1" y="4" width="22" height="16" rx="3"/><path d="M9 9H5v6h4v-3H8m4-3v6m3 0V9h4m-4 3h3"/>'],
    spectator: ['Spectator', '<path d="M2 12Q12-4 22 12 12 28 2 12Z"/><circle cx="12" cy="12" r="3"/>']
  };
  const media = {
    text: ['Text', '<path d="M4 7V4h16v3m-8-3v16m-4 0h8"/>'],
    picture: ['Picture', '<rect x="2" y="3" width="20" height="18" rx="3"/><circle cx="8" cy="9" r="1.5"/><path d="m3 18 5-4 3 2 5-6 6 6"/>'],
    video: ['Video', '<rect x="2" y="4" width="20" height="16" rx="3"/><path d="m10 8 6 4-6 4Z"/>'],
    audio: ['Audio', '<path d="M3 10v4m4-8v12m5-16v20m5-16v12m4-8v4"/>']
  };
  const mixedIcon = '<path d="M3 6h3c5 0 7 12 12 12h3m-3-3 3 3-3 3M3 18h3c2 0 3-2 4-3m4-6c1-2 2-3 4-3h3m-3-3 3 3-3 3"/>';
  const unknownIcon = '<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 5 2c-1 1-2 1-2 3m0 3h.01"/>';
  const withoutTyping = new Set(['poll','rating','button','photo','gif','spectator']);
  function traitsFor(name, variant) {
    const {responses: replies, media: clues} = window.PineGameTraits(name, variant);
    // A five-star rating poll is one interaction, searchable under either label.
    const methods = replies.filter(id => id !== 'poll' || !replies.includes('rating'));
    return {replies, methods, clues, noTyping: replies.length > 0 && replies.every(id=>withoutTyping.has(id))};
  }
  function traitIcon(path) {
    const icon=element('span','trait-icon');
    icon.setAttribute('aria-hidden','true');
    icon.innerHTML='<svg viewBox="0 0 24 24">'+path+'</svg>';
    return icon;
  }
  function addBadge(row, type, choices, values) {
    const badge=element('span','trait-badge trait-'+type);
    const labels=values.map(id=>choices[id][0]);
    const [name,icon]=values.length>1 ? [type==='reply'?'Mixed replies':'Mixed media',mixedIcon]
      : values.length ? choices[values[0]] : ['Unclassified',unknownIcon];
    const title=(type==='reply'?'How members respond':'Media type')+' · '+(labels.join(', ')||name);
    badge.title=title;
    badge.setAttribute('aria-label',title);
    badge.setAttribute('role','img');
    badge.append(traitIcon(icon),element('span','trait-name',name));
    row.append(badge);
  }
  function decorateTraits(heading, traits) {
    const row=element('span','game-traits');
    if (!traits.methods.length && !traits.clues.length) {
      const pending=element('span','trait-badge trait-pending');
      pending.append(traitIcon(unknownIcon),element('span','trait-name','Unclassified'));
      row.append(pending);
    } else {
      addBadge(row,'reply',responses,traits.methods);
      addBadge(row,'media',media,traits.clues);
    }
    heading.append(row);
  }
  function traitControls(panel, params, render) {
    const bar=element('div','game-trait-filters');
    function select(id, title, placeholder, choices, mixed, param) {
      const field=element('label','trait-field');
      const input=element('select','');
      input.id=id;
      input.setAttribute('aria-controls','unifiedGames');
      input.add(new Option(placeholder,''));
      for (const [key,[label]] of Object.entries(choices)) input.add(new Option(label,key));
      input.add(new Option(mixed,'mixed'));
      input.add(new Option('Unclassified','unknown'));
      input.value=params.get(param)||'';
      if (input.selectedIndex<0) input.selectedIndex=0;
      input.onchange=render;
      field.append(element('span','',title),input);
      bar.append(field);
      return input;
    }
    const reply=select('gameResponseFilter','How members respond','Any response',responses,'Mixed responses','response');
    const clue=select('gameMediaFilter','Media type','Any media',media,'Mixed media','media');
    const quiet=element('button','');
    quiet.type='button';
    quiet.id='gameNoTyping';
    quiet.setAttribute('aria-controls','unifiedGames');
    quiet.append(traitIcon('<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M6 10h.1m8 0h.1m4 0h.1M8 14h4M2 2l20 20"/>'),element('span','','No typing required'));
    let noTyping=params.get('noTyping')==='1';
    quiet.onclick=()=>{noTyping=!noTyping;render()};
    const clear=element('button','clear-traits','Clear');
    clear.type='button';
    clear.setAttribute('aria-label','Clear response, media, component and no typing filters');
    clear.onclick=()=>{
      reset();
      const component=bar.querySelector('#gameComponentFilter');
      if (component) component.value='';
      render();
      reply.focus();
    };
    bar.append(quiet,clear);
    panel.append(bar);
    function reset() {
      reply.value=clue.value='';
      noTyping=false;
    }
    function sync(active,url) {
      bar.hidden=!active;
      if (!active) reset();
      for (const [key,value] of [['response',reply.value],['media',clue.value],['noTyping',noTyping?'1':'']]) {
        if (value) url.searchParams.set(key,value);
        else url.searchParams.delete(key);
      }
      quiet.setAttribute('aria-pressed',String(noTyping));
      clear.hidden=!reply.value&&!clue.value&&!noTyping&&!bar.querySelector('#gameComponentFilter')?.value;
    }
    function match(value, values, mixed) {
      if (!value) return true;
      if (value==='mixed') return mixed;
      if (value==='unknown') return !values.length;
      return values.includes(value);
    }
    function accepts(traits) {
      const {replies,methods,clues}=traits;
      return (!noTyping || traits.noTyping) && match(reply.value,replies,methods.length>1)
        && match(clue.value,clues,clues.length>1);
    }
    return {sync,reset,accepts};
  }
  const byTile=new WeakMap();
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
    const traits=traitsFor(name,variant);
    decorateTraits(heading,traits);
    const link = element('a','',action+' →');
    link.href = href;
    row.append(heading,element('p','',description),link);
    return {row,mode,name,variant,traits,query:key(name+' '+variant)};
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
    const filters=traitControls(panel,params,render);
    const components=window.PineGameComponents?.mount(panel,params,render);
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
    document.getElementById('resetGameFilters').addEventListener('click',()=>{
      chosen='all';filters.reset();components?.reset();
    },true);
    const extras = versions.map(reference);
    const present = new Set();
    let browsing=false;
    function sync(view,url) {
      browsing = view==='Individual'||view==='All Games';
      if (!browsing) chosen='all';
      // The hosting switches and reference-only rows belong to the main
      // catalogue. Member filters can also narrow the ready and live lists.
      const gamesView=browsing || view==='Live' || view==='Launchable';
      panel.hidden=!gamesView;
      group.hidden=!browsing;
      filters.sync(gamesView,url);
      components?.sync(gamesView,url);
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
      let traits=byTile.get(tile);
      if (!traits) {
        traits=traitsFor(name,variant);
        byTile.set(tile,traits);
      }
      if (tile.hidden) return true;
      if (!filters.accepts(traits)) return false;
      if (components && !components.accepts(name,variant)) return false;
      if (!browsing) return true;
      if (chosen!=='all' && chosen!==mode) return false;
      present.add(id);
      return true;
    }
    function append({restricted, sort, limit, count}) {
      if (!browsing || restricted) return count;
      const term = key(search.value);
      for (const {row,mode,name,variant,traits,query} of extras) {
        if (!filters.accepts(traits)) continue;
        if (components && !components.accepts(name,variant)) continue;
        if ((chosen!=='all' && chosen!==mode) || !query.includes(term)) continue;
        if (present.has(query) || (present.has(key(name)) && labels.get(key(name))?.variant===variant)) continue;
        if (name==='GIF Challenge' && (present.has(key(name)) || present.has(key(variant)))) continue;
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
    return {sync,check,append,matches,components,references:()=>extras};
  }
  function decorate(tile, heading) {
    if (!heading || !tile.dataset.run) return;
    const mode=tile.dataset.run, variant=tile.dataset.runVariant;
    const x=heading.querySelector(':scope > .run-badge');
    if (x?.dataset.run===mode && (x.querySelector('.run-variant')?.textContent||'')===variant) return;
    const badge=label(mode,variant);
    if (x) x.replaceWith(badge);
    else heading.append(badge);
    heading.querySelector(':scope > .game-traits')?.remove();
    decorateTraits(heading,byTile.get(tile));
  }
  return {mount,decorate};
})();
