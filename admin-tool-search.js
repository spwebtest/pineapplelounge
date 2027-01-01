// Search only the signed-in owner's existing tools. Never index user data, control
// text, form values, private tasks, replies, submissions or Telegram messages.
window.PineToolSearch = (() => {
  'use strict';
  const label = area => area === 'Schedule' ? 'Schedule & Bot' : area;
  const normal = value => value.toLowerCase().normalize('NFKD')
    .replace(/[’']/g,'').replace(/&/g,' and ').replace(/[^a-z0-9]+/g,' ').trim();
  const aliases = {
    'daily-theme-picker.html?plan=week': 'daily photo themes theme picker generator random ideas choose plan',
    'daily-theme-picker.html?posting=rules': 'mono monday weekday rules weeks rotation change theme repeat history pause main group',
    'bot-posting-settings.html': 'posting settings times destinations draft plan offline',
    'bot-management.html#automation': 'bot settings times schedule pause resume stop automation destinations emergency controls',
    'bot-management.html#edition': 'newspaper editor schedule',
    'bot-management.html#quickie': 'quickie scotty surprise timer',
    'bot-game-builder.html': 'build game mixed rounds polls saved games templates manual host timer true false',
    'bot-question-library.html': 'bulk add browse import export questions content game engines scott daily teaser morning glory scotty quickie',
    'bot-teaser-week.html': 'daily teaser hints questions change times',
    'bot-game-week.html': 'automatic schedule hot and cold wheres scotty',
    'bot-sunday.html': 'automatic approvals approve drafts weekly plan',
    'bot-release.html#health':'bot connection checks errors alerts webhook database',
    'bot-release.html#release':'bot rollout sign off release center checklist ready tested approvals',
    'bot-release.html#backup':'bot back up backups recovery restore download JSON',
    'bot-commands.html':'custom replies member commands menu topics permissions',
    'bot-welcome.html':'greetings rules video new members faq',
    'attendance-weekly-test.html': 'attendance club poll votes who is going',
    'admin.html?workspace=Admin#admin-tasks':'todo to do list reminders tasks',
    'admin.html?workspace=Admin#admin-maintenance':'back up backups download restore tasks storage default start home tab page',
    'admin.html?workspace=Admin#admin-forms':'google forms sheets responses applications',
    'website-guide.html': 'instructions help faq walkthrough checklist review notes',
    'website-guide.html#site-access':'permissions roles access recovery restore admin guest hosts',
    'website-guide.html#site-updates':'changes new features update history',
    'bot-management.html#postingHistory':'bot history posting calendar recent activity settings changes',
    'wheres-scotty-hot-cold.html':'scotty hot cold location distance',
    'bot-lock-in.html':'mystery celebrity celeb lock in or pass game bank',
    'member-manager.html':'pinepals members profiles',
    'join.html':'join membership requirements',
    'game-media-lab.html?artwork=match':'bulk upload match assign posters',
    'game-media-lab.html?workspace=audio':'audio editor sound effects trim fade reverse batch tools'
  };
  function element(tag, cls, text) {
    const el=document.createElement(tag);
    if(cls) el.className=cls;
    if(text) el.textContent=text;
    return el;
  }
  function keyFor(href){
    const url=new URL(href,location.href);
    if(url.origin!==location.origin || !url.pathname.endsWith('.html')) return null;
    url.searchParams.delete('v');
    return url.pathname.slice(1)+url.search+url.hash;
  }
  function catalogue(entries){
    const tools=new Map();
    function add(title,href,area,extra=''){
      const key=keyFor(href);
      if(!key || !title) return;
      const words=normal([title,label(area),aliases[key],extra].join(' '));
      if(tools.has(key)){ tools.get(key).words+=' '+words; return; }
      tools.set(key,{title,href,key,area:label(area),words,name:normal(title)});
    }
    // Prefer the actual scheduler or editor to an abbreviated workflow shortcut.
    for(const area of ['Schedule','Community','Creative','Admin','Games']){
      for(const [root,section] of entries){
        if(area!==section)continue;
        for(const fold of root.querySelectorAll('.pa-card[id]')){
          const title=fold.querySelector(':scope > summary span')?.textContent;
          if(title) add(title,'admin.html?workspace='+area+'#'+fold.id,area);
        }
        for(const a of root.querySelectorAll('a[href]')){
          if(a.closest('#unifiedGames,.pa-tasks,.pa-task-backup,.bot-overview,#unclassifiedArtwork,#pineTodo,.pa-metrics'))continue;
          const href=a.getAttribute('href');
          if(!href || href.startsWith('#') || a.hasAttribute('download'))continue;
          const name=(a.querySelector('strong')?.dataset.originalTitle||a.querySelector('strong')?.textContent||a.textContent).trim()
            .replace(/^[^\p{L}\p{N}]+/u,'').replace(/\s*— existing tool ↗$/,'');
          if(!name||name.length>100)continue;
          const title=href==='daily-pineapple.html'?'Daily Pineapple sample':name;
          add(title,href,area,a.querySelector('small')?.textContent||'');
        }
      }
    }
    add('Game Engines','admin.html?workspace=Creative&creative=engines','Creative');
    add('Bot Ready games','admin.html?workspace=Games&run=bot','Games','automatic games catalogue');
    add('Games catalogue','admin.html?workspace=Games','Games','browse games hosting');
    add('Review checklist','website-guide.html#walkthrough','Admin','walkthrough needs work revisit notes');
    for(const a of document.querySelectorAll('#unifiedGames a.tile[data-entry-kind="launch"][href]')){
      const heading=a.querySelector('strong');
      const title=heading?.dataset.originalTitle||heading?.firstChild?.textContent.trim();
      if(title) add(title,a.getAttribute('href'),'Games');
    }
    return tools;
  }
  function mount(dash,nav,entries){
    const shell=element('div','pa-finder');
    shell.id='hubFinder';
    shell.innerHTML=`
      <div class="pa-finder-bar">
        <input id="hubToolSearch" type="search" placeholder="Search all tools" aria-label="Search all tools" aria-controls="hubToolResults" autocomplete="off" enterkeyhint="search">
        <a id="hubSectionHelp">Help</a>
      </div>
      <div class="pa-finder-box" hidden>
        <div class="pa-finder-head"><span role="status"></span><button type="button" class="secondary">Close</button></div>
        <div id="hubToolResults"></div>
        <small class="pa-finder-note"></small>
      </div>`;
    nav.after(shell);
    const input=shell.querySelector('input'),help=shell.querySelector('a');
    const panel=shell.querySelector('.pa-finder-box'),status=panel.querySelector('[role=status]');
    const list=shell.querySelector('#hubToolResults'),closeButton=panel.querySelector('button');
    const note=panel.querySelector('.pa-finder-note');
    const store='pineapple.admin.tools.v1';
    let favourites=[],recent=[],temporary=false,index;
    const safeList=arr=>Array.isArray(arr)?[...new Set(arr.filter(k=>typeof k==='string'&&k.length<256))]:[];
    try{
      const state=JSON.parse(localStorage.getItem(store)||'{}');
      favourites=safeList(state?.favourites);
      recent=safeList(state?.recent).slice(0,5);
    }catch{temporary=true;}
    function save(){
      try{localStorage.setItem(store,JSON.stringify({favourites,recent}));}
      catch{temporary=true;}
    }
    function remember(key){
      if(!index?.has(key))return;
      recent=[key,...recent.filter(k=>k!==key)].slice(0,5);
      save();
    }
    function close(){
      input.value='';
      panel.hidden=true;
      list.replaceChildren();
    }
    function dismiss(){
      input.focus({preventScroll:true});
      close();
    }
    function result(item){
      const row=element('div','pa-tool-row');
      const link=element('a','pa-tool-link');
      link.href=item.href;
      link.append(element('strong','',item.title),element('small','',item.area));
      const star=element('button','pa-star');
      star.type='button';
      const setStar=()=>{
        const saved=favourites.includes(item.key);
        star.setAttribute('aria-pressed',String(saved));
        star.textContent=saved?'★':'☆';
        star.title=(saved?'Remove from favourites · ':'Add to favourites · ')+item.title;
        star.setAttribute('aria-label',star.title);
      };
      setStar();
      star.onclick=()=>{
        const wasSaved=favourites.includes(item.key);
        favourites=wasSaved?favourites.filter(k=>k!==item.key):[item.key,...favourites];
        save();
        if(!input.value.trim()){
          render();
          const match=[...list.querySelectorAll('a')].find(a=>a.href===link.href);
          (match?.nextElementSibling||input).focus({preventScroll:true});
        }else setStar();
        note.textContent=temporary?'Changes will last only on this page.':(wasSaved?'Removed from favourites.':'Saved to favourites on this browser.');
      };
      row.append(link,star);
      list.append(row);
    }
    function render(){
      if(!index)index=catalogue(entries);
      const query=normal(input.value);
      panel.hidden=false;
      list.replaceChildren();
      note.textContent=temporary?'Browser storage unavailable. Changes last only on this page.':'Favourites and recent tools are saved in this browser.';
      if(!query){
        const fav=favourites.map(k=>index.get(k)).filter(Boolean);
        const last=recent.filter(k=>!favourites.includes(k)).map(k=>index.get(k)).filter(Boolean);
        status.textContent='Quick access';
        if(fav.length){list.append(element('h3','','Favourites'));fav.forEach(result);}
        if(last.length){
          const row=element('div','pa-finder-head');
          const clear=element('button','secondary','Clear recent');
          clear.type='button';
          clear.onclick=()=>{recent=[];save();render();input.focus({preventScroll:true});};
          row.append(element('h3','','Recently opened'),clear);list.append(row);
          last.forEach(result);
        }
        if(!last.length && !fav.length){
          status.textContent='Common tools';
          ['daily-theme-picker.html?plan=week','bot-sunday.html','bot-management.html','bot-release.html#health','website-guide.html'].forEach(k=>{if(index.has(k))result(index.get(k));});
        }
      }else{
        const terms=query.split(' ');
        const rank=x=>x.name===query?0:x.name.startsWith(query)?1:x.name.includes(query)?2:3;
        const matches=[...index.values()].filter(x=>terms.every(t=>x.words.includes(t))).sort((a,b)=>rank(a)-rank(b)||a.title.localeCompare(b.title,'en-GB'));
        status.textContent=matches.length?matches.length+(matches.length===1?' tool':' tools'):'No tools found. Try a shorter search.';
        matches.forEach(result);
      }
      list.scrollTop=0;
    }
    // Refresh the directory on open, after dynamic game cards have loaded.
    function open(){if(panel.hidden){index=catalogue(entries);render();}}
    input.addEventListener('focus',open);
    input.addEventListener('click',open);
    input.addEventListener('input',render);
    closeButton.onclick=dismiss;
    shell.addEventListener('keydown',e=>{
      if(e.key==='Escape'&&!panel.hidden){e.preventDefault();dismiss();return;}
      if(e.target===input&&e.key==='Enter'&&normal(input.value)&&!e.isComposing){
        e.preventDefault();list.querySelector('a')?.click();return;
      }
      if(!['ArrowDown','ArrowUp'].includes(e.key) || !(e.target===input||list.contains(e.target)))return;
      e.preventDefault();
      if(panel.hidden)open();
      const all=[...list.querySelectorAll('a')],i=all.indexOf(e.target);
      const next=i<0?(e.key==='ArrowDown'?0:all.length-1):i+(e.key==='ArrowDown'?1:-1);
      (all[next]||input).focus();
    });
    function outside(e){if(!panel.hidden&&!shell.contains(e.target))close();}
    document.addEventListener('pointerdown',outside);
    document.addEventListener('focusin',outside);
    dash.addEventListener('click',e=>{
      const a=e.target.closest('a[href]');
      if(!a || a.getAttribute('href').startsWith('#'))return;
      if(!index)index=catalogue(entries);
      const key=keyFor(a.href);
      if(key)remember(key);
      if(shell.contains(a))setTimeout(close,0);
    },true);
    window.addEventListener('pagehide',close);
    window.addEventListener('pageshow',e=>{if(e.persisted)close();});
    return {select(area){
      close();
      help.href='website-guide.html#'+area.toLowerCase();
      help.setAttribute('aria-label','Help for '+label(area));
    }};
  }
  return {mount};
})();
