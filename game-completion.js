/* Owner dashboard. Use the same review records as the catalogue, without
   changing the publication status, schedules, game questions or bot settings. */
window.PineGameCompletion = (() => {
  'use strict';
  const model=window.PineCompletionModel;
  const pageSize=12;
  function el(tag,cls,label) {
    const node=document.createElement(tag);
    if(cls) node.className=cls;
    if(label!==undefined) node.textContent=label;
    return node;
  }
  function action(label,cls,handler){
    const button=el('button',cls,label);
    button.type='button';
    button.onclick=handler;
    return button;
  }
  function link(parent,label,href) {
    if(!href)return;
    const url=new URL(href,location.href);
    if(url.origin!==location.origin)return;
    const a=el('a','',label);
    a.href=url.href;
    a.target='_blank';
    a.rel='noopener';
    parent.append(a);
  }
  function mount({source,components,reviews,save}) {
    const panel=el('details');
    panel.id='gameCompletion';
    panel.innerHTML=`
    <summary><span>Game completion</span><small>Review games</small></summary>
    <div class="finish-body">
      <div class="finish-top">
        <div><h3>Launch checklist</h3><p id="completionStatus" role="status">Connecting to the catalogue…</p></div>
        <div class="finish-actions">
          <button type="button" id="completionArt" disabled>Check artwork</button>
          <button type="button" id="completionRefresh" disabled>Refresh checks</button>
        </div>
      </div>
      <div class="finish-content" hidden>
        <div class="finish-totals" role="group" aria-label="Game review totals"></div>
        <p class="finish-tip">Open a game to review its checks. The percentage includes launch approval and excludes optional items. Approval only records your decision here.</p>
        <div class="finish-query">
          <label>Find a game<input type="search" id="completionSearch" placeholder="Game, variant or engine" autocomplete="off"></label>
          <label>Show games<select id="completionFilter"></select></label>
          <label>Sort by<select id="completionSort">
            <option value="next">Closest to launch</option><option value="least">Least complete</option>
            <option value="name">Game name</option>
          </select></label>
          <button type="button" id="completionClear">Show all</button>
        </div>
        <div class="finish-range" role="status"></div>
        <div id="completionRows"></div>
        <div class="finish-pages"><button type="button">Previous</button><span></span><button type="button">Next</button></div>
      </div>
    </div>`;
    document.getElementById('gameRunFilter').append(panel);
    const get=s=>panel.querySelector(s);
    const search=get('#completionSearch'), filter=get('#completionFilter'), sort=get('#completionSort');
    const status=get('#completionStatus'), rows=get('#completionRows'), totals=get('.finish-totals');
    const refresh=get('#completionRefresh'), scan=get('#completionArt'), content=get('.finish-content');
    const pages=get('.finish-pages'), range=get('.finish-range');
    const summary=get('summary small'), drafts=new Map(), artCache=new Map();
    let failed=false, connected=null, games=[], active='', page=0, loaded=false, loading=false, scanning=false;
    let catalogue=null, packs=null, saving=false, artCount=0, artTotal=0, announce='', dirtyCatalogue=false;
    const filters=[
      ['','All games'],['work','Needs work'],['approval','Awaiting approval'],['ready','Ready to launch'],
      ['hold','On hold'],['untouched','No saved review'],['draft','Unsaved changes'],
      ...Object.entries(model.labels).map(([id,name])=>[id,'Check '+name.toLowerCase()]),
      ['art-unknown','Artwork unchecked'],['art-missing','Missing artwork'],['bot-games','All bot formats']
    ];
    for(const [value,text] of filters) filter.add(new Option(text,value));
    function match(g,result,kind) {
      if(!kind)return true;
      if(kind==='untouched')return !reviews.has(g.key);
      if(kind==='draft')return !!drafts.get(g.key)?.dirty;
      if(kind==='bot-games')return ['bot','test'].includes(g.mode);
      if(kind==='art-unknown'||kind==='art-missing'){
        const art=g.art||g.tile?.dataset.artworkState;
        return !g.perDraft && result.pending.some(c=>c.id==='art') && (kind==='art-missing'?art==='missing':art!=='missing');
      }
      return result.state===kind || result.pending.some(c=>c.id===kind);
    }
    function select(kind) {
      filter.value=kind;
      search.value='';
      page=0;
      draw();
    }
    for(const [id,label] of filters.slice(0,5)){
      const button=action('', 'finish-total',()=>select(id));
      button.dataset.filter=id;
      button.append(el('span','',label),el('b','','…'));
      totals.append(button);
    }
    function flash(){
      const warnings=[];
      if(!catalogue)warnings.push('Rules unavailable');
      if(!packs)warnings.push('Pack list unavailable');
      if(scanning)warnings.push('Artwork '+artCount+' of '+artTotal);
      else {
        const known=games.filter(g=>['saved','missing'].includes(g.art||g.tile?.dataset.artworkState)).length;
        const perDraft=games.filter(g=>g.perDraft).length;
        warnings.push('Artwork checked for '+known+' of '+(games.length-perDraft)+(perDraft?' · '+perDraft+' per draft':''));
      }
      const draftCount=[...drafts.values()].filter(d=>d.dirty).length;
      if(draftCount)warnings.push(draftCount+' unsaved');
      status.textContent=[announce,...warnings].filter(Boolean).join(' · ');
      refresh.disabled=scan.disabled=loading||scanning||saving;
    }
    function review(g){
      return model.report(g,model.decode(reviews.get(g.key)));
    }
    function gameRow(g,r){
      const card=el('section','finish-row');
      card.dataset.game=g.key;
      card.dataset.score=String(r.score);
      card.dataset.state=r.state;
      const toggle=action('', 'finish-toggle',()=>{
        if(saving)return;
        const opened=active!==g.key;
        const previous=rows.querySelector('.finish-editor');
        if(previous){
          previous.parentElement.querySelector('.finish-toggle').setAttribute('aria-expanded','false');
          previous.remove();
        }
        active=opened?g.key:'';
        toggle.setAttribute('aria-expanded',String(opened));
        if(opened){
          edit(card,g);
          if(!g.art&&!scanning) inspectArt(g);
          if(toggle.getBoundingClientRect().top<62 || toggle.getBoundingClientRect().bottom>innerHeight-160)toggle.scrollIntoView({block:'start'});
        }
      });
      toggle.setAttribute('aria-expanded',String(active===g.key));
      const title=el('span','finish-title');
      const type=({bot:'Bot Ready',test:'Bot testing',host:'You host',build:'In progress'})[g.mode];
      title.append(el('strong','',g.name),el('small','',[g.variant,type,g.stage==='On hold'?'':g.stage&&'Catalogue · '+g.stage].filter(Boolean).join('  ·  ')));
      const meter=el('span','finish-meter');
      const bar=el('progress');
      bar.value=r.done;bar.max=r.total;bar.setAttribute('aria-label','Saved completion');
      meter.append(el('b','',r.score+'%'),bar,el('small','',r.done+' of '+r.total));
      const next=el('span','finish-next',r.state==='work'?'Check '+r.next.toLowerCase():r.next);
      if(drafts.get(g.key)?.dirty)next.textContent='Unsaved changes';
      toggle.append(title,meter,next);
      card.append(toggle);
      if(active===g.key)edit(card,g);
      return card;
    }
    function updateTotals(all){
      summary.textContent=panel.open?'Close dashboard':all.filter(([,r])=>r.ready).length+' ready';
      for(const b of totals.children){
        const kind=b.dataset.filter;
        b.lastChild.textContent=all.filter(([g,r])=>match(g,r,kind)).length;
        b.setAttribute('aria-pressed',String(filter.value===kind));
      }
    }
    function draw(){
      if(!loaded||!panel.open)return;
      const all=games.map(g=>[g,review(g)]);
      updateTotals(all);
      const term=model.norm(search.value);
      const found=all.filter(([g,r])=>match(g,r,filter.value)&&model.norm([g.name,g.variant,g.engine].join(' ')).includes(term));
      if(sort.value==='next'){
        const order={approval:0,work:1,hold:2,ready:3};
        found.sort(([,a],[,b])=>order[a.state]-order[b.state]||b.score-a.score);
      }else if(sort.value==='least')found.sort(([,a],[,b])=>a.score-b.score);
      const pageCount=Math.ceil(found.length/pageSize);
      page=Math.max(0,Math.min(page,pageCount-1));
      const start=page*pageSize;
      const visible=found.slice(start,start+pageSize);
      range.textContent=found.length?(start+1)+'–'+(start+visible.length)+' of '+found.length+' games and formats':'No games match these filters.';
      pages.hidden=pageCount<2;
      pages.firstElementChild.disabled=page===0;
      pages.lastElementChild.disabled=page>=pageCount-1;
      pages.querySelector('span').textContent=(page+1)+' / '+pageCount;
      rows.replaceChildren(...visible.map(([g,r])=>gameRow(g,r)));
      flash();
    }
    function showComponents(box,g){
      box.replaceChildren();
      for(const item of components?.summary(g.name,g.variant)||[]){
        const line=el('div','finish-component');
        const text=!item.saved?'Check saved files':item.saved.length?item.saved.join(', '):item.unknown?'Check unavailable':'No custom files';
        line.append(action(item.title,'',()=>components.review(item.title)),el('span','',text));
        box.append(line);
      }
      box.hidden=!box.children.length;
      if(!box.hidden)box.prepend(el('strong','','Presentation media · optional'));
    }
    function edit(card,g) {
      let draft=drafts.get(g.key);
      if(!draft || !draft.dirty){
        const previous=reviews.get(g.key);
        draft={...model.decode(previous),previous};
        drafts.set(g.key,draft);
      }
      const form=el('div','finish-editor');
      const tools=el('div','finish-tools');
      const route=window.PineGameMatch.route(g.name);
      if(!g.reference)link(tools,'Edit game','admin.html?workspace=Creative&organiser=1&editGame='+encodeURIComponent(g.key));
      link(tools,g.reference?'Open tool':'Open host',g.href||route.href);
      link(tools,'Artwork','game-artwork-library.html');
      link(tools,'Rules','game-rules.html');
      const bank=g.name==='Scotty’s Quickie'?'quickie':g.name==='Morning Glory'?'teaser':'';
      link(tools,bank?'Question library':'Content',bank?'bot-question-library.html?bank='+bank:
        'community-planning.html?manager=games&tab=prepared');
      const checks=el('div','finish-checks');
      const media=el('div','finish-components');
      const approval=el('label','finish-approval');
      const tick=el('input','finish-approve');tick.type='checkbox';
      approval.append(tick,el('span','','Approve for launch'));
      const instruction=el('p','finish-instruction');
      const message=el('p','finish-message');
      message.setAttribute('role','status');
      const controls=el('div','finish-controls');
      const saveButton=action('Save review','finish-save',async()=>{
        if(saving||!draft.dirty)return;
        if(draft.previous!==reviews.get(g.key)){
          message.textContent='Not saved. This review changed. Discard your draft and check it again.';
          return;
        }
        if(!model.report(g,draft).canApprove)draft.approved=false;
        saving=true;
        for(const c of form.querySelectorAll('button,select,input'))c.disabled=true;
        message.textContent='Saving review…';
        flash();
        try{
          await save(g.key,model.encode(draft,draft.previous),draft.previous);
          drafts.delete(g.key);
          announce=g.name+(draft.approved?' approved for launch':' review saved');
          active='';
          saving=false;
          draw();
          const target=[...rows.children].find(c=>c.dataset.game===g.key)?.firstChild || search;
          target.focus({preventScroll:true});
          if(target.getBoundingClientRect().top<60)target.scrollIntoView({block:'center'});
        }catch{
          saving=false;
          for(const c of form.querySelectorAll('button,select,input'))c.disabled=false;
          message.textContent='Not saved. Your changes are still here. Check the connection and try again.';
          update();
        }
      });
      const discard=action('Discard changes','',()=>{
        drafts.delete(g.key);draw();
      });
      controls.append(saveButton,discard);
      form.append(tools);
      if(g.ruleWarning)form.append(el('p','finish-warning','The saved rules ask for numbers. In this video round, members type the song titles they hear. Review the rules before approving.'));
      form.append(checks,media,approval,instruction,controls,message);
      card.append(form);
      function change(){
        draft.dirty=true;
        announce='';
        message.textContent='';
        update();
      }
      function update(){
        const r=model.report(g,draft);
        if(!r.canApprove)draft.approved=false;
        tick.disabled=!r.canApprove||saving;
        tick.checked=draft.approved;
        saveButton.disabled=discard.disabled=!draft.dirty||saving;
        for(const c of r.checks){
          const check=checks.querySelector('[data-check="'+c.id+'"]');
          check.dataset.state=c.state;
          check.querySelector('small').textContent=c.note;
          check.querySelector('.finish-mark').textContent=({done:'✓',todo:'○',skip:'–'})[c.state];
        }
        instruction.textContent=(draft.dirty?'Preview · ':'')+r.score+'% · '+
          (r.held?'Change the catalogue stage to continue.':r.canApprove?'Approval does not post a game or change the bot.':
            r.pending.length+' required '+(r.pending.length===1?'check left.':'checks left.')+
            (g.mode==='test'?' This format still needs its Bot Ready test.':''));
        card.querySelector('.finish-next').textContent=draft.dirty?'Unsaved changes':
          r.state==='work'?'Check '+r.next.toLowerCase():r.next;
        flash();
      }
      for(const c of model.report(g,draft).checks){
        const check=el('div','finish-check');
        check.dataset.check=c.id;
        const label=el('span','finish-check-label');
        label.append(el('b','',c.label),el('small'));
        const mark=el('span','finish-mark');
        mark.setAttribute('aria-hidden','true');
        check.append(mark,label);
        if(!c.locked){
          const choice=el('select');
          choice.setAttribute('aria-label',c.label+' for '+g.name);
          const initial=c.optional?'Optional':['art','rules','content'].includes(c.id)?'Automatic':'Not checked';
          choice.add(new Option(initial,''));
          choice.add(new Option(c.optional?'Required · ready':'Confirmed','yes'));
          choice.add(new Option(c.optional?'Required · missing':'Needs work','no'));
          if(c.skip)choice.add(new Option('Optional','skip'));
          choice.value=draft.choices[c.id]||'';
          choice.onchange=()=>{draft.choices[c.id]=choice.value;change()};
          check.append(choice);
        }
        checks.append(check);
      }
      tick.onchange=()=>{draft.approved=tick.checked;change()};
      form.addEventListener('evidence',()=>{update();showComponents(media,g)});
      showComponents(media,g);
      update();
    }
    // Check the same poster sources as the game cards. Keep lookup failures
    // separate from an empty folder and reuse shared results within this visit.
    async function inspectArt(g) {
      if(g.perDraft)return;
      const task=async()=>{
        let unknown=!catalogue;
        g.posterNote='';
        if(g.reference && g.variant==='60-second round'){
          try{
            if(await window.PineMedia.quickiePosterAvailable()){
              g.posterNote='Original bot poster found';
              return 'saved';
            }
          }catch{unknown=true}
        }
        if(g.reference && ['Showdown Saturday','Rate the Flirt'].includes(g.name)){
          const shared=g.name==='Rate the Flirt'?'Flirt or Divert':g.name;
          try{
            const result=await window.PineMedia.themePosterMatch(shared);
            if(result.state==='saved'){
              g.posterNote='Shared · '+shared;
              return 'saved';
            }
          }catch{unknown=true}
        }
        for(const id of g.ids)for(const cue of ['thumbnail','thumbnail-christmas','thumbnail-alternative']){
          const key=id+'/'+cue;
          if(!artCache.has(key)) artCache.set(key,window.PineMedia.status(id,cue).catch(()=>null));
          const result=await artCache.get(key);
          if(result?.state==='saved')return 'saved';
          if(result?.state!=='missing')unknown=true;
        }
        return unknown?'unknown':'missing';
      };
      if(!g.reading)g.reading=task().catch(()=>'unknown');
      g.art=await g.reading;
      if(active===g.key && !saving)rows.querySelector('.finish-editor')?.dispatchEvent(new Event('evidence'));
      if(!scanning && !saving && panel.open && games.includes(g)){
        const card=[...rows.children].find(c=>c.dataset.game===g.key);
        const r=review(g);
        if(card){
          card.dataset.state=r.state;
          card.dataset.score=String(r.score);
          const meter=card.querySelector('.finish-meter');
          meter.firstChild.textContent=r.score+'%';
          meter.lastChild.textContent=r.done+' of '+r.total;
          meter.querySelector('progress').value=r.done;
        }
        updateTotals(games.map(item=>[item,review(item)]));
        flash();
      }
    }
    async function batch(items) {
      scanning=true;
      artCount=0;
      artTotal=items.length;
      let next=0;
      flash();
      const worker=async()=>{
        while(next<items.length){
          const g=items[next++];
          await inspectArt(g);
          artCount++;
          if(artCount%5===0)flash();
        }
      };
      await Promise.all(Array.from({length:5},worker));
      scanning=false;
      draw();
    }
    scan.onclick=async()=>{
      if(scanning||loading||saving)return;
      artCache.clear();
      for(const g of games)g.reading=null;
      announce='';
      await batch(games.filter(g=>!g.perDraft));
    };
    async function populate(reset=false) {
      const previous=new Map(games.map(g=>[g.key,g]));
      const current=source();
      await Promise.all(current.map(async g=>{
        const prior=previous.get(g.key);
        if(prior&&!reset){g.art=prior.art;g.reading=prior.reading;g.posterNote=prior.posterNote}
        const alias=window.PineGameMatch.aliases[model.norm(g.name)];
        const ids=await window.resolveGameArtworkIds(g.name,catalogue||[]);
        if(alias&&!ids.includes(alias))ids.unshift(alias);
        model.linkEvidence(g,catalogue,packs,ids);
      }));
      games=current;
      dirtyCatalogue=false;
    }
    async function load(){
      if(loading||scanning||saving||!connected)return;
      failed=false;
      loading=true;
      const repeat=new Set(games.filter(g=>g.art).map(g=>g.key));
      refresh.disabled=scan.disabled=true;
      announce='';
      status.textContent='Checking rules and content…';
      try{
        const results=await Promise.allSettled([window.PineMedia.catalogue(),window.PineMedia.completionPacks()]);
        [catalogue,packs]=results.map(r=>r.status==='fulfilled'&&Array.isArray(r.value)?r.value:null);
        artCache.clear();
        await populate(true);
        // A guide link may open a known catalogue entry for review. Only
        // apply it on first load so Refresh keeps the owner's current filters.
        if(!loaded){
          const key=new URLSearchParams(location.search).get('reviewGame');
          const game=key && games.find(g=>g.key===key);
          if(game){
            active=game.key;
            search.value=game.name;
          }
        }
        loaded=true;
        content.hidden=false;
        loading=false;
        draw();
        // Check saved approvals immediately. The whole-library scan is opt-in.
        const verify=games.filter(g=>{
          const d=model.decode(reviews.get(g.key));
          return !g.perDraft&&(repeat.has(g.key)||(d.approved&&!d.choices.art)||g.key===active);
        });
        if(verify.length)await batch(verify);
      }catch{
        loading=false;
        failed=true;
        loaded=false;
        content.hidden=true;
        refresh.disabled=false;
        status.textContent='Could not load the checklist. Refresh checks to retry.';
      }
    }
    function changed(){
      dirtyCatalogue=true;
      if(panel.open&&loaded&&!saving&&!loading&&!scanning)populate().then(draw);
    }
    function ensure(){
      if(!panel.open||!panel.getClientRects().length||!connected)return;
      if(!loaded)load();
      else if(dirtyCatalogue)changed();
      else draw();
    }
    function access(ok){
      connected=ok;
      if(!ok){
        loaded=false;
        status.textContent='Could not read saved reviews. Reload Games to reconnect.';
        content.hidden=true;
        return;
      }
      ensure();
    }
    search.oninput=filter.onchange=sort.onchange=()=>{page=0;draw()};
    get('#completionClear').onclick=()=>{select('');search.focus()};
    refresh.onclick=load;
    for(const button of [pages.firstElementChild,pages.lastElementChild]){
      button.onclick=()=>{
        page+=button===pages.firstElementChild?-1:1;
        draw();
        range.scrollIntoView({block:'start'});
        rows.querySelector('button')?.focus({preventScroll:true});
      };
    }
    document.addEventListener('game-components-checked',()=>{
      if(!saving)rows.querySelector('.finish-editor')?.dispatchEvent(new Event('evidence'));
    });
    panel.ontoggle=()=>{
      summary.textContent=panel.open?'Close dashboard':loaded?games.filter(g=>review(g).ready).length+' ready':'Review games';
      const url=new URL(location.href);
      if(panel.open)url.searchParams.set('completion','1');
      else{
        url.searchParams.delete('completion');
        url.searchParams.delete('reviewGame');
        if(url.hash==='#gameCompletion')url.hash='';
      }
      history.replaceState(history.state,'',url);
      ensure();
    };
    panel.open=new URLSearchParams(location.search).get('completion')==='1'||location.hash==='#gameCompletion';
    if(panel.open)requestAnimationFrame(()=>panel.scrollIntoView({block:'start'}));
    new ResizeObserver(()=>{
      if(panel.open && !failed && !loaded && !loading && connected && panel.getClientRects().length)requestAnimationFrame(ensure);
    }).observe(panel);
    return {connected:access,changed};
  }
  return {mount};
})();
