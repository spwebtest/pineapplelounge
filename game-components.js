/* Games workspace. Read only the media inventory, never download or play files.
   The catalogue groups some editions together. The dashboard counts versions. */
window.PineGameComponents = (() => {
  'use strict';
  const types = {
    intro:  ['Intro video', 'Intro videos'],
    effects:['Sound effects', 'Sound effects'],
    music:  ['Background music', 'Music'],
    winner: ['Winner celebration', 'Celebrations'],
    outro:  ['Outro video', 'Outro videos']
  };
  const keys = Object.keys(types);
  const labels = {
    intro:'Has intro video', effects:'Has sound effects', music:'Has background music',
    winner:'Has winner celebration', outro:'Has outro video'
  };
  const isSaved = state => state==='saved' || state==='shared';
  const words = value => value.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g,'');
  const element = (tag, cls, label) => {
    const el = document.createElement(tag);
    if (cls) el.className=cls;
    if (label) el.textContent=label;
    return el;
  };
  function choices(select, all) {
    select.add(new Option(all,''));
    for (const id of keys) select.add(new Option(labels[id],id));
    for (const id of keys) select.add(new Option('Missing '+types[id][0].toLowerCase(),'missing-'+id));
    select.add(new Option('Could not check','unknown'));
  }
  function matches(record, filter) {
    if (!filter) return true;
    if (filter==='unknown') return keys.some(id=>record[id].state==='unknown');
    if (filter.startsWith('missing-')) return record[filter.slice(8)].state==='missing';
    return isSaved(record[filter].state);
  }
  function inspect(game, type, inventory) {
    const cues=game.slots[type];
    if (!cues?.length) return {state:'unsupported'};
    const local=inventory.get(game.folder);
    if (!local) return {state:'unknown'};
    // The Deal variants can borrow four sounds from Classic. They never
    // borrow its intro, music or other videos.
    const fallback=type==='effects' && ['deal-or-no-deal-chaos','noel-or-no-noel','noel-or-no-noel-chaos'].includes(game.folder);
    const base=fallback && inventory.get('deal-or-no-deal');
    const direct=cues.filter(c=>local.has(c));
    const inherited=cues.filter(c=>fallback && base?.has(c) && !local.has(c));
    if (!direct.length && fallback && !base) return {state:'unknown'};
    const count=direct.length+inherited.length;
    const state=!count?'missing':(!direct.length || game.folder!==game.id)?'shared':'saved';
    return {state, count, total:cues.length, cue:direct[0]||inherited[0]||cues[0], builtIn:game.defaults.includes(type),
      incomplete:fallback&&!base, inherited:inherited.length};
  }

  function mount(panel, params, render) {
    const catalogue=window.PineComponentCatalogue;
    if (!catalogue) return;
    const games=[...catalogue.games].sort((a,b)=>a.title.localeCompare(b.title,'en-GB'));
    const folders=[...new Set(games.map(g=>g.folder))];
    const bar=panel.querySelector('.game-trait-filters');
    const field=element('label','trait-field component-field');
    const filter=element('select');
    filter.id='gameComponentFilter';
    filter.setAttribute('aria-controls','unifiedGames');
    choices(filter,'All components');
    filter.value=params.get('component')||'';
    if (filter.selectedIndex<0) filter.selectedIndex=0;
    field.append(element('span','','Components'),filter);
    bar.querySelector('#gameNoTyping').before(field);
    const note=element('p','gc-filter-note');
    note.setAttribute('role','status');
    note.hidden=true;
    const panelView=element('details');
    panelView.id='gameComponents';
    panelView.innerHTML=`
      <summary><span>Game components</span><small>View dashboard</small></summary>
      <div class="gc-body">
        <div class="gc-top">
          <div><h3>Saved media by game</h3><p id="componentStatus" role="status"></p></div>
          <button id="refreshComponents" type="button">Refresh media</button>
        </div>
        <div class="gc-totals" role="group" aria-label="Show versions with saved media"></div>
        <p class="gc-help">Each total shows versions with saved files out of those that support the component. Shared files count for each version. Select a total to filter.</p>
        <div class="gc-query">
          <label>Find a version<input id="componentSearch" type="search" autocomplete="off" placeholder="Search all versions"></label>
          <label>Show in dashboard<select id="componentView"></select></label>
          <button type="button" class="gc-all">Show all</button>
        </div>
        <div class="gc-key"><span data-state="saved">Saved</span><span data-state="shared">Shared</span>
          <span data-state="missing">Missing file</span><span data-state="default">Built-in fallback</span>
          <span data-state="unsupported">— Not supported</span></div>
        <p class="gc-help">Select a status to open Media Lab. A fraction shows how many slots have files. Built-in cards and sounds work without uploads and appear under missing files.</p>
        <div class="gc-shown" role="status"></div>
        <div class="gc-scroll" tabindex="0" role="region" aria-label="Component availability">
          <table><thead><tr><th scope="col">Game version</th></tr></thead><tbody id="gameComponentRows"></tbody></table>
        </div>
      </div>`;
    const get=sel=>panelView.querySelector(sel);
    const status=get('#componentStatus'), refresh=get('#refreshComponents');
    const totals=get('.gc-totals'), view=get('#componentView'), search=get('#componentSearch');
    const shown=get('.gc-shown'), body=get('#gameComponentRows'), scroll=get('.gc-scroll');
    const subheading=get('summary small'), showAll=get('.gc-all');
    choices(view,'All versions');
    const buttons=new Map();
    for (const key of keys) {
      const th=element('th','',types[key][0]);
      th.scope='col';
      get('thead tr').append(th);
      const button=element('button');
      button.type='button';
      button.append(element('span','',types[key][1]),element('b','','…'));
      button.onclick=()=>{
        view.value=view.value===key?'':key;
        search.value='';
        showRows();
      };
      totals.append(button);
      buttons.set(key,button);
    }
    panel.append(note,panelView);
    let records=null, busy=false, failures=0;
    const rowIndex=new Map();
    function showRows() {
      const query=words(search.value);
      let count=0;
      for (const [game,row] of rowIndex) {
        row.hidden=!(words(game.title).includes(query) && matches(records.get(game),view.value));
        if (!row.hidden) count++;
      }
      for (const [key,button] of buttons) button.setAttribute('aria-pressed',String(view.value===key));
      scroll.scrollTop=0;
      scroll.hidden=!count;
      shown.textContent=count ? count+' of '+games.length+' versions' : records?'No matching versions.':'';
      showAll.disabled=!search.value&&!view.value;
    }
    function drawTable() {
      rowIndex.clear();
      const rows=document.createDocumentFragment();
      for (const game of games) {
        const row=element('tr');
        row.dataset.game=game.id;
        const heading=element('th','',game.title);
        heading.scope='row';
        row.append(heading);
        for (const key of keys) {
          const item=records.get(game)[key];
          const cell=element('td');
          cell.dataset.component=key;
          cell.dataset.state=item.state;
          const label=types[key][0];
          cell.append(element('span','gc-mobile-label',label));
          const fallback=item.state==='missing' && item.builtIn;
          const caption=({unsupported:'—',unknown:'Unchecked',shared:'Shared',saved:'Saved',missing:fallback?'Built-in':'Missing'})[item.state];
          const badge=element(item.cue?'a':'span','gc-badge',caption);
          badge.dataset.state=fallback?'default':item.state;
          const hint=game.title+' · '+label+' · '+(caption==='—'?'Not supported':caption);
          if (item.cue) {
            const folder=item.state==='shared' && item.inherited ? 'deal-or-no-deal' : game.folder;
            const url=new URLSearchParams({workspace:'av',game:folder,cue:item.cue});
            badge.href='game-media-lab.html?'+url.toString()+'#savedMediaPanel';
            badge.target='_blank';
            badge.rel='noopener';
            if (item.total>1 && item.count) {
              badge.textContent+=' '+item.count+(item.incomplete?'+':'/'+item.total);
            }
            badge.title=hint+(item.inherited?' · '+item.inherited+' from Classic':'')+' · Open Media Lab';
            badge.setAttribute('aria-label',badge.title);
          } else badge.setAttribute('aria-label',hint);
          cell.append(badge);
          row.append(cell);
        }
        rows.append(row);
        rowIndex.set(game,row);
      }
      body.replaceChildren(rows);
      for (const [key,button] of buttons) {
        const states=games.map(g=>records.get(g)[key].state);
        const supported=states.filter(s=>s!=='unsupported').length;
        const saved=states.filter(isSaved).length;
        const pending=states.filter(s=>s==='unknown').length;
        button.lastChild.textContent=(pending===supported?'?':saved)+' / '+supported;
        button.title=types[key][0]+' · '+saved+' with files · '+supported+' supported'+(pending?' · '+pending+' unchecked':'');
      }
      showRows();
    }
    function updateNote() {
      note.hidden=!filter.value;
      panel.toggleAttribute('data-checking-media',!!filter.value&&!records);
      if (!filter.value) return;
      if (busy || !records) { note.textContent='Checking saved media…'; return; }
      const n=games.filter(game=>matches(records.get(game),filter.value)).length;
      note.textContent=n+' matching '+(n===1?'version':'versions')+' before other filters. A card can cover several versions.'+
        (failures?' '+failures+' media folders could not be checked. Open Game components to retry.':'');
    }
    async function scan() {
      if (busy || !panel.isConnected || !panel.getClientRects().length) return;
      busy=true;
      refresh.disabled=true;
      updateNote();
      const inventory=new Map();
      let done=0, next=0;
      panelView.setAttribute('aria-busy','true');
      status.textContent='Checking saved media…';
      const check = async () => {
        while(next<folders.length) {
          const folder=folders[next++];
          try {
            const names=await window.PineMedia.componentInventory(folder);
            if (Array.isArray(names)) inventory.set(folder,new Set(names));
          } catch { /* Unavailable folders are never counted as missing. */ }
          done++;
          if (done%10===0) status.textContent='Checked '+done+' of '+folders.length+' media folders…';
        }
      };
      // Share one listing across all versions using the same media folder.
      await Promise.all(Array.from({length:4},check));
      records=new Map(games.map(game=>[game,Object.fromEntries(keys.map(key=>[key,inspect(game,key,inventory)]))]));
      failures=folders.length-inventory.size;
      busy=false;
      refresh.disabled=false;
      panelView.setAttribute('aria-busy','false');
      status.textContent=failures ? failures+' media '+(failures===1?'folder':'folders')+' unavailable. Refresh to check again.'
        : games.length+' game versions · Checked '+new Date().toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
      drawTable();
      document.dispatchEvent(new Event('game-components-checked'));
      if (filter.value) render();
      else updateNote();
    }
    function ensure() {
      if (!records && !busy && (panelView.open || filter.value)) scan();
    }
    // Deep links must wait for the account gate and Games workspace to open.
    new ResizeObserver(() => {
      if (!busy && !records) requestAnimationFrame(ensure);
    }).observe(panel);
    refresh.onclick=scan;
    search.oninput=showRows;
    view.onchange=showRows;
    showAll.onclick=()=>{view.value=search.value='';showRows();search.focus()};
    panelView.ontoggle=()=>{
      subheading.textContent=panelView.open?'Close dashboard':'View dashboard';
      const url=new URL(location.href);
      if (panelView.open) url.searchParams.set('components','1');
      else {
        url.searchParams.delete('components');
        if (url.hash==='#gameComponents') url.hash='';
      }
      history.replaceState(history.state,'',url);
      ensure();
    };
    panelView.open=params.get('components')==='1'||location.hash==='#gameComponents';
    filter.onchange=()=>{render();ensure()};
    function reset() {
      filter.value='';
      view.value=search.value='';
      if (records) showRows();
    }
    function sync(active,url) {
      if (!active) {
        filter.value='';
        panelView.open=false;
      }
      if (filter.value) url.searchParams.set('component',filter.value);
      else url.searchParams.delete('component');
      updateNote();
    }
    function accepts(name,variant) {
      if (!filter.value) return true;
      if (!records) return false;
      return catalogue.forTitle(name,variant).some(game=>matches(records.get(game),filter.value));
    }
    // Completion can reuse this inventory without fetching the same media twice.
    function summary(name,variant) {
      const games=catalogue.forTitle(name,variant);
      if (!games.length) return [];
      return games.map(game=>{
        if (!records) return {title:game.title};
        const record=records.get(game);
        const supported=keys.filter(k=>record[k].state!=='unsupported');
        return {title:game.title, saved:supported.filter(k=>isSaved(record[k].state)).map(k=>types[k][0]),
          unknown:supported.some(k=>record[k].state==='unknown')};
      });
    }
    function review(title) {
      view.value='';
      search.value=title;
      panelView.open=true;
      showRows();
      ensure();
      panelView.scrollIntoView({block:'start'});
    }
    return {sync,reset,accepts,summary,review};
  }
  return {mount};
})();
