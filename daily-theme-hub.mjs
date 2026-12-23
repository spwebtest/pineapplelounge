import {weekAt} from './bot-theme-week.mjs?v=2';
import {readPlan,eligible,choose,draftFor,choicesFor,prepare,verified} from './daily-theme-plan.mjs?v=1';

const $=id=>document.getElementById(id);
const uk=new Intl.DateTimeFormat('en-GB',{weekday:'short',day:'numeric',month:'short',timeZone:'Europe/London'});
const label=date=>uk.format(Date.parse(date+'T12:00Z'));
const today=()=>weekAt(Date.now()).dates[0];
const plusWeek=date=>new Date(Date.parse(date+'T12:00Z')+7*86400000).toISOString().slice(0,10);
function el(tag,text,css){
  const element=document.createElement(tag);
  if(text)element.textContent=text;
  if(css)element.className=css;
  return element;
}
function button(text,click,description){
  const b=el('button',text,'secondary');
  b.type='button';
  if(description)b.setAttribute('aria-label',description);
  b.onclick=click;
  return b;
}
const errors={
  'not-test':'The test destination could not be confirmed. Check your posting settings.',
  'theme-changed':'A theme changed. Refresh and review the artwork and caption.',
  'schedule-changed':'The schedule changed. Refresh the week and review your picks.',
  'media':'A selected poster could not be verified. Check the file or choose another.',
  'signin':'Sign in as the owner again to check the schedule.'
};

