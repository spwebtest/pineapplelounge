import {calendarRequest} from './bot-calendar-session.js?v=questions1';
const $=id=>document.getElementById(id);
const el=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n};
const fmt=(options,tz='UTC')=>new Intl.DateTimeFormat('en-GB',{timeZone:tz,...options});
const ymd=fmt({year:'numeric',month:'2-digit',day:'2-digit'},'Europe/London');
const clock=fmt({hour:'2-digit',minute:'2-digit',hourCycle:'h23'},'Europe/London');
const dateLabel=fmt({weekday:'long',day:'numeric',month:'long'});
const weekday=fmt({weekday:'short'});
const dateAt=date=>new Date(date+'T12:00Z');
const label=date=>dateLabel.format(dateAt(date));
const ukDate=t=>ymd.format(t).split('/').reverse().join('-');
const add=(d,n)=>new Date(+dateAt(d)+n*86400000).toISOString().slice(0,10);
const today=ukDate(Date.now()),first=add(today,1),lastStart=add(today,25);
let start=first,selected=first,dates=new Map(),saved=new Map(),busy=false,connected=false;
let batch=[],action='',unconfirmed=false;
const dirty=new Map(),seen=new Set();
const fields=['question','answer','variants','hint','hintTime','release','close','suspense'];
const morning={release:'07:00',hintTime:'08:30',close:'10:00'};
const empty=()=>({question:'',answer:'',variants:'',hint:'',...morning,suspense:true});
const fromEntry=e=>({question:e.question,difficulty:e.difficulty,answer:e.answer,variants:e.variants.join('\n'),hint:e.hints[0]??'',
 hintTime:e.hintTimes[0]??morning.hintTime,release:e.release,close:e.close,suspense:e.suspense});
