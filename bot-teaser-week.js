import {calendarRequest} from './bot-calendar-session.js';
const $=id=>document.getElementById(id);
const el=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n};
const fmt=(options,tz='UTC')=>new Intl.DateTimeFormat('en-GB',{timeZone:tz,...options});
const ymd=fmt({year:'numeric',month:'2-digit',day:'2-digit'},'Europe/London');
const clock=fmt({hour:'2-digit',minute:'2-digit',hourCycle:'h23'},'Europe/London');
const dateLabel=fmt({weekday:'long',day:'numeric',month:'long'});
const weekday=fmt({weekday:'short'});
const dateAt=date=>new Date(date+'T12:00Z');
const ukDate=t=>ymd.format(t).split('/').reverse().join('-');
const add=(d,n)=>new Date(+dateAt(d)+n*86400000).toISOString().slice(0,10);
const today=ukDate(Date.now());
const first=add(today,1);
let start=first,selected=first,dates=new Map(),dirty=new Map(),batch=[],busy=false,connected=false;
const fields=['question','answer','variants','hint','hintTime','release','close','suspense'];
const empty=()=>({question:'',answer:'',variants:'',hint:'',hintTime:'13:00',release:'07:00',close:'20:00',suspense:true});
const draft=()=>{
 const old=dates.get(selected);
 return dirty.get(selected)??(old?{...empty(),release:clock.format(old.releaseAt),close:clock.format(old.closeAt)}:empty());
};
const lines=v=>v.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
const clean=v=>v.normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase();
function validTime(date,value){
 if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(value))return false;
 const t=Date.parse(date+'T'+value+':00Z');
 return [t,t-3600000].filter(x=>ukDate(x)===date&&clock.format(x)===value).length===1;
}
function issue(date,e){
 if(dates.get(date)?.locked)return 'This date is locked.';
 if(!e.question.trim()||!e.answer.trim())return 'Add a question and an answer.';
 const variants=lines(e.variants);
 if(variants.length>20||[e.answer,...variants].some(a=>a.length>256||!clean(a)||clean(a).length>256||clean(a).startsWith('/')))return 'Check your answers. Use up to 20 alternatives, each 256 characters or fewer, without a leading slash.';
 const times=[e.release,...(e.hint.trim()?[e.hintTime]:[]),e.close];
 if(!times.every(t=>validTime(date,t)))return 'Choose valid UK times. Avoid missing or repeated hours when the clocks change.';
 if(times.some((t,i)=>i>0&&t<=times[i-1]))return 'The hint must follow the question and the reveal must come last.';
 if(date<=ukDate(Date.now()))return 'Pick a future day.';
 return '';
}
function week(){return Array.from({length:7},(_,i)=>add(start,i));}
function renderDays(){
 const days=week(),changed=days.filter(d=>dirty.has(d));
 const ready=changed.filter(d=>!issue(d,dirty.get(d)));
 const locked=days.filter(d=>dates.get(d)?.locked).length;
 $('progress').textContent=days.filter(d=>dates.has(d)).length+' of 7 saved'+(locked?' · '+locked+' locked':'');
 $('count').textContent=changed.length?ready.length+' of '+changed.length+' changes ready':'No unsaved changes';
 $('review').disabled=!connected||!changed.length||busy;
 $('days').replaceChildren(...days.map(d=>{
  const tab=el('button',''),value=dirty.get(d),old=dates.get(d);
  const state=value?(issue(d,value)?'Edit':'Ready'):old?.locked?'Locked':old?'Saved':'Empty';
  tab.append(el('span',weekday.format(dateAt(d))),el('b',Number(d.slice(-2))),el('small',state));
  tab.setAttribute('aria-pressed',String(d===selected));
  tab.setAttribute('aria-label',dateLabel.format(dateAt(d))+', '+state);
  tab.classList.toggle('changed',!!value);tab.onclick=()=>select(d);return tab;
 }));
}
function preview(){
 const e=draft(),old=dates.get(selected);
 // The dates API returns only times and a lock flag. Do not invent hint or
 // first-correct settings for a saved date, or treat a lock as a delivery receipt.
 const saved=old&&!dirty.has(selected);
 $('previewTitle').textContent=saved?'Saved times (UK)':'Group preview';
 $('message').hidden=!!saved;
 $('postTime').textContent=saved?'':e.release;
 $('preview').textContent=saved?'':e.question.trim()||'Your question will appear here.';
 const timeline=$('timeline');timeline.replaceChildren();
 const events=saved?[[e.release,'Question'],[e.close,'Reveal']]:
  [[e.hintTime,e.hint.trim()],['First',e.suspense?'One anonymous correct guess notice':''],[e.close,'Answer and number of correct players']];
 for(const [time,label] of events){
  if(!label)continue;
  const row=el('div','');row.append(el('time',time),el('span',label));timeline.append(row);
 }
 $('state').textContent=dirty.has(selected)?'Editing':old?.locked?'Locked':old?'Saved':'New';
 renderDays();
}
function select(date){
 selected=date;
 const old=dates.get(date);
 $('day').textContent=dateLabel.format(dateAt(date));
 $('previous').hidden=!old;
 $('previous').textContent=old?(old.locked?'This test date is read-only. The saved times don’t confirm delivery.':
  'Saving here replaces the draft for '+clock.format(old.releaseAt)+' – '+clock.format(old.closeAt)+' UK time.'):'';
 $('editor').disabled=$('editor').hidden=$('clear').hidden=!!old?.locked;
 const e=draft();
 for(const key of fields)$(key)[key==='suspense'?'checked':'value']=e[key];
 $('extras').open=!!(e.variants||e.hint);
 $('next').disabled=selected===week()[6];
 preview();
}
function state(message){$('status').textContent=message;}
function report(error){
 return error.message==='signin'?'Sign in through Admin Hub, then check your login again.':
 error.message==='denied'?'Only the Pineapple owner can open this calendar. Check your account in Admin Hub.':
 error.message==='conflict'?'The saved version has changed. Keep your changes here and check the latest dates in another tab.':
 'Could not confirm the calendar request. Check saved dates before retrying.';
}
async function connect(){
 if(busy)return;
 if(dirty.size){state('Save or clear your changes before refreshing dates.');return;}
 busy=true;$('connect').disabled=true;
 try{
  const r=await calendarRequest({op:'dates'});
  if(r?.ok!==true||!Array.isArray(r.dates))throw Error();
  dates=new Map(r.dates.map(d=>[d.date,d]));connected=true;
  $('identity').textContent='Owner signed in';$('connect').textContent='Refresh dates';
  $('gate').hidden=true;$('planner').hidden=false;state('');
 }catch(e){state(report(e));}
 finally{busy=false;$('connect').disabled=false;if(connected)select(selected);}
}
$('connect').onclick=connect;
$('first').min=first;$('first').max=add(today,25);$('first').value=first;
$('first').onchange=()=>{
 if(!$('first').checkValidity()||dirty.size){$('first').value=start;state(dirty.size?'Save or clear your changes before switching weeks.':'Pick a week within the next 31 days.');return;}
 state('');start=$('first').value;select(start);
};
for(const key of fields)$(key).oninput=()=>{
 const data=Object.fromEntries(fields.map(k=>[k,$(k)[k==='suspense'?'checked':'value']]));
 data.revision=dirty.get(selected)?.revision??((dates.get(selected)?.revision??0)+1);
 dirty.set(selected,data);state('');preview();
};
$('clear').onclick=()=>{if(!dirty.has(selected)||confirm('Discard unsaved changes for this day? Any saved draft will stay in place.')){dirty.delete(selected);select(selected);state('');}};
$('next').onclick=()=>{select(add(selected,1));if(!$('editor').disabled)$('question').focus();};
$('review').onclick=()=>{
 if(!connected||busy||!dirty.size)return;
 batch=[];$('summary').replaceChildren();
 for(const date of week()){
  const e=dirty.get(date);if(!e)continue;
  const problem=issue(date,e);
  if(problem){select(date);state(dateLabel.format(dateAt(date))+' — '+problem);$('status').scrollIntoView({block:'nearest'});return;}
  const {revision,release,close,suspense}=e,hasHint=!!e.hint.trim();
  const entry={date,revision,release,close,suspense,question:e.question.trim(),answer:e.answer.trim(),variants:lines(e.variants),
   hints:hasHint?[e.hint.trim()]:[],hintTimes:hasHint?[e.hintTime]:[],approved:true};
  batch.push(entry);
  const item=el('article','');
  item.append(el('strong',dateLabel.format(dateAt(date))+' · '+release+' – '+close+(dates.has(date)?' · REPLACE':'')),
   el('p',entry.question),el('p','Answer · '+[entry.answer,...entry.variants].join(' / ')));
  if(hasHint)item.append(el('p','Hint at '+e.hintTime+' · '+e.hint.trim()));
  item.append(el('p','Anonymous notice '+(suspense?'on':'off')));
  $('summary').append(item);
 }
 $('approved').checked=false;$('save').disabled=true;$('notice').textContent='';$('confirm').showModal();
};
$('approved').onchange=()=>{$('save').disabled=busy||!$('approved').checked;};
$('back').onclick=()=>$('confirm').close();
$('confirm').oncancel=e=>{if(busy)e.preventDefault();};
$('confirm').onclose=()=>{$('summary').replaceChildren();batch=[];};
$('save').onclick=async()=>{
 if(!batch.length||!$('approved').checked||busy)return;
 busy=true;$('back').disabled=$('approved').disabled=$('save').disabled=true;$('notice').textContent='Saving…';
 try{
  const r=await calendarRequest({op:'saveDraft',entries:batch});
  if(r?.ok!==true||!Array.isArray(r.schedule)||r.schedule.length!==batch.length||
   !batch.every((d,i)=>r.schedule[i]?.date===d.date&&r.schedule[i]?.revision===d.revision&&r.schedule[i]?.enabled===false))throw Error();
  for(const d of r.schedule){dates.set(d.date,{...d,locked:false});dirty.delete(d.date);}
  state(batch.length+(batch.length===1?' draft':' drafts')+' saved in Pineapple Games Test. Scheduled games are unchanged.');
  $('confirm').close();$('status').scrollIntoView({block:'nearest'});
 }catch(e){$('notice').textContent=report(e);}
 finally{busy=false;$('approved').disabled=$('back').disabled=false;$('approved').checked=false;select(selected);}
};
window.addEventListener('beforeunload',e=>{if(dirty.size){e.preventDefault();e.returnValue=true;}});
function scrub(){dirty.clear();batch=[];$('summary').replaceChildren();$('planner').hidden=true;connected=false;for(const id of fields)if(id!=='suspense')$(id).value='';$('preview').textContent='';$('timeline').replaceChildren();$('gate').hidden=false;$('identity').textContent='Owner access';if($('confirm').open)$('confirm').close();}
window.addEventListener('pagehide',scrub);
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
window.addEventListener('storage',e=>{if((e.key===null||e.key==='pineapple.community.auth.v1')&&!e.newValue){scrub();location.reload();}});
connect();
