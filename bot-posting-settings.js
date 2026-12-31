'use strict';
(()=>{
 const api=window.PineBotPostingPlan;
 if(!api){document.getElementById('status').textContent='Draft planner unavailable. Reload to try again.';return;}
 const $=id=>document.getElementById(id),storageKey='pineapple.bot.posting.draft.v1';
 let plan;try{plan=api.load(localStorage.getItem(storageKey));}catch{plan=api.makeDefault();}
 const nextFmt=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 const days=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
 const nodes=new Map();
 function el(tag,text,cls){const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(cls)x.className=cls;return x;}
 function label(parent,title,control){const l=el('label');l.append(el('span',title),control);parent.append(l);return l;}
 function select(options){const s=el('select');for(const [v,label] of options){const o=new Option(label,v);s.add(o);}return s;}
 function time(){const t=el('input');t.type='time';t.required=true;return t;}
 function timeProblem(w){
  const {time,reveal}=plan.rows[w.id],n=nodes.get(w.id);
  if(!time)return [n.post,'Choose a posting time for '+w.title+'.'];
  if(n.reveal&&!reveal)return [n.reveal,'Choose a reveal time for '+w.title+'.'];
  if(n.reveal&&(time<w.time||time>=w.reveal))return [n.post,'Post Morning Glory between 07:00 and 09:59 UK.'];
  if(n.reveal&&reveal>w.reveal)return [n.reveal,'Reveal the Morning Glory answer by 10:00 UK.'];
  if(n.reveal&&reveal<=time)return [n.reveal,'Set the Morning Glory reveal later than its posting time.'];
  return null;
 }
 function renderStatus(){const paused=plan.paused,valid=api.validate(plan);$('pause').textContent=paused?'Resume draft plan':'Pause draft plan';for(const w of api.workflows){
  const row=plan.rows[w.id],n=nodes.get(w.id);n.dayLabel.hidden=row.frequency!=='weekly';n.timeLabel.hidden=row.frequency==='manual';if(n.revealLabel)n.revealLabel.hidden=row.frequency==='manual';
  const problem=timeProblem(w);
  for(const input of [n.post,n.reveal])if(input)input.setAttribute('aria-invalid',String(problem?.[0]===input));
  const next=valid?api.nextRun(plan,w.id,Date.now()):null;
  n.next.textContent=problem?problem[1]:paused?'Draft paused':!row.enabled?'Not included in draft':row.frequency==='manual'?'Manual only':!valid?'Waiting for valid draft times.':next?'Proposed next run · '+nextFmt.format(next)+' UK':'No valid next date';
 }}
 function render(){
  $('cards').replaceChildren();nodes.clear();
  for(const w of api.workflows){const row=plan.rows[w.id],card=el('article',undefined,'card'),heading=el('div',undefined,'card-heading'),fields=el('div',undefined,'fields');
   const games=w.id==='games';
   heading.append(el('h2',w.title),el('span',games?'Test tools':w.state,'status'));
   card.append(heading,el('p',games?'Host Hot & Cold manually or schedule a game from the weekly planner.':w.description),el('div','Draft destination · '+w.destination,'destination'));
   const enabled=el('input');enabled.type='checkbox';enabled.checked=row.enabled;const check=el('label',undefined,'check');check.append(enabled,el('span','Include in draft plan'));card.append(check);
   const f=select([['daily','Daily'],['weekly','Weekly'],['manual','Manual']]);f.value=row.frequency;label(fields,'Repeat',f);
   const day=select(days.map((d,i)=>[String(i),d]));day.value=String(row.day);const dayLabel=label(fields,'Day',day);
   const t=time();t.value=row.time;const timeLabel=label(fields,'Posting time (UK)',t);
   let reveal,revealLabel;
   if(w.id==='teaser'){
    t.min=w.time;t.max='09:59';
    reveal=time();reveal.min='07:01';reveal.max=w.reveal;reveal.value=row.reveal;
    revealLabel=label(fields,'Reveal time (UK)',reveal);
    reveal.onchange=()=>{row.reveal=reveal.value;changed()};
   }
   card.append(fields);
   const next=el('div',undefined,'next'),links=el('div',undefined,'tool-links');
   function link(title,href){const a=el('a',title+' →');a.href=href;links.append(a);}
   if(w.id==='teaser')link('Open Morning Glory','bot-teaser-week.html');
   else if(games){link('Hot & Cold',w.url);link('Weekly planner','bot-game-week.html');}
   else if(w.url)link('Open '+w.title,w.url);
   card.append(next,links);$('cards').append(card);
   next.id='next-'+w.id;
   for(const input of [t,reveal])if(input)input.setAttribute('aria-describedby',next.id);
   nodes.set(w.id,{next,dayLabel,timeLabel,revealLabel,post:t,reveal});
   const changed=()=>{$('status').textContent='Unsaved draft changes.';renderStatus();};
   f.onchange=()=>{
    row.frequency=f.value;
    // The stored plan requires valid times even while Manual hides those fields.
    if(row.frequency==='manual'&&timeProblem(w)){
     t.value=row.time=w.time;
     if(reveal)reveal.value=row.reveal=w.reveal;
     renderStatus();
     $('status').textContent='Manual mode selected for '+w.title+'. Invalid times reset to defaults. Save to keep this change.';
    }else changed();
   };
   enabled.onchange=()=>{row.enabled=enabled.checked;changed()};day.onchange=()=>{row.day=Number(day.value);changed()};t.onchange=()=>{row.time=t.value;changed()};
  }renderStatus();
 }
 $('save').onclick=()=>{
  const v=api.validate(plan);
  if(!v){
   renderStatus();
   const problem=api.workflows.map(timeProblem).find(Boolean);
   $('status').textContent=problem?.[1]||'Check your draft settings before saving.';
   problem?.[0].focus();
   return;
  }
  try{localStorage.setItem(storageKey,JSON.stringify(v));$('status').textContent='Draft saved on this device. No Telegram settings changed.';}catch{$('status').textContent='Could not save this device draft.';}
 };
 $('pause').onclick=()=>{plan.paused=!plan.paused;$('status').textContent=(plan.paused?'Draft paused. ':'Draft resumed. ')+'Save draft plan to keep this change. Telegram settings are unchanged.';renderStatus();};
 $('reset').onclick=()=>{if(!confirm('Reset the device draft only? Existing queues and workflows are unchanged.'))return;plan=api.makeDefault();$('status').textContent='Defaults restored in draft. Save to keep changes.';render();};render();
})();