const value=date=>dirty.get(date)??saved.get(date);
const locked=date=>dates.get(date)?.locked===true;
const lines=v=>v.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
const clean=v=>v.normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase();
const questionKey=q=>clean(q).replace(/[^\p{L}\p{N}]/gu,'');
function duplicate(date,e){
 const key=questionKey(e.question);
 if(key)for(const other of new Set([...saved.keys(),...dirty.keys()])){
  if(other!==date&&questionKey(value(other).question)===key)return 'This question is also on '+label(other)+'. Choose another question.';
 }
 return '';
}
function instant(date,value){
 if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(value))return NaN;
 const t=Date.parse(date+'T'+value+':00Z');
 const matches=[t,t-3600000].filter(x=>ukDate(x)===date&&clock.format(x)===value);
 return matches.length===1?matches[0]:NaN;
}
function timingIssue(date,e){
 const times=[e.release,...(e.hint.trim()?[e.hintTime]:[]),e.close].map(t=>instant(date,t));
 if(!times.every(Number.isFinite))return 'Choose valid UK times. Avoid missing or repeated hours when the clocks change.';
 if(times.some((t,i)=>i>0&&t<=times[i-1]))return 'The hint must follow the question and the reveal must come last.';
 if(e.release<morning.release||e.close>morning.close)return 'Choose times between 07:00 and 10:00 UK for Morning Glory.';
 return '';
}
function issue(date,e){
 if(locked(date))return 'This date is locked.';
 if(!e.question.trim()||!e.answer.trim())return 'Add a question and an answer.';
 const repeated=duplicate(date,e);if(repeated)return repeated;
 const variants=lines(e.variants);
 if(variants.length>20||[e.answer,...variants].some(a=>a.length>256||!clean(a)||clean(a).length>256||clean(a).startsWith('/')))return 'Check your answers. Use up to 20 alternatives, each 256 characters or fewer, without a leading slash.';
 const problem=timingIssue(date,e);if(problem)return problem;
 if(date<=ukDate(Date.now()))return 'Pick a future day.';
 return '';
}
function week(from=start){return Array.from({length:7},(_,i)=>add(from,i));}
function firstWeek(){
 // Prefer the first complete free week, but keep an earlier existing draft in view.
 for(let d=first;d<=lastStart;d=add(d,1)){
  if(saved.has(d)||week(d).every(day=>!locked(day)))return d;
 }
 return week(lastStart).some(d=>!locked(d))?lastStart:first;
}
const blanks=()=>week().filter(d=>!dates.has(d)&&!dirty.has(d));
function renderDays(){
 const days=week(),changed=days.filter(d=>dirty.has(d));
 const ready=changed.filter(d=>!issue(d,dirty.get(d)));
 const locks=days.filter(locked).length,pending=days.filter(d=>!locked(d)&&value(d)).length;
 $('progress').textContent=days.filter(d=>saved.has(d)).length+' saved drafts · '+locks+' locked';
 $('count').textContent=changed.length?ready.length+' of '+changed.length+' changes ready':'No unsaved changes';
 const blocked=!connected||busy||unconfirmed;
 $('review').disabled=blocked||!changed.length;
 $('reviewSchedule').disabled=blocked||!pending;
 $('reviewSchedule').textContent='Review schedule'+(pending?' ('+pending+')':'')+' →';
 $('generate').disabled=blocked||!blanks().length;
 $('replace').disabled=blocked||locked(selected);
 $('replace').textContent=value(selected)?'Replace this question':'Suggest a question';
 $('days').replaceChildren(...days.map(d=>{
  const tab=el('button',''),edit=dirty.get(d);
  const status=locked(d)?'Locked':edit?(issue(d,edit)?'Edit':'Ready'):saved.has(d)?'Saved':'Empty';
  tab.append(el('span',weekday.format(dateAt(d))),el('b',Number(d.slice(-2))),el('small',status));
  tab.setAttribute('aria-pressed',String(d===selected));
  tab.setAttribute('aria-label',label(d)+', '+status);
  tab.classList.toggle('changed',!!edit);tab.onclick=()=>select(d);return tab;
 }));
}
function preview(){
 const e=value(selected)??empty(),old=dates.get(selected),readOnly=locked(selected);
 $('previewTitle').textContent=readOnly?'Saved times (UK)':'Group preview';
 $('message').hidden=readOnly;
 $('postTime').textContent=readOnly?'':e.release;
 $('preview').textContent=readOnly?'':e.question.trim()||'Your question will appear here.';
 const timeline=$('timeline');timeline.replaceChildren();
 const events=readOnly?[[clock.format(old.releaseAt),'Question'],[clock.format(old.closeAt),'Reveal']]:
  [[e.hintTime,e.hint.trim()],['First',e.suspense?'One anonymous correct guess notice':''],[e.close,'Answer and number of correct players']];
 for(const [time,text] of events){
  if(!text)continue;
  const row=el('div','');row.append(el('time',time),el('span',text));timeline.append(row);
 }
 const warning=duplicate(selected,e);
 $('duplicate').hidden=!warning;$('duplicate').textContent=warning;
 const timing=readOnly?'':timingIssue(selected,e);
 $('timingIssue').hidden=!timing;$('timingIssue').textContent=timing;
 const status=readOnly?'Locked':dirty.has(selected)?'Editing':old?'Saved':'New';
 $('state').textContent=status+(e.difficulty?' · '+e.difficulty:'');
 renderDays();
}
function select(date){
 selected=date;
 const old=dates.get(date),readOnly=locked(date);
 $('day').textContent=label(date);
 $('previous').hidden=!old;
 $('previous').textContent=!old?'':readOnly?'This date is read-only. Saved times don’t confirm delivery.':
  'Saved draft. You can edit it or include it in the schedule review.';
 $('editor').disabled=$('editor').hidden=$('clear').hidden=$('replace').hidden=readOnly;
 $('clear').disabled=!dirty.has(date);
 const e=value(date)??empty();
 for(const key of fields)$(key)[key==='suspense'?'checked':'value']=e[key];
 $('extras').open=!!(e.variants||e.hint);
 $('next').disabled=selected===week()[6];
 preview();
}
function state(message){$('status').textContent=message;}
function report(error){
 return error.message==='signin'?'Sign in through Admin Hub, then check your login again.':
 error.message==='denied'?'Only the Pineapple owner can open this calendar. Check your account in Admin Hub.':
 error.message==='duplicate'?'A question has been used before. Choose another question before continuing.':
 error.message==='empty'?'There aren’t enough new questions at this difficulty. Try Mixed or enter a question.':
 error.message==='invalid'?'Check the dates, times and question details before trying again.':
 error.message==='conflict'?'Check for a repeated question, a changed draft or a clash with another game. Check the latest dates in another tab.':
 'Could not confirm the calendar request. Check saved dates before retrying.';
}
function pending(b){
 busy=b;$('planner').inert=b;$('connect').disabled=b;
 $('planner').setAttribute('aria-busy',String(b));
}
let libraryChecked=false;
async function openLibraryQuestion(){
 if(libraryChecked||!globalThis.location?.search)return;
 const id=new URLSearchParams(location.search).get('question');
 if(id===null)return;
 libraryChecked=true;
 const unavailable='This library question is unavailable or already booked. Your planner is unchanged.';
 if(!id||id.length>100){state(unavailable);return;}
 // Find an empty date across the whole planning window, including gaps
 // before the first clear week. Never replace a draft, booking or local edit.
 let date=first;
 while(date<=add(lastStart,6)&&(dates.has(date)||value(date)))date=add(date,1);
 if(date>add(lastStart,6)){state('No empty mornings in the next 31 days. All saved dates are unchanged.');return;}
 try{
  const bank=await calendarRequest({op:'questions',request:{action:'list'}});
  if(!connected)return;
  const card=bank?.ok===true&&Array.isArray(bank.rows)?bank.rows.find(r=>r.id===id):null;
  if(!card||card.stage!=='approved'||card.usage!=='unused'||dates.has(date)||value(date)||
    typeof card.question!=='string'||!card.question.trim()||card.question.length>1000||
    !['easy','medium','hard'].includes(card.difficulty)||typeof card.hint!=='string'||card.hint.length>1000||
    typeof card.answer!=='string'||/[\r\n]/.test(card.answer+card.hint)||!Array.isArray(card.variants)||
    card.variants.some(v=>typeof v!=='string'||/[\r\n]/.test(v))){state(unavailable);return;}
  const draft={...empty(),question:card.question,answer:card.answer,hint:card.hint,
   difficulty:card.difficulty,variants:card.variants.join('\n')};
  if(issue(date,draft)){state(unavailable);return;}
  if(!week().includes(date)){start=date<lastStart?date:lastStart;$('first').value=start;}
  dirty.set(date,draft);seen.add(card.question);selected=date;
  state('Library question added to '+label(date)+' for review. It is unsaved and nothing has been scheduled.');
 }catch(error){
  if(!connected)return;
  if(['denied','signin'].includes(error.message))throw error;
  state('Couldn’t load the library question. Your planner is unchanged.');
 }
}
async function connect(){
 if(busy)return;
 if(dirty.size){state('Save or clear your changes before refreshing dates.');return;}
 pending(true);
 try{
  const r=await calendarRequest({op:'dates'});
  if(r?.ok!==true||!Array.isArray(r.dates))throw Error();
  const existing=new Map(r.dates.map(d=>[d.date,d]));
  const result=await calendarRequest({op:'drafts'});
  if(result?.ok!==true||!Array.isArray(result.entries))throw Error();
  const drafts=new Map();
  for(const e of result.entries){
   const old=existing.get(e.date);
   if(!old||old.locked!==false||old.revision!==e.revision||drafts.has(e.date))throw Error('conflict');
   // The editor represents one hint and one variant per line. Never truncate an older draft.
   if(e.hints.length>1||e.hintTimes.length!==e.hints.length||e.variants.some(v=>/[\r\n]/.test(v))||
      [e.answer,...e.hints].some(v=>/[\r\n]/.test(v)))continue;
   drafts.set(e.date,fromEntry(e));
  }
  for(const row of existing.values())if(!drafts.has(row.date))row.locked=true;
  dates=existing;saved=drafts;unconfirmed=false;
  if(!connected){start=selected=firstWeek();$('first').value=start;}
  connected=true;$('approved').disabled=false;
  $('identity').textContent='Owner signed in';$('connect').textContent='Refresh dates';
  $('gate').hidden=true;$('planner').hidden=false;state('');
  await openLibraryQuestion();
 }catch(e){scrub();state(report(e));}
 finally{pending(false);if(connected)select(selected);}
}
$('connect').onclick=connect;
$('first').min=first;$('first').max=lastStart;$('first').value=first;
$('first').onchange=()=>{
 if(!$('first').checkValidity()||dirty.size||busy){$('first').value=start;state(dirty.size?'Save or clear your changes before switching weeks.':'Pick a week within the next 31 days.');return;}
 state('');start=$('first').value;select(start);
};
for(const key of fields)$(key).oninput=()=>{
 if(!connected||busy||locked(selected))return;
 const data=Object.fromEntries(fields.map(k=>[k,$(k)[k==='suspense'?'checked':'value']]));
 if(data.question===value(selected)?.question)data.difficulty=value(selected).difficulty;
 dirty.set(selected,data);$('clear').disabled=false;state('');preview();
};
$('clear').onclick=()=>{if(!dirty.has(selected)||confirm('Discard unsaved changes for this day? Any saved draft will stay in place.')){dirty.delete(selected);select(selected);state('');}};
$('next').onclick=()=>{select(add(selected,1));if(!$('editor').disabled)$('question').focus();};

