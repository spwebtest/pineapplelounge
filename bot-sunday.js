import {sundayRequest} from './bot-calendar-session.js?v=sunday-attendance-1';

const $ = id => document.getElementById(id);
const areaInfo = {
  themes: ['Photo themes', 'daily-theme-picker.html?plan=week'],
  teasers: ['Morning Glory', 'bot-teaser-week.html'],
  games: ['Games', 'bot-game-week.html']
};
const areas = Object.keys(areaInfo);
const gameStartMin='12:00',gameStartMax='23:25';
const validGameTime=(time,min=gameStartMin)=>typeof time==='string'&&/^\d{2}:[0-5]\d$/.test(time)&&time>=min&&time<=gameStartMax;
const promoLabels={pending:'Announcement due at 10:00 UK',sent:'Announcement sent',held:'Announcement on hold',sending:'Sending announcement',updating:'Updating announcement',missed:'Announcement missed'};
const modes = {manual:'Manual', review:'Generate and approve', auto:'Fully automatic'};
const meaning = {
  manual:'You choose what to plan. Sunday Review leaves gaps empty unless you fill them yourself.',
  review:'Every Sunday at 06:00, the bot drafts suggestions for the following week. You decide what to approve.',
  auto:'Every Sunday at 06:00, the bot fills gaps and schedules eligible suggestions in the test group without asking again. This includes suggestions you swap here.'
};
const labels = {scheduled:'Scheduled',draft:'Draft',empty:'Empty',skipped:'Skipped',blocked:'Check'};
const problems = {
  denied:'Only the Pineapple owner can use Sunday Review.',
  signin:'Sign in again through Admin Hub, then check your login.',
  conflict:'This week changed or a time is already taken. Check the latest plan before trying again.',
  empty:'There’s no suitable alternative for this slot. Try the individual planner.',
  partial:'Some changes may have been saved. Check each day before approving anything else.',
  invalid:'Check the week and your selection, then try again.',
  unavailable:'Couldn’t confirm the update. Check the latest plan before trying again.'
};
const ukDate = new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',day:'2-digit',month:'2-digit',year:'numeric'});
const ukTime = new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const ukDay = stamp => ukDate.format(stamp).split('/').reverse().join('-');
const today = () => ukDay(Date.now());
function hasTimeToEdit(date,time){
  // Game starts have minute precision. Both the old and new starts must be
  // strictly more than five minutes away, even on a phone in another zone.
  const cutoff=Date.now()+5*60000;
  return date+'T'+time>ukDay(cutoff)+'T'+ukTime.format(cutoff);
}
const midday = date => new Date(date+'T12:00:00Z');
const add = (date,n) => new Date(+midday(date)+n*86400000).toISOString().slice(0,10);
const fmt = options => new Intl.DateTimeFormat('en-GB',{timeZone:'UTC',...options});
const dayLabel = fmt({weekday:'long',day:'numeric',month:'long'});
const shortDay = fmt({weekday:'short',day:'numeric',month:'short'});
const weekLabel = fmt({day:'numeric',month:'short',year:'numeric'});
function weeks(){
  const now=today(), monday=add(now,7-((midday(now).getUTCDay()+6)%7));
  const result=[0,7,14,21].map(n=>add(monday,n)).filter(s=>s<=add(now,25));
  // A Sunday booking can still be changed on the day.
  result.push(add(monday,-7));
  return result;
}
function el(tag,text,cls){
  const n=document.createElement(tag);
  if(text!=null)n.textContent=text;
  if(cls)n.className=cls;
  return n;
}
function button(label,action,cls='secondary'){
  const b=el('button',label,cls);
  b.type='button';
  b.onclick=action;
  return b;
}
function planner(area){
  const a=el('a','Open planner ↗');
  a.href=areaInfo[area][1];
  a.setAttribute('aria-label','Open '+areaInfo[area][0]+' planner');
  return a;
}
let plan=null, planDay='', busy=false, epoch=0;
const slotKey = ({date,area}) => date+'-'+area;
function valid(result,week){
  if(result?.ok!==true||result.week!==week||!result.modes||
     !validGameTime(result.gameTime,'10:05')||
     !areas.every(a=>Object.hasOwn(modes,result.modes[a]))||
     !Array.isArray(result.items)||result.items.length!==21)return false;
  const expected=new Set(areas.flatMap(area=>Array.from({length:7},(_,i)=>add(week,i)+'-'+area)));
  return result.items.every(x=>x&&expected.delete(slotKey(x))&&Object.hasOwn(labels,x.status)&&
    typeof x.revision==='string'&&['title','detail','time'].every(k=>x[k]==null||typeof x[k]==='string')&&
    (x.status!=='draft'||x.title?.trim()));
}
function report(message,type='ok'){
  $('status').textContent=message;
  $('status').dataset.type=type;
}
function pending(flag){
  busy=flag;
  $('desk').inert=flag;
  $('desk').setAttribute('aria-busy',String(flag));
  $('refresh').disabled=flag;
}
function clearDialog(){
  $('dialog').close();
  $('content').replaceChildren();
  $('confirm').onclick=null;
  $('agree').onchange=null;
  $('agree').checked=false;
  $('consent').hidden=true;
  for(const id of ['agreement','intro','dialogTitle'])$(id).textContent='';
}
function lock(message){
  ++epoch;
  plan=null;
  planDay='';
  clearDialog();
  $('desk').hidden=true;
  for(const id of ['week','calendar','areas','counts','attendanceSummary','attendanceDates'])$(id).replaceChildren();
  $('attendanceLink').removeAttribute('href');
  $('gate').hidden=false;
  $('refresh').textContent='Check login';
  pending(false);
  report(message,'error');
}
function verifyWrite(data,request){
  if(request.op==='mode'&&data.modes[request.area]!==request.mode)throw Error('conflict');
  if(request.op==='gameTime'&&data.gameTime!==request.time)throw Error('conflict');
  if(request.op==='dayTime'){
    const item=data.items.find(x=>x.area==='games'&&x.date===request.date);
    const custom=request.time!=='default';
    if(!item||item.customTime!==custom||item.time!==(custom?request.time:data.gameTime))throw Error('conflict');
  }
  if(request.op==='approve'&&!request.selected.every(x=>data.items.some(y=>
    slotKey(y)===slotKey(x)&&y.status==='scheduled')))throw Error('partial');
}
function refreshExpired(message){
  const choices=weeks();
  clearDialog();
  return load({op:'view',week:choices.includes(plan?.week)?plan.week:choices[0]},message);
}
const newDayMessage='The UK date has changed. Check the refreshed plan before making changes.';
const cutoffMessage='The game is too close to its start time to edit. Check the refreshed plan.';
async function load(request,message='',focusKey=''){
  if(busy)return;
  const session=epoch, requestDay=today();
  const write=request.op!=='view';
  if((write&&planDay!==requestDay)||!weeks().includes(request.week))return refreshExpired(newDayMessage);
  pending(true);
  report(write?'Updating the plan…':'Checking the schedule…');
  try{
    const result=await sundayRequest(request,{includeAttendance:true});
    if(session!==epoch)return;
    if(!valid(result,request.week))throw Error('unavailable');
    verifyWrite(result,request);
    plan=result;
    planDay=requestDay;
    if(request.op==='prepare'){
      const count=plan.items.filter(x=>x.area===request.area&&x.status==='draft').length;
      message=count?areaInfo[request.area][0]+' · '+count+(count===1?' draft':' drafts')+' to review.':'No new suggestions. Check availability in the planner.';
    }
    render(focusKey);
    report(message);
    if(!write&&message)$('status').scrollIntoView({block:'nearest'});
  }catch(e){
    if(session!==epoch)return;
    const error=Object.hasOwn(problems,e?.message)?e.message:'unavailable';
    if(error==='denied'||error==='signin')return lock(problems[error]);
    if(!write)return lock('Couldn’t load this week. Check your connection and try again.');
    // A write may have committed on one or both calendars. Never retry blindly.
    report(problems[error]+' Refreshing…','error');
    try{
      const fresh=await sundayRequest({op:'view',week:request.week},{includeAttendance:true});
      if(session!==epoch)return;
      if(!valid(fresh,request.week))throw Error();
      plan=fresh;
      planDay=requestDay;
      render(focusKey);
      report(problems[error]+' The latest plan is shown.','error');
      $('status').scrollIntoView({block:'nearest'});
    }catch{
      if(session===epoch)lock(problems[error]+' Reload before trying again.');
    }
  }finally{
    if(session===epoch){
      pending(false);
      if(focusKey)document.getElementById(focusKey)?.querySelector('summary')?.focus({preventScroll:true});
    }
  }
}
function view(week){return load({op:'view',week});}
function dialog(title,intro,submit,run){
  clearDialog();
  $('dialogTitle').textContent=title;
  $('intro').textContent=intro;
  $('confirm').textContent=submit;
  $('confirm').disabled=false;
  $('confirm').onclick=()=>{
    if(!plan||busy||!$('dialog').open||$('confirm').disabled)return;
    if(planDay!==today())return refreshExpired(newDayMessage);
    const send=run();
    if(!send)return;
    clearDialog();
    load(...send);
  };
}
function showDialog(){
  $('dialog').showModal();
  $('dialog').scrollTop=0;
}
function consent(text,update){
  $('consent').hidden=!text;
  $('agreement').textContent=text;
  $('agree').checked=false;
  $('agree').onchange=update;
  update();
}
function changeMode(area){
  const name=areaInfo[area][0],previous=plan.modes[area],select=el('select');
  select.id='mode';
  for(const [value,label] of Object.entries(modes))select.add(new Option(label,value));
  select.value=previous;
  dialog(name+' · Sunday settings',
    'This setting applies every week. Saving it leaves existing bookings and theme rules in place.',
    'Save mode',()=>[
      {op:'mode',area,week:plan.week,mode:select.value,previous},
      name+' · '+modes[select.value]+'. Changes take effect on the next Sunday run.'
    ]);
  const label=el('label','Mode'),help=el('p');
  label.append(select);
  $('content').append(label,help);
  if(area==='teasers')$('content').append(el('p','Drafts made in the Morning Glory planner still need your approval.','hint'));
  $('content').append(el('p','After 06:00 on Sunday, use Fill gaps and Approve all to cover the week starting tomorrow.','hint'));
  select.onchange=()=>{
    help.textContent=meaning[select.value];
    consent(select.value==='auto'?'Allow automatic scheduling for '+name+' in the test group.':'',()=>{
      $('confirm').disabled=select.value===previous||(select.value==='auto'&&!$('agree').checked);
    });
  };
  select.onchange();
  showDialog();
}
function canRetime(x){
  return x.area==='games'&&x.canRetime===true&&['empty','draft','scheduled'].includes(x.status)&&
    (x.date>today()||(x.date===today()&&validGameTime(x.time)&&hasTimeToEdit(x.date,x.time)));
}
function changeGameTime(item){
  if(planDay!==today())return refreshExpired(newDayMessage);
  if(item&&!canRetime(item))return refreshExpired(cutoffMessage);
  const previous=item?.time||plan.gameTime,input=el('input'),help=el('p',null,'hint');
  const day=item?dayLabel.format(midday(item.date)):'';
  const reset=el('input');
  reset.type='checkbox';
  reset.autocomplete='off';
  input.type='time';
  input.id='gameTime';
  input.min=gameStartMin;
  input.max=gameStartMax;
  input.required=true;
  input.value=previous;
  help.id='timeHelp';
  help.setAttribute('role','status');
  input.setAttribute('aria-describedby',help.id);
  const chosenTime=()=>reset.checked?plan.gameTime:input.value;
  const validate=()=>{
    const time=chosenTime(),inRange=validGameTime(time);
    const valid=inRange&&(!item||hasTimeToEdit(item.date,time));
    input.setAttribute('aria-invalid',String(!valid));
    help.dataset.invalid=String(!valid);
    help.textContent=!inRange?'Enter a valid start time between '+gameStartMin+' and '+gameStartMax+' UK.':
      !valid?'Choose a start more than five minutes from now.':
      'Choose a time from '+gameStartMin+' to '+gameStartMax+' UK.';
    $('confirm').disabled=!valid||(reset.checked?item?.customTime!==true:time===previous);
    return !$('confirm').disabled;
  };
  dialog(item?'Game time · '+day:'Default game start',
    item?'Only this date changes. Other days and the weekly default keep their times.':
    'New suggestions and drafts using the default will start at this time. Individual times and booked games stay as they are.',
    'Save start time',()=>{
      if(item&&!canRetime(item)){
        refreshExpired(cutoffMessage);
        return;
      }
      if(!validate())return;
      if(item){
        const time=reset.checked?'default':input.value;
        return [{op:'dayTime',week:plan.week,...pick(item),time},
          day+' · Game time saved for '+(reset.checked?plan.gameTime:time)+' UK.',slotKey(item)];
      }
      return [{op:'gameTime',week:plan.week,area:'games',time:input.value,previous},
        'Game start saved for '+input.value+' UK. Booked games are unchanged.'];
    });
  const label=el('label','Start time (UK)');
  label.append(input);
  if(item?.promoStatus==='sent')$('content').append(el('p','Changing the time updates the original announcement.','hint'));
  $('content').append(label,help);
  if(item?.customTime&&validGameTime(plan.gameTime)){
    const useDefault=el('label',null,'check');
    useDefault.append(reset,el('span','Use the default start of '+plan.gameTime+' UK'));
    $('content').append(useDefault);
    reset.onchange=()=>{
      input.disabled=reset.checked;
      input.value=reset.checked?plan.gameTime:previous;
      input.oninput();
    };
  }
  input.oninput=validate;
  validate();
  showDialog();
}
function areaCard(area){
  const box=el('article',null,'family'),name=areaInfo[area][0];
  box.dataset.area=area;
  const title=el('h3'),mode=modes[plan.modes[area]];
  title.append(el('span',null,'marker'),name);
  const settings=button('',()=>changeMode(area),'secondary mode');
  settings.append(el('span',mode),el('span','⌄'));
  settings.setAttribute('aria-label',name+' mode · '+mode);
  const fill=button('Fill gaps',()=>load({op:'prepare',week:plan.week,area}),'secondary fill');
  fill.setAttribute('aria-label','Fill gaps for '+name);
  fill.disabled=!plan.items.some(x=>x.area===area&&x.status==='empty'&&x.date>today());
  box.append(title,planner(area),settings,fill);
  if(area==='themes')box.append(el('p','Check weekday rules and theme rotations in the planner.','hint timing'));
  if(area==='teasers')box.append(el('p','07:00–10:00 UK · The optional hint goes out at 08:30 by default.','hint timing'));
  if(area==='games'){
    const edit=button('Default start · '+plan.gameTime+' UK · Edit',()=>changeGameTime(),'secondary timing');
    edit.setAttribute('aria-haspopup','dialog');
    box.append(edit);
  }
  return box;
}
function pick({area,date,revision}){return {area,date,revision};}
function adjust(x,op){
  const name=areaInfo[x.area][0],key=slotKey(x),date=shortDay.format(midday(x.date));
  const request={op,week:plan.week,...pick(x)};
  if(op==='restore'||(op==='swap'&&x.status==='empty')){
    return load(request,op==='restore'?'Restored '+date+'.':'Suggestion ready for '+date+'.',key);
  }
  const replace=op==='swap';
  const text=replace?
    'A different suggestion will replace this draft.'+(x.area==='teasers'?' This will also replace the saved private teaser.':''):
    'Sunday Review will skip this slot for this week. It leaves any saved teaser in the separate planner and does not cancel scheduled posts.';
  dialog(name+' · '+date,text,replace?'Replace draft':'Skip this week',()=>[
    request,replace?'Replacement saved for '+date+'.':'Skipped '+date+'.',key
  ]);
  if(x.title)$('content').append(el('article',x.title));
  if(replace&&plan.modes[x.area]==='auto'){
    $('content').append(el('p','The replacement is eligible for automatic scheduling on Sunday.'));
  }
  showDialog();
}
function slot(x){
  const wrap=el('details',null,'slot'),name=areaInfo[x.area][0];
  wrap.id=slotKey(x);
  wrap.dataset.area=x.area;
  wrap.dataset.state=x.status;
  const summary=el('summary'),line=el('span',null,'topline');
  line.append(el('span',null,'marker'),name);
  if(x.time)line.append(el('time',x.time));
  line.append(el('span',labels[x.status],'pill'));
  const fallback={scheduled:'Already planned',empty:'Choose a suggestion',skipped:'Skipped this week',blocked:'Check in planner'};
  summary.append(line,el('span',x.title||fallback[x.status],'headline'));
  const more=el('div',null,'more');
  if(x.detail)more.append(el('p',x.detail));
  if(x.area==='games'&&Object.hasOwn(promoLabels,x.promoStatus))more.append(el('p',promoLabels[x.promoStatus],'hint'));
  if(x.status==='draft'&&plan.modes[x.area]==='auto'){
    more.append(el('p','Sunday suggestions can be scheduled automatically. Skip to leave this slot out.','hint'));
  }
  const actions=el('div',null,'actions');
  if(canRetime(x)){
    const edit=button('Change time',()=>changeGameTime(x));
    edit.setAttribute('aria-haspopup','dialog');
    actions.append(edit);
  }
  if(x.date>today()&&['empty','draft'].includes(x.status)){
    actions.append(button(x.status==='draft'?'Replace':'Suggest',()=>adjust(x,'swap')),
      button('Skip',()=>adjust(x,'skip')));
  }else if(x.date>today()&&x.status==='skipped')actions.append(button('Restore',()=>adjust(x,'restore')));
  if(actions.childElementCount)more.append(actions);
  more.append(planner(x.area));
  wrap.append(summary,more);
  return wrap;
}
function drafts(){return plan.items.filter(x=>x.status==='draft'&&x.date>today());}
// Attendance has its own per-poll review. Never mix it with Sunday approvals.
async function showAttendance(snapshot){
  const {week}=snapshot;
  const summary=$('attendanceSummary');
  $('attendanceDates').textContent=weekLabel.formatRange(midday(week),midday(add(week,6)));
  $('attendanceLink').href='attendance-weekly-test.html?week='+week;
  summary.dataset.warn='false';
  summary.textContent='Checking scheduled attendance polls…';
  const data=await snapshot.attendance;
  if(plan!==snapshot)return;
  if(!data){
    summary.dataset.warn='true';
    summary.textContent='Attendance status unavailable. Check Upcoming & recent batches before scheduling.';
    return;
  }
  const {active,batches,limited}=data;
  const totals={queued:0,sending:0,sent:0,uncertain:0,failed:0,held:0,cancelled:0};
  let next=Infinity;
  for(const {counts,due} of batches){
    for(const key of Object.keys(totals))totals[key]+=counts[key]||0;
    if(counts.queued)next=Math.min(next,due);
  }
  const lines=[];
  if(!active)lines.push('Attendance scheduling is paused.');
  if(batches.length){
    lines.push(Object.entries(totals).filter(([,n])=>n).map(([state,n])=>n+' '+state).join(' · '));
  }else if(!limited)lines.push('No scheduled batches for this week.');
  if(limited)lines.push('Only the latest 100 batches are shown. Check posting history before scheduling.');
  if(totals.queued){
    const when=shortDay.format(midday(ukDay(next)))+' at '+ukTime.format(next)+' UK';
    lines.push((active&&next>Date.now()?'Next poll due ':'Earliest queued time · ')+when);
  }
  if(totals.uncertain||totals.failed)lines.push('Check the test topic and posting history before any manual retry.');
  else if(totals.held)lines.push('Check the calendar and held polls before scheduling again.');
  summary.dataset.warn=String(Boolean(!active||limited||totals.uncertain||totals.failed||totals.held));
  summary.textContent=lines.join('\n');
}
function render(focusKey){
  const {items,week}=plan;
  showAttendance(plan);
  const now=today();
  items.sort((a,b)=>a.date.localeCompare(b.date)||areas.indexOf(a.area)-areas.indexOf(b.area));
  $('week').replaceChildren(...weeks().map(w=>new Option((w<=now?'Rest of this week · ':'')+weekLabel.format(midday(w)),w)));
  $('week').value=week;
  const includeToday=items.some(x=>x.date===now&&canRetime(x));
  const first=week<=now?(includeToday?now:add(now,1)):week;
  const last=add(week,6);
  $('range').textContent=first>last?'Rest of this week':weekLabel.formatRange(midday(first),midday(last));
  $('areas').replaceChildren(...areas.map(areaCard));
  $('counts').replaceChildren();
  const count=drafts().length;
  const visible=items.filter(x=>x.date>now||canRetime(x));
  for(const [key,label] of Object.entries({draft:'to approve',scheduled:'scheduled',empty:'empty',blocked:'to check',skipped:'skipped'})){
    const n=key==='draft'?count:visible.filter(x=>x.status===key).length;
    if(!n&&['blocked','skipped'].includes(key))continue;
    const summary=el('span',null,key==='blocked'?'issue':'');
    summary.append(el('b',n),' '+label);
    $('counts').append(summary);
  }
  for(const id of ['review','reviewEnd']){
    $(id).disabled=!count;
    $(id).textContent=count?'Review & approve ('+count+')':'No drafts to approve';
  }
  $('calendar').replaceChildren();
  if(first>last)$('calendar').append(el('p','No editable games left this week. Choose next week to plan ahead.'));
  for(let i=0;i<7;i++){
    const date=add(week,i);
    if(date<first)continue;
    const day=el('section',null,'day'),slots=el('div',null,'slots');
    day.append(el('h3',dayLabel.format(midday(date))),slots);
    for(const item of visible.filter(x=>x.date===date)){
      const row=slot(item);
      row.open=focusKey===row.id;
      slots.append(row);
    }
    $('calendar').append(day);
  }
  $('refresh').textContent='Refresh';
  $('gate').hidden=true;
  $('desk').hidden=false;
}
function review(){
  if(!plan||busy)return;
  if(planDay!==today())return refreshExpired(newDayMessage);
  if(!drafts().length)return;
  const checked=new Map();
  const selected=()=>[...checked].filter(([,box])=>box.checked).map(([item])=>pick(item));
  dialog('Review your week','Check the UK times, questions and answers. Untick anything you want to leave as a draft.',
    'Schedule',()=>{
      const chosen=selected();
      if(!chosen.length||!$('agree').checked)return;
      return [{op:'approve',week:plan.week,selected:chosen},
        chosen.length+(chosen.length===1?' item scheduled':' items scheduled')+' in the test group.'];
    });
  function update(){
    const n=selected().length;
    $('confirm').textContent='Schedule '+n+(n===1?' item':' items');
    $('confirm').disabled=!n||!$('agree').checked;
  }
  for(const x of drafts()){
    const item=el('article',null,'choice'),label=el('label',null,'check');
    const box=el('input'),body=el('span');
    box.type='checkbox';
    box.checked=true;
    box.onchange=()=>{$('agree').checked=false;update();};
    body.append(el('strong',shortDay.format(midday(x.date))+' · '+x.time+' · '+areaInfo[x.area][0]),x.title);
    label.append(box,body);
    item.append(label);
    if(x.detail)item.append(el('p',x.detail));
    $('content').append(item);
    checked.set(x,box);
  }
  if(drafts().some(x=>plan.modes[x.area]==='auto')){
    $('content').append(el('p','Unticked suggestions in Fully automatic mode may still run on Sunday. To prevent that, go back and skip those slots.'));
  }
  consent('I approve these selections for the Pineapple test group only.',update);
  showDialog();
}
$('week').onchange=()=>view($('week').value);
$('refresh').onclick=()=>view(weeks().includes(plan?.week)?plan.week:weeks()[0]);
$('review').onclick=$('reviewEnd').onclick=review;
// Keep the same review step in reach when the first button scrolls out of sight.
if('IntersectionObserver' in window){
  const footer=$('reviewEnd').closest('.end');
  new IntersectionObserver(([entry])=>{
    footer.classList.toggle('docked',!entry.isIntersecting&&entry.boundingClientRect.bottom<=0);
  }).observe($('review'));
}
$('cancel').onclick=clearDialog;
$('dialog').oncancel=e=>{e.preventDefault();clearDialog();};
window.addEventListener('pagehide',()=>lock(''));
window.addEventListener('pageshow',event=>{if(event.persisted)view(weeks()[0]);});
window.addEventListener('storage',event=>{
  if(event.key===null||event.key==='pineapple.community.auth.v1')lock('Your session changed. Check your login again.');
});
const requestedWeek=new URLSearchParams(location.search).get('week');
view(weeks().includes(requestedWeek)?requestedWeek:weeks()[0]);