export function mount({api,owner,mediaHeaders,artworkBlob,downloadArtwork,authorised}){
  const root=$('themePlan'),days=$('themeDays'),message=$('themeMessage'),start=$('themeStart');
  const mode=$('themeMode'),season=$('themeSeason'),fill=$('fillThemes'),save=$('saveThemes');
  const drafts=new Map(),urls=new Set();
  let plan,busy=false,dirty=true,filter=[mode.value,season.value];
  const pool=row=>plan.themes.filter(t=>eligible(t,row.date,owner,mode.value,season.value));
  const openGaps=()=>plan.rows.filter(r=>r.kind==='gap'&&!drafts.has(r.date));
  function checkUser(){
    if(!authorised())throw Error('signin');
  }
  async function client(){
    checkUser();
    const headers=await mediaHeaders();
    checkUser();
    return async(path,body,method=body?'POST':'GET')=>{
      checkUser();
      const opts={method,headers:{...headers},credentials:'omit',referrerPolicy:'no-referrer',
        cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000)};
      if(body){
        opts.body=JSON.stringify(body);
        opts.headers['Content-Type']='application/json';
        if(path.startsWith('/rest/v1/community_events'))opts.headers.Prefer='return=representation';
      }
      const response=await fetch(api+path,opts);
      checkUser();
      if([401,403].includes(response.status))throw Error('signin');
      if(method==='HEAD'){
        const mime=(response.headers.get('content-type')||'').split(';')[0];
        const size=Number(response.headers.get('content-length'));
        if(!response.ok||!['image/jpeg','image/png','video/mp4'].includes(mime)||
          !size||size<0||size>(mime==='video/mp4'?50:10)*1024*1024)throw Error('media');
        return;
      }
      if(!response.ok)throw Error('unavailable');
      return response.json();
    };
  }
  function update(){
    start.disabled=busy;
    for(const id of ['reloadThemes','startToday','nextWeek','themeMode','themeSeason'])$(id).disabled=busy;
    season.disabled=busy||mode.value==='Adults-only';
    fill.disabled=busy||!plan||!openGaps().some(r=>pool(r).length);
    $('copyThemes').disabled=busy||!plan;
    days.inert=busy;
    save.disabled=busy||!drafts.size||!plan||dirty;
    save.textContent='Save to calendar'+(drafts.size?' ('+drafts.size+')':'');
    if(!plan)return;
    const n=openGaps().length;
    $('themeSummary').textContent=[n+(n===1?' empty day':' empty days'),drafts.size+' drafts',
      plan.rows.filter(r=>['planned','calendar'].includes(r.kind)&&!drafts.has(r.date)).length+' planned',
      plan.rows.filter(r=>r.kind==='posted').length+' posted'].join(' · ');
  }
  function release(){
    for(const url of urls)URL.revokeObjectURL(url);
    urls.clear();
  }
  function selectDraft(row,theme,focus){
    if(busy)return;
    if(theme)drafts.set(row.date,draftFor(row,theme));
    else drafts.delete(row.date);
    render();
    message.textContent=drafts.size?'Drafts only. Review your choices before saving.':'';
    if(focus)jump(row.date);
  }
  function jump(date){
    const card=days.querySelector('[data-date="'+date+'"]');
    if(!card||root.hidden)return;
    card.scrollIntoView({block:'center'});
    (card.querySelector('select[data-pick]')||card).focus({preventScroll:true});
  }
  function poster(row,draft){
    const {theme}=draft,choices=choicesFor(theme,row.date);
    const box=el('div',null,'themePreview'),copy=el('div');
    const art=el('select');
    art.setAttribute('aria-label','Artwork for '+label(row.date));
    choices.forEach(({name},i)=>art.add(new Option(name,i)));
    art.value=String(choices.findIndex(x=>x.ref===draft.art));
    art.onchange=()=>{draft.art=choices[Number(art.value)].ref;render()};
    const media=el(/\.mp4$/i.test(draft.art)?'video':'img');
    if(media.tagName==='VIDEO'){media.controls=true;media.playsInline=true}
    else media.alt=theme.name+' poster';
    artworkBlob(draft.art).then(blob=>{
      if(!media.isConnected||!authorised())return;
      const url=URL.createObjectURL(blob);
      urls.add(url);media.src=url;
    }).catch(()=>media.replaceWith(el('small','Preview unavailable')));
    const text=el('details');
    text.append(el('summary','Telegram caption'),el('p',theme.telegram_caption));
    copy.append(art,text,downloadArtwork(draft.art,theme.name+'.jpg'));
    box.append(media,copy);
    return box;
  }
  function draw(row){
    const draft=drafts.get(row.date),card=el('li'),head=el('div',null,'hubRow');
    card.dataset.date=row.date;card.dataset.kind=draft?'draft':row.kind;card.tabIndex=-1;
    const time=el('time',label(row.date)+' · '+row.time);
    time.dateTime=row.date;
    const states={posted:'Posted',gap:'Needs a theme',off:'Skipped',review:'Check',planned:plan.active?'Planned':'Paused',
      later:'Rule',calendar:'Calendar',draft:'Draft'};
    head.append(time,el('span',states[card.dataset.kind],'planState'));
    card.append(head);
    if(draft)card.append(el('strong',draft.theme.name),el('small',
      row.kind==='gap'?'Unsaved · '+draft.theme.register:'Replaces '+row.title+' for this date only'));
    else{
      if(row.kind!=='gap'&&row.title!==states[row.kind])card.append(el('strong',row.title));
      card.append(el('small',row.note));
    }
    if(!row.canPick)return card;
    const options=pool(row);
    const controls=el('div',null,'dayChoices'),picker=el('select');
    picker.dataset.pick='';
    picker.setAttribute('aria-label','Choose a theme for '+label(row.date));
    picker.add(new Option(row.kind==='gap'?'Choose a theme':'Keep current choice',''));
    for(const t of options)picker.add(new Option(t.name+(t.register==='Regular'?'':' · '+t.register),t.id));
    picker.value=draft?.theme.id||'';
    picker.onchange=()=>selectDraft(row,options.find(t=>String(t.id)===picker.value));
    const shuffle=button('Shuffle',()=>selectDraft(row,choose(options,draft?.theme)),'Shuffle '+label(row.date));
    shuffle.disabled=!options.length||!!draft&&options.length===1;
    controls.append(picker,shuffle);
    if(row.kind!=='gap'&&!draft){
      const change=el('details');
      change.append(el('summary',row.eventId?'Change this date':'Pick for this date only'));
      card.append(change);change.append(controls);
    }else card.append(controls);
    if(!options.length){
      picker.disabled=true;
      controls.replaceChildren(el('small','No Ready photos match. Try a different register or season, or check the Library.'));
    }
    if(draft)card.append(poster(row,draft));
    return card;
  }
  function render(){
    release();
    days.replaceChildren(...plan.rows.map(draw));
    $('themeSchedule').textContent=(plan.active?'Test group':'Test posting paused')+' · '+plan.mainTime+
      ' UK · '+label(plan.rows[0].date)+' – '+label(plan.rows[6].date);
    update();
  }
  async function load(date,focus){
    if(busy)return;
    busy=true;dirty=true;plan=null;
    start.min=today();start.value=date;
    release();days.replaceChildren();
    $('themeSchedule').textContent='';
    $('themeSummary').textContent='Checking the calendar and weekday rules…';
    message.textContent='';
    update();
    try{
      const current=await readPlan(await client(),owner,date);
      checkUser();
      if(date<today())throw Error('schedule-changed');
      plan=current;dirty=false;
      render();
    }catch(error){
      plan=null;
      $('themeSummary').textContent=errors[error.message]||'Could not check the week. Tap Refresh to try again.';
    }finally{
      busy=false;update();
    }
    if(plan&&focus)jump(focus);
  }
  function reset(date){
    if(busy)return;
    const prior=plan?.rows[0].date||today();
    if(!date||date<today()){start.value=prior;message.textContent='Choose today or a future date.';return}
    if(drafts.size&&!confirm('Discard these unsaved picks and reload the plan?')){start.value=prior;return}
    drafts.clear();
    return load(date);
  }
  async function open(date,theme){
    if(busy)return;
    const first=today();
    const focus=typeof date==='string'&&weekAt(Date.now()).dates.includes(date)?date:null;
    if(!plan||!drafts.size&&(dirty||plan.rows[0].date<first))await load(focus?first:start.value>=first?start.value:first,focus);
    if(!plan)return;
    if(dirty){
      message.textContent='The library or rules changed. Refresh before saving.';
      update();
    }
    if(theme){
      const current=plan.themes.find(t=>t.id===theme.id);
      const row=plan.rows.find(r=>r.canPick&&eligible(current,r.date,owner,'Mixed'));
      if(!row){
        message.textContent='No available date matches this theme. Check your dates and weekday rules.';
        root.scrollIntoView();return;
      }
      if(drafts.has(row.date)&&!confirm('Replace your draft for '+label(row.date)+'?'))return;
      if(!pool(row).some(t=>t.id===theme.id)){
        mode.value='Mixed';season.value='both';season.disabled=false;filter=[mode.value,season.value];
      }
      selectDraft(row,current,true);
    }
  }
  fill.onclick=()=>{
    for(const row of openGaps()){
      const t=choose(pool(row));
      if(t)drafts.set(row.date,draftFor(row,t));
    }
    render();
    message.textContent=openGaps().length?'Some days have no matching Ready photos. Review the drafts.':'Review the drafts before saving.';
  };
  start.onchange=()=>reset(start.value);
  $('nextWeek').onclick=()=>reset(plusWeek(start.value||today()));
  $('startToday').onclick=()=>reset(today());
  $('reloadThemes').onclick=()=>reset(start.value>=today()?start.value:today());
  mode.onchange=season.onchange=()=>{
    if(!plan)return;
    season.disabled=mode.value==='Adults-only';
    if(season.disabled)season.value='regular';
    const remove=[...drafts.values()].filter(d=>!eligible(d.theme,d.date,owner,mode.value,season.value));
    if(remove.length&&!confirm('Clear '+remove.length+' draft picks outside these filters?')){
      [mode.value,season.value]=filter;season.disabled=mode.value==='Adults-only';return;
    }
    filter=[mode.value,season.value];
    for(const d of remove)drafts.delete(d.date);
    render();message.textContent='';
  };
  $('copyThemes').onclick=async()=>{
    const text=plan.rows.map(r=>{
      const t=drafts.get(r.date)?.theme;
      return label(r.date)+' · '+(t?t.name+' (draft)\n'+t.telegram_caption:r.title);
    }).join('\n\n');
    try{await navigator.clipboard.writeText(text);message.textContent='Copied the plan. Nothing scheduled.'}
    catch{message.textContent='Clipboard unavailable. Copy the plan from the screen.'}
  };
  save.onclick=async()=>{
    if(!plan||busy||dirty||!drafts.size)return;
    const selected=plan.rows.filter(r=>drafts.has(r.date));
    const prompt=selected.map(r=>label(r.date)+' · '+r.time+' UK · '+drafts.get(r.date).theme.name+
      (r.kind==='gap'?'':' (replaces '+r.title+')')).join('\n');
    if(!confirm('Save these dates to the test calendar?\n\n'+prompt+'\n\n'+
      (plan.active?'The bot will use these picks at posting time.':'Posting is paused. Saving will leave it paused.')))return;
    busy=true;update();message.textContent='Checking your picks and artwork…';
    const date=start.value,chosen=selected.map(r=>drafts.get(r.date));
    let attempted=false,confirmed=0;
    try{
      const request=await client();
      for(const {art} of chosen){
        const path=art.slice(6).split('/').map(encodeURIComponent).join('/');
        await request('/storage/v1/object/authenticated/theme-media/'+path,null,'HEAD');
      }
      const fresh=await readPlan(request,owner,date);
      const work=prepare(plan,fresh,chosen,owner);
      if(root.hidden||dirty)throw Error('schedule-changed');
      const write=async(events,filter='')=>{
        checkUser();
        const {dates,time}=weekAt(Date.now());
        if(events.some(e=>e.event_date<dates[0]||e.event_date===dates[0]&&
          time>=fresh.rows.find(r=>r.date===e.event_date).time))throw Error('schedule-changed');
        attempted=true;
        const response=await request('/rest/v1/community_events'+filter,filter?events[0]:events,filter?'PATCH':'POST');
        if(!verified(events,response))throw Error('unknown');
        confirmed+=events.length;
      };
      const additions=work.filter(w=>!w.prior).map(w=>w.event);
      if(additions.length)await write(additions);
      for(const {event,prior,updated} of work.filter(w=>w.prior)){
        await write([event],'?id=eq.'+encodeURIComponent(prior)+'&category=eq.Daily%20Themes&approval_status=eq.Approved'+
          '&event_date=eq.'+event.event_date+'&updated_at='+(updated?'eq.'+encodeURIComponent(updated):'is.null'));
      }
      drafts.clear();
      busy=false;
      await load(date);
      const ok=plan&&work.every(({event})=>plan.rows.some(r=>r.date===event.event_date&&r.eventId&&
        ['planned','calendar'].includes(r.kind)&&r.title===event.title));
      message.textContent=ok?'Saved '+confirmed+' to the calendar. '+(plan.active?'Nothing sent now.':'Posting remains paused.'):
        'Calendar saved. Refresh and check the schedule before making any further changes.';
    }catch(error){
      if(attempted){
        dirty=true;
        message.textContent=confirmed+' confirmed. Save interrupted. Refresh and check the calendar before trying again.';
      }else message.textContent=errors[error.message]||'Could not verify the plan. No changes made.';
    }finally{busy=false;update()}
  };
  window.addEventListener('storage',e=>{
    if(e.key!=='pineapple.community.auth.v1'&&e.key!==null)return;
    if($('app').hidden||authorised())return;
    // A different tab can rotate the shared refresh token. Never start
    // another refresh automatically and bounce both tabs back and forth.
    dirty=true;
    release();
    drafts.clear();
    plan=null;
    $('app').hidden=true;
    const expired=el('section');
    expired.append(el('p','Your Pineapple sign-in changed in another tab. Reload to continue.'),
      button('Reload',()=>location.reload()));
    $('app').before(expired);
  });
  return {open,invalidate(){dirty=true;update()}};
}