async function generate(single){
 if(!connected||busy||unconfirmed)return;
 const targets=single?[selected]:blanks();
 if(!targets.length||targets.some(locked))return;
 if(single&&value(selected)&&!confirm('Replace the question, answer, alternatives and hint for '+label(selected)+'? Your question and reveal times stay the same. Any saved draft stays in place until you save or schedule.'))return;
 const difficulty=$('difficulty').value;
 const exclude=[...new Set([...seen,...Array.from(saved.values(),e=>e.question),...Array.from(dirty.values(),e=>e.question.trim())].filter(Boolean))].slice(-150);
 pending(true);state('Finding questions…');
 try{
  const r=await calendarRequest({op:'generate',difficulty,dates:targets,exclude});
  if(!connected)return;
  if(r?.ok!==true||!Array.isArray(r.suggestions)||r.suggestions.length!==targets.length)throw Error();
  const suggestions=new Map(),keys=new Set(exclude.map(questionKey));
  for(const item of r.suggestions){
   const {date,question,answer,hint,variants,difficulty:level}=item;
   if(!targets.includes(date)||suggestions.has(date)||!['easy','medium','hard'].includes(level)||
     (difficulty!=='mixed'&&level!==difficulty)||![question,answer].every(v=>typeof v==='string'&&v.trim())||typeof hint!=='string'||hint.length>1000||
     !Array.isArray(variants)||variants.some(v=>typeof v!=='string'||/[\r\n]/.test(v))||
     /[\r\n]/.test(answer+hint)||keys.has(questionKey(question)))throw Error();
   keys.add(questionKey(question));
   const previous=value(date)??empty();
   const data={...previous,question,answer,hint,variants:variants.join('\n'),difficulty:level};
   // A new hint may need to fit a shorter custom morning. Keep existing scheduled hint times.
   if(!previous.hint.trim()&&!(data.release<data.hintTime&&data.hintTime<data.close)){
    const startAt=instant(date,data.release),endAt=instant(date,data.close);
    const halfMinutes=Math.floor((endAt-startAt)/120000);
    if(halfMinutes>=1)data.hintTime=clock.format(startAt+halfMinutes*60000);
   }
   suggestions.set(date,data);
  }
  for(const [date,data] of suggestions){dirty.set(date,data);seen.add(data.question);}
  state(targets.length+(targets.length===1?' suggestion ready.':' suggestions ready.')+' Review and edit before saving or scheduling.');
  selected=targets[0];
 }catch(e){
  state(['signin','denied','duplicate','empty','invalid','conflict'].includes(e.message)?report(e):'Couldn’t load new questions. Your edits are unchanged.');
 }finally{pending(false);if(connected)select(selected);}
}
$('generate').onclick=()=>generate(false);
$('replace').onclick=()=>generate(true);

