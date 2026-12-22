// Ecclesia shares a title key across both daily themes and club events.
(() => {
  'use strict';
  const {seasons,occasions}=window.PineThemeSeasons;
  const days=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday','Weekend'];
  const choices=['Any day',...days];
  const normal=s=>s.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
  const keys=rows=>new Set(rows.map(row=>normal(row.title)));
  const weekday=value=>choices.find(day=>day.toLowerCase()===value.toLowerCase() ||
    (day!=='Weekend' && day.slice(0,3).toLowerCase()===value.toLowerCase()));

  function preview(text, settings={}, existing=[]) {
    const {fallback='Any day',category='',season='',occasion=''}=settings;
    if(!choices.includes(fallback) || (season&&!Object.hasOwn(seasons,season)) ||
       (occasion&&!Object.hasOwn(occasions,occasion)))throw Error('Check the selected settings.');
    const seen=keys(existing),items=[];
    for(const [index,line] of text.split(/\r\n?|\n/).entries()) {
      const cells=line.split(line.includes('\t')?'\t':'|').map(c=>c.trim());
      if(cells.every(c=>!c))continue;
      const [title,input='',description='',caption='']=cells;
      if(!items.length && /^(?:title|name|theme(?: title| name)?)$/i.test(title) &&
         /^(?:day|weekday)?$/i.test(input))continue;
      const matches=days.filter(day=>new RegExp('\\b'+day+'\\b','i').test(title));
      const day=input?weekday(input):matches[0]||fallback;
      const key=normal(title);
      const item={line:index+1,title};
      items.push(item);
      if(cells.slice(4).some(Boolean))item.reason='Extra columns';
      else if(!key)item.reason='Missing title';
      else if(!day)item.reason='Invalid weekday';
      else if(!input && matches.length>1)item.reason='Specify one day in column two';
      else if(seen.has(key))item.reason='Title already in Ecclesia or repeated in this list';
      else {
        seen.add(key);
        item.draft={
          title,weekday:day==='Any day'?null:day,description:description||null,
          category:category.trim()||null,concept_type:'Daily theme',
          telegram_caption:caption || title.toUpperCase()+(description?'\n\n'+description:''),
          publication_status:'Draft',used_or_unused_status:'Unused',
          theme_season:season||null,theme_occasion:occasion||null
        };
      }
    }
    return items;
  }

  async function titles({db,getUser},editor) {
    const rows=[];
    if(!editor||editor!==getUser())throw Error('Sign in to Ecclesia and preview the list again.');
    for(let offset=0;;offset+=500) {
      const page=await db('?select=title&order=title&limit=500&offset='+offset);
      if(editor!==getUser())throw Error('Editor changed. Preview the list again.');
      rows.push(...page);
      if(page.length<500)return rows;
    }
  }

  async function save(drafts,services,editor) {
    const seen=keys(await titles(services,editor));
    const fresh=drafts.filter(d=>!seen.has(normal(d.title)));
    if(services.getUser()!==editor)throw Error('Editor changed. Preview the list again.');
    // Insert only previewed titles. A concurrent title conflict must not update the old row.
    const rows=fresh.length?await services.db('','POST',fresh):[];
    const confirmed=new Set(rows.filter(r=>r.publication_status==='Draft' &&
      r.concept_type==='Daily theme' && r.used_or_unused_status==='Unused').map(r=>r.title));
    const saved=fresh.filter(d=>confirmed.has(d.title)).length;
    return {saved,skipped:drafts.length-fresh.length,unconfirmed:fresh.length-saved};
  }

  function mount(container,services) {
    if(container.querySelector('[data-ecclesia-batch]'))return;
    const add=(parent,tag,text='',cls='')=>{
      const el=document.createElement(tag);
      el.textContent=text;
      if(cls)el.className=cls;
      parent.append(el);
      return el;
    };
    const panel=add(container,'div');
    panel.dataset.ecclesiaBatch='';
    const controls=[];
    const field=(parent,label,tag,options)=>{
      const el=add(add(parent,'label',label),tag);
      if(options)for(const [value,title] of Object.entries(options))el.append(new Option(title,value));
      controls.push(el);
      return el;
    };
    add(panel,'p','Paste one theme per line. A weekday in the title sets the day automatically.');
    const list=field(panel,'Theme list','textarea');
    list.rows=5;
    list.placeholder='Sunset Sunday\nWeekend plans\nCoastal colours | Friday | Show us a seaside view';
    add(panel,'p','Paste spreadsheet columns or use Title | Day | Description | Caption. A day in column two overrides the title. Leave the caption blank to use the title and description.','season-note');
    const grid=add(panel,'div','','season-grid');
    const fallback=field(grid,'Fallback weekday','select',Object.fromEntries(choices.map(d=>[d,d])));
    const category=field(grid,'Category','input');
    category.placeholder='Optional tag';
    category.setAttribute('list','ecTypes');
    const season=field(grid,'Season','select',{'':'Automatic',...seasons});
    const occasion=field(grid,'Occasion','select',{'':'Automatic',...occasions});
    add(panel,'p','Category, season and occasion apply to the whole list. New themes are saved as unused drafts in Ecclesia. Nothing is scheduled or posted.','season-note');
    const actions=add(panel,'div','','season-actions');
    const check=add(actions,'button','Preview themes'),submit=add(actions,'button','Save drafts');
    check.type=submit.type='button';
    submit.hidden=true;
    const status=add(panel,'p');
    status.setAttribute('role','status');
    const results=add(panel,'div');
    results.style.cssText='max-height:22rem;overflow:auto;overflow-wrap:anywhere';
    let drafts=[],editor=null,busy=false;
    function clear(){
      drafts=[];editor=null;submit.hidden=true;results.replaceChildren();status.textContent='';
    }
    function lock(value){
      busy=value;
      for(const el of [...controls,check,submit])el.disabled=value;
      panel.setAttribute('aria-busy',String(value));
    }
    for(const el of controls)el.oninput=el.onchange=clear;
    check.onclick=async()=>{
      if(busy)return;
      clear();
      lock(true);
      try {
        if(!list.value.trim())throw Error('Paste some theme titles first.');
        editor=services.getUser();
        status.textContent='Checking for duplicates…';
        const rows=await titles(services,editor);
        const items=preview(list.value,{fallback:fallback.value,category:category.value,
          season:season.value,occasion:occasion.value},rows);
        if(!items.length)throw Error('Paste at least one theme below the headings.');
        for(const item of items) {
          const line=add(results,'div');
          line.style.cssText='padding:8px 0;border-top:1px solid #70538c';
          add(line,'strong',item.line+'. '+(item.title||'Untitled'));
          if(item.reason){
            add(line,'span',' · Skipped · '+item.reason).style.color='#ffda8b';
          }else{
            drafts.push(item.draft);
            add(line,'span',' · '+(item.draft.weekday||'Any day')+' · Draft');
            const details=add(line,'details');
            add(details,'summary','Description and caption');
            add(details,'p',item.draft.description||'Add a description later');
            add(details,'p',item.draft.telegram_caption).style.whiteSpace='pre-wrap';
          }
        }
        status.textContent=drafts.length+' new · '+(items.length-drafts.length)+' skipped. Review the list below.';
        submit.textContent='Save '+drafts.length+(drafts.length===1?' draft':' drafts');
        submit.hidden=!drafts.length;
      }catch(e){clear();status.textContent=e.message}
      finally{lock(false)}
    };
    submit.onclick=async()=>{
      if(busy||!drafts.length)return;
      lock(true);
      status.textContent='Saving drafts…';
      try {
        const {saved,skipped,unconfirmed}=await save(drafts,services,editor);
        const report=saved+(saved===1?' draft saved':' drafts saved')+
          (skipped?' · '+skipped+' already added elsewhere':'')+
          (unconfirmed?' · '+unconfirmed+' unconfirmed. Preview again before retrying.':'.');
        const active=editor===services.getUser();
        clear();
        status.textContent=report;
        if(active)try{await services.reloadRows()}
        catch{status.textContent=report+' Refresh the page to see the latest themes.'}
      }catch(e){
        clear();
        status.textContent=e.message+' Your list is still here. Preview again to check which themes need saving.';
      }finally{lock(false)}
    };
  }
  window.EcclesiaBatch=Object.freeze({mount,preview});
})();
