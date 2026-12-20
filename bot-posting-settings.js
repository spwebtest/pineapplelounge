'use strict';
(()=>{
 const api=window.PineBotPostingPlan;if(!api)return;
 const $=id=>document.getElementById(id),storageKey='pineapple.bot.posting.draft.v1';
 let plan;try{plan=api.load(localStorage.getItem(storageKey));}catch{plan=api.makeDefault();}
 const nextFmt=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 const days=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
 const nodes=new Map();
 function el(tag,text,cls){const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(cls)x.className=cls;return x;}
 function label(parent,title,control){const l=el('label');l.append(el('span',title),control);parent.append(l);return l;}
 function select(options){const s=el('select');for(const [v,label] of options){const o=new Option(label,v);s.add(o);}return s;}
 function time(){const t=el('input');t.type='time';t.required=true;return t;}
 function renderStatus(){const paused=plan.paused;$('pause').textContent=paused?'Resume draft plan':'Pause draft plan';for(const w of api.workflows){
  const row=plan.rows[w.id],n=nodes.get(w.id);n.dayLabel.hidden=row.frequency!=='weekly';n.timeLabel.hidden=row.frequency==='manual';if(n.revealLabel)n.revealLabel.hidden=row.frequency==='manual';
  const valid=api.validate(plan);let next=valid?api.nextRun(plan,w.id,Date.now()):null;
  n.next.textContent=!valid?'Check the draft times.':paused?'Draft paused':!row.enabled?'Not included in draft':row.frequency==='manual'?'Manual only':next?'Proposed next: '+nextFmt.format(next)+' UK':'No valid next date';
 }}
 function render(){
  $('cards').replaceChildren();nodes.clear();
  for(const w of api.workflows){const row=plan.rows[w.id],card=el('article',undefined,'card'),heading=el('div',undefined,'card-heading'),fields=el('div',undefined,'fields');heading.append(el('h2',w.title),el('span',w.state,'status'));card.append(heading,el('p',w.description),el('div','Destination: '+w.destination,'destination'));
   const enabled=el('input');enabled.type='checkbox';enabled.checked=row.enabled;const check=el('label',undefined,'check');check.append(enabled,el('span','Include in draft plan'));card.append(check);
   const f=select([['daily','Daily'],['weekly','Weekly'],['manual','Manual']]);f.value=row.frequency;label(fields,'Repeat',f);
   const day=select(days.map((d,i)=>[String(i),d]));day.value=String(row.day);const dayLabel=label(fields,'Day',day);
   const t=time();t.value=row.time;const timeLabel=label(fields,'Posting time (UK)',t);
   let revealLabel;if(w.id==='teaser'){const reveal=time();reveal.value=row.reveal;revealLabel=label(fields,'Reveal time (UK)',reveal);reveal.onchange=()=>{row.reveal=reveal.value;changed()};}
   card.append(fields);const next=el('div',undefined,'next'),links=el('div',undefined,'tool-links'),a=w.url?el('a','Open existing tool →'):el('span','Host tools in development','destination');if(w.url)a.href=w.url;if(w.id==='teaser'){const planner=el('a','Open weekly drafts →');planner.href='bot-teaser-week.html';links.append(planner);}else links.append(a);card.append(next,links);$('cards').append(card);
   nodes.set(w.id,{next,dayLabel,timeLabel,revealLabel});
   const changed=()=>{$('status').textContent='Unsaved draft changes.';renderStatus();};
   enabled.onchange=()=>{row.enabled=enabled.checked;changed()};f.onchange=()=>{row.frequency=f.value;changed()};day.onchange=()=>{row.day=Number(day.value);changed()};t.onchange=()=>{row.time=t.value;changed()};
  }renderStatus();
 }
 $('save').onclick=()=>{const v=api.validate(plan);if(!v){$('status').textContent='Check times: teaser reveal must be after posting time.';return;}try{localStorage.setItem(storageKey,JSON.stringify(v));$('status').textContent='Draft saved on this device. No Telegram settings changed.';}catch{$('status').textContent='Could not save this device draft.';}};
 $('pause').onclick=()=>{plan.paused=!plan.paused;$('status').textContent=plan.paused?'Draft paused. Existing automations are unchanged.':'Draft resumed. No automation started.';renderStatus();};
 $('reset').onclick=()=>{if(!confirm('Reset the device draft only? Existing queues and workflows are unchanged.'))return;plan=api.makeDefault();$('status').textContent='Defaults restored in draft. Save to keep changes.';render();};render();
})();