function review(op){
 if(!connected||busy||unconfirmed)return;
 const schedule=op==='approve';
 const entries=[];
 $('summary').replaceChildren();
 const days=week().filter(d=>!locked(d)&&(schedule?value(d):dirty.has(d)));
 // Direct the owner to their edit first if it duplicates a saved question.
 for(const date of [...days].sort((a,b)=>Number(dirty.has(b))-Number(dirty.has(a)))){
  const problem=issue(date,value(date));
  if(problem){select(date);state(label(date)+' — '+problem);$('status').scrollIntoView({block:'nearest'});return;}
 }
 for(const date of days){
  const e=value(date);
  const {release,close,suspense}=e,hasHint=!!e.hint.trim();
  const entry={date,revision:(dates.get(date)?.revision??0)+1,release,close,suspense,
   question:e.question.trim(),answer:e.answer.trim(),variants:lines(e.variants),
   hints:hasHint?[e.hint.trim()]:[],hintTimes:hasHint?[e.hintTime]:[],approved:true};
  entries.push(entry);
  const item=el('article','');
  item.append(el('strong',label(date)+(e.difficulty?' · '+e.difficulty:'')+(saved.has(date)?dirty.has(date)?' · Edited draft':' · Saved draft':'')),
   el('p',release+' · '+entry.question));
  if(hasHint)item.append(el('p',e.hintTime+' · Hint · '+e.hint.trim()));
  item.append(el('p',close+' · Reveal · '+entry.answer));
  if(entry.variants.length)item.append(el('p','Also accept · '+entry.variants.join(' / ')));
  item.append(el('p','Anonymous notice '+(suspense?'on':'off')));
  $('summary').append(item);
 }
 if(!entries.length)return;
 batch=entries;action=op;
 const count=batch.length+(batch.length===1?' teaser':' teasers');
 $('reviewTitle').textContent=schedule?'Schedule '+count+'?':'Review your drafts';
 $('reviewText').textContent=schedule?'The bot will post these questions, hints and reveals in Pineapple Games Test at the UK times shown. These dates will be locked.':
  'Check the answers and UK times. Saving replaces any drafts shown here and schedules nothing.';
 $('approvalText').textContent=schedule?'I approve these dates, answers and times for Pineapple Games Test.':'I’ve checked the answers and timings.';
 $('save').textContent=schedule?'Schedule in Games Test':'Save drafts';
 $('approved').checked=false;$('save').disabled=true;$('notice').textContent='';
 $('confirm').showModal();$('confirm').scrollTop=0;
}
$('review').onclick=()=>review('saveDraft');
$('reviewSchedule').onclick=()=>review('approve');
$('approved').onchange=()=>{$('save').disabled=busy||unconfirmed||!$('approved').checked;};
$('back').onclick=()=>$('confirm').close();
$('confirm').oncancel=e=>{if(busy)e.preventDefault();};
$('confirm').onclose=()=>{$('summary').replaceChildren();batch=[];action='';};
function confirmed(row,e,enabled){
 return row?.date===e.date&&row.revision===e.revision&&row.enabled===enabled&&
  Number.isSafeInteger(row.releaseAt)&&Number.isSafeInteger(row.closeAt)&&
  ukDate(row.releaseAt)===e.date&&ukDate(row.closeAt)===e.date&&
  clock.format(row.releaseAt)===e.release&&clock.format(row.closeAt)===e.close;
}
$('save').onclick=async()=>{
 if(!connected||!batch.length||!$('approved').checked||busy||unconfirmed||!$('confirm').open)return;
 const schedule=action==='approve';
 pending(true);$('back').disabled=$('approved').disabled=$('save').disabled=true;
 $('notice').textContent=schedule?'Scheduling…':'Saving…';
 try{
  const r=await calendarRequest({op:action,entries:batch});
  if(!connected)return;
  if(r?.ok!==true||!Array.isArray(r.schedule)||r.schedule.length!==batch.length||
   !batch.every((e,i)=>confirmed(r.schedule[i],e,schedule)))throw Error();
  for(const [i,d] of r.schedule.entries()){
   dates.set(d.date,{...d,locked:schedule});
   if(schedule)saved.delete(d.date);
   else saved.set(d.date,{...fromEntry(batch[i]),difficulty:value(d.date).difficulty});
   dirty.delete(d.date);
  }
  state(schedule?batch.length+(batch.length===1?' teaser':' teasers')+' scheduled in Pineapple Games Test.':
   batch.length+(batch.length===1?' draft':' drafts')+' saved in Pineapple Games Test. Scheduled games are unchanged.');
  $('confirm').close();$('status').scrollIntoView({block:'nearest'});
 }catch(e){
  if(!['signin','denied','conflict','duplicate','empty','invalid'].includes(e.message)){
   unconfirmed=true;
   state('Couldn’t confirm the calendar update. Reopen the planner in another tab to check saved dates before trying again.');
   $('notice').textContent=$('status').textContent;
  }else $('notice').textContent=report(e);
 }finally{
  pending(false);$('approved').disabled=unconfirmed;$('back').disabled=false;$('approved').checked=false;
  if(connected)select(selected);
 }
};
window.addEventListener('beforeunload',e=>{if(dirty.size){e.preventDefault();e.returnValue=true;}});
function scrub(){
 dirty.clear();saved.clear();dates.clear();seen.clear();batch=[];action='';$('summary').replaceChildren();
 $('planner').hidden=true;connected=false;
 for(const id of fields)if(id!=='suspense')$(id).value='';
 $('preview').textContent='';$('timeline').replaceChildren();$('gate').hidden=false;$('identity').textContent='Owner access';$('connect').textContent='Check login';
 if($('confirm').open)$('confirm').close();
}
window.addEventListener('pagehide',scrub);
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
window.addEventListener('storage',e=>{if((e.key===null||e.key==='pineapple.community.auth.v1')&&!e.newValue){scrub();location.reload();}});
connect();
