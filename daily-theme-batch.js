// Daily Theme Picker draft imports. No artwork, scheduling or messaging calls.
(() => {
  'use strict';
  const days = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
  const registers = ['Regular','Adults-only','Seasonal'];
  const seasons = {'all-year':'All year',spring:'Spring',summer:'Summer',autumn:'Autumn',winter:'Winter'};
  const occasions = {none:'None',christmas:'Christmas',halloween:'Halloween',valentine:'Valentine’s Day',easter:'Easter','new-year':'New Year',other:'Other'};
  const normal = text => text.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
  const key = row => row.register + '/' + normal(row.name);
  const validDate = s => /^\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse('2000-'+s+'T00:00Z')) &&
    new Date('2000-'+s+'T00:00Z').toISOString().slice(5,10)===s;
  const weekday = value => days.find(d=>[d,d.slice(0,3)].some(v=>v.toLowerCase()===value.toLowerCase()));

  function preview(text, options, owner, existing=[]) {
    if(!owner) throw Error('Sign in to your own library to add themes.');
    const {register='Regular',fallback='',season='',occasion=''}=options;
    if(!registers.includes(register) || (fallback&&!days.includes(fallback)) ||
       (season&&!Object.hasOwn(seasons,season)) || (occasion&&!Object.hasOwn(occasions,occasion))) {
      throw Error('Check the selected settings.');
    }
    const start=register==='Seasonal' ? options.start?.trim() : '';
    const end=register==='Seasonal' ? options.end?.trim() : '';
    if((start||end) && !(validDate(start)&&validDate(end))) {
      throw Error('Enter both seasonal dates in MM-DD format or leave both blank.');
    }
    const seen=new Set(existing.filter(r=>r.owner_id===owner).map(key));
    const output=[];
    for(const [i,line] of text.split(/\r\n?|\n/).entries()) {
      if(!line.trim())continue;
      const cells=line.split(line.includes('\t')?'\t':'|').map(x=>x.trim());
      const [name,dayInput='',description='',caption='']=cells;
      if(!output.length && /^(?:name|title|theme(?: name| title)?)$/i.test(name) &&
         /^(?:day|weekday)?$/i.test(dayInput))continue;
      if(cells.every(c=>!c))continue;
      const inferred=days.filter(day=>new RegExp('\\b'+day+'\\b','i').test(name));
      const day=dayInput ? weekday(dayInput) : inferred.length===1 ? inferred[0] : fallback;
      const result={line:i+1,name,day};
      output.push(result);
      if(cells.slice(4).some(Boolean))result.reason='Extra columns';
      else if(!normal(name))result.reason='Missing name';
      else if(dayInput&&!day)result.reason='Invalid day';
      else if(!dayInput&&inferred.length>1)result.reason='Specify a single weekday in column two';
      else if(!day)result.reason='Choose a fallback weekday or fill column two';
      else if(seen.has(key({name,register})))result.reason='Already in your library or repeated in this list';
      else {
        result.draft={
          owner_id:owner,name,day,register,type:options.category?.trim()||'Photo theme',
          description,telegram_caption:caption || '🍍 '+name.toUpperCase()+' 🍍'+(description?'\n\n'+description:''),
          theme_season:season||null,theme_occasion:occasion||null,
          season_start:start||null,season_end:end||null,is_ready:false
        };
        seen.add(key(result.draft));
      }
    }
    return output;
  }

  async function existingRows(db, owner) {
    const rows=[];
    for(let offset=0;;offset+=500) {
      const page=await db('?select=owner_id,name,register&owner_id=eq.'+encodeURIComponent(owner)+
        '&order=id&limit=500&offset='+offset);
      rows.push(...page);
      if(page.length<500)return rows;
    }
  }

  // Recheck the selected account and names. A previously skipped row must never
  // become a new insert behind the preview, even if another tab removed a theme.
  async function save(drafts, {getUser,db}) {
    const owner=getUser();
    if(!owner||!drafts.length||drafts.some(d=>d.owner_id!==owner||d.is_ready!==false)) {
      throw Error('Open your own library and preview the list again.');
    }
    const current=await existingRows(db,owner);
    const used=new Set(current.filter(r=>r.owner_id===owner).map(key));
    const fresh=drafts.filter(d=>!used.has(key(d)));
    if(getUser()!==owner)throw Error('Library changed. Preview the list again.');
    if(!fresh.length)return 0;
    // One ordinary insert. A uniqueness conflict leaves existing entries intact.
    const inserted=await db('','POST',fresh);
    if(inserted.length!==fresh.length || inserted.some((d)=>d.owner_id!==owner||d.is_ready!==false)) {
      throw Error('Check your library before retrying. Some results could not be verified.');
    }
    return inserted.length;
  }

  function mount(container, services) {
    if(container.querySelector('[data-theme-batch]'))return;
    const add=(parent,tag,text='',cls='')=>{
      const e=document.createElement(tag);
      e.textContent=text;
      if(cls)e.className=cls;
      parent.append(e);
      return e;
    };
    const panel=add(container,'div');
    panel.dataset.themeBatch='';
    const controls=[];
    const field=(parent,label,tag='input',options)=>{
      const wrap=add(parent,'label',label);
      const el=add(wrap,tag);
      if(options)for(const [value,title] of Object.entries(options))el.append(new Option(title,value));
      controls.push(el);
      return el;
    };
    const note=(parent,text)=>add(parent,'p',text,'season-note');
    add(panel,'p','Paste one title per line. We’ll pick up weekdays from titles such as Sunset Sunday.');
    const list=field(panel,'Theme list','textarea');
    list.rows=5;
    list.placeholder='Sunset Sunday\nBright Tuesday\nCoastal colours | Friday | Show us a seaside view';
    note(panel,'For more detail, paste spreadsheet columns or use Name | Day | Description | Caption. The day column overrides the title. Leave the caption blank to generate one.');
    const grid=add(panel,'div','','season-grid');
    const fallback=field(grid,'Fallback weekday','select',{'':'Choose if needed',...Object.fromEntries(days.map(d=>[d,d]))});
    const register=field(grid,'Register','select',Object.fromEntries(registers.map(r=>[r,r])));
    const category=field(grid,'Category');
    category.placeholder='Photo theme';
    const season=field(grid,'Season','select',{'':'Automatic',...seasons});
    const occasion=field(grid,'Occasion','select',{'':'Automatic',...occasions});
    const dates=add(panel,'div','','season-grid');
    const start=field(dates,'Annual start (MM-DD)'),end=field(dates,'Annual end (MM-DD)');
    start.placeholder='12-01';end.placeholder='02-28';
    note(dates,'Use the same date twice for a single occasion. You can leave both dates blank until you edit the drafts.');
    dates.hidden=true;
    note(panel,'These settings apply to the whole list. Season and occasion are filters. For annual posting dates, choose Seasonal under Register. Drafts stay out of weekly picks until you mark them Ready.');
    const actions=add(panel,'div','','season-actions');
    const check=add(actions,'button','Preview themes'),submit=add(actions,'button','Save drafts');
    check.type=submit.type='button';
    submit.hidden=true;
    const status=add(panel,'p');
    status.setAttribute('role','status');
    const results=add(panel,'div');
    results.style.cssText='max-height:22rem;overflow:auto;overflow-wrap:anywhere';
    let drafts=[],busy=false;
    function clear() {
      drafts=[];submit.hidden=true;results.replaceChildren();status.textContent='';
      dates.hidden=register.value!=='Seasonal';
    }
    function lock(value) {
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
        const owner=services.getUser();
        if(!owner)throw Error('Sign in to your own library to add themes.');
        if(!list.value.trim())throw Error('Paste some theme names first.');
        status.textContent='Checking for duplicates…';
        const rows=await existingRows(services.db,owner);
        if(owner!==services.getUser())throw Error('Library changed. Preview the list again.');
        const items=preview(list.value,{fallback:fallback.value,register:register.value,category:category.value,
          season:season.value,occasion:occasion.value,start:start.value,end:end.value},owner,rows);
        if(!items.length)throw Error('Paste at least one theme below the headings.');
        for(const item of items) {
          const line=add(results,'div');
          line.style.cssText='padding:8px 0;border-top:1px solid #70538c';
          add(line,'strong',item.line+'. '+(item.name||'Untitled'));
          if(item.reason) {
            add(line,'span',' · Skipped · '+item.reason).style.color='#ffda8b';
          } else {
            drafts.push(item.draft);
            add(line,'span',' · '+item.day+' · Draft');
            const details=add(line,'details');
            add(details,'summary','Description and caption');
            add(details,'p',item.draft.description||'Add a description later');
            add(details,'p',item.draft.telegram_caption).style.whiteSpace='pre-wrap';
          }
        }
        status.textContent=drafts.length+' new · '+(items.length-drafts.length)+' skipped. Review the list below.';
        submit.textContent='Save '+drafts.length+(drafts.length===1?' draft':' drafts');
        submit.hidden=!drafts.length;
      }catch(e){status.textContent=e.message}
      finally{lock(false)}
    };
    submit.onclick=async()=>{
      if(busy||!drafts.length)return;
      lock(true);
      status.textContent='Saving drafts…';
      try {
        const count=await save(drafts,services);
        const skipped=drafts.length-count;
        const report=count+(count===1?' draft saved':' drafts saved')+
          (skipped?' · '+skipped+' already added elsewhere':'')+'.';
        clear();
        status.textContent=report;
        try{await services.reloadRows()}
        catch{status.textContent=report+' Refresh the page to see your library.'}
      }catch(e){
        clear();
        status.textContent=e.message+' Your list is still here. Preview again to check which themes need saving.';
      }finally{lock(false)}
    };
  }
  window.PineThemeBatch=Object.freeze({mount,preview,save});
})();
