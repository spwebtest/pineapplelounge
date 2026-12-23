import {sundayRequest} from './bot-calendar-session.js?v=sunday2';

const $ = id => document.getElementById(id);
const areaInfo = {
  themes: ['Photo themes', 'daily-theme-picker.html?plan=week'],
  teasers: ['Morning Glory', 'bot-teaser-week.html'],
  games: ['Games', 'bot-game-week.html']
};
const areas = Object.keys(areaInfo);
const gameStartMin='10:05',gameStartMax='23:25';
const validGameTime=time=>typeof time==='string'&&/^\d{2}:[0-5]\d$/.test(time)&&time>=gameStartMin&&time<=gameStartMax;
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
const today = () => ukDate.format(Date.now()).split('/').reverse().join('-');
const midday = date => new Date(date+'T12:00:00Z');
const add = (date,n) => new Date(+midday(date)+n*86400000).toISOString().slice(0,10);
const fmt = options => new Intl.DateTimeFormat('en-GB',{timeZone:'UTC',...options});
const dayLabel = fmt({weekday:'long',day:'numeric',month:'long'});
const shortDay = fmt({weekday:'short',day:'numeric',month:'short'});
const weekLabel = fmt({day:'numeric',month:'short',year:'numeric'});
function weeks(){
  const now=today(), monday=add(now,7-((midday(now).getUTCDay()+6)%7));
  const result=[0,7,14,21].map(n=>add(monday,n)).filter(s=>s<=add(now,25));
  if(add(monday,-1)>now)result.push(add(monday,-7));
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
let plan=null, busy=false, epoch=0;
const slotKey = ({date,area}) => date+'-'+area;
function valid(result,week){
  if(result?.ok!==true||result.week!==week||!result.modes||
     !validGameTime(result.gameTime)||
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
  clearDialog();
  $('desk').hidden=true;
  for(const id of ['week','calendar','areas','counts'])$(id).replaceChildren();
  $('gate').hidden=false;
  $('refresh').textContent='Check login';
  pending(false);
  report(message,'error');
}
function verifyWrite(data,request){
  if(request.op==='mode'&&data.modes[request.area]!==request.mode)throw Error('conflict');
  if(request.op==='gameTime'&&data.gameTime!==request.time)throw Error('conflict');
  if(request.op==='approve'&&!request.selected.every(x=>data.items.some(y=>
    slotKey(y)===slotKey(x)&&y.status==='scheduled')))throw Error('partial');
}
async function load(request,message='',focusKey=''){
  if(busy)return;
  const session=epoch;
  if(!weeks().includes(request.week)){
    lock('The UK date has changed. Refresh to see the next week.');
    return;
  }
  const write=request.op!=='view';
  pending(true);
  report(write?'Updating the plan…':'Checking the schedule…');
  try{
    const result=await sundayRequest(request);
    if(session!==epoch)return;
    if(!valid(result,request.week))throw Error('unavailable');
    verifyWrite(result,request);
    plan=result;
    if(request.op==='prepare'){
      const count=plan.items.filter(x=>x.area===request.area&&x.status==='draft').length;
      message=count?areaInfo[request.area][0]+' · '+count+(count===1?' draft':' drafts')+' to review.':'No new suggestions. Check availability in the planner.';
    }
    render(focusKey);
    report(message);
  }catch(e){
    if(session!==epoch)return;
    const error=Object.hasOwn(problems,e?.message)?e.message:'unavailable';
    if(error==='denied'||error==='signin')return lock(problems[error]);
    if(!write)return lock('Couldn’t load this week. Check your connection and try again.');
    // A write may have committed on one or both calendars. Never retry blindly.
    report(problems[error]+' Refreshing…','error');
    try{
      const fresh=await sundayRequest({op:'view',week:request.week});
      if(session!==epoch)return;
      if(!valid(fresh,request.week))throw Error();
      plan=fresh;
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
function changeGameTime(){
  const previous=plan.gameTime,input=el('input'),help=el('p',null,'hint');
  input.type='time';
  input.id='gameTime';
  input.min=gameStartMin;
  input.max=gameStartMax;
  input.required=true;
  input.value=previous;
  help.id='timeHelp';
  help.setAttribute('role','status');
  input.setAttribute('aria-describedby',help.id);
  const canSave=()=>validGameTime(input.value)&&input.value!==previous;
  dialog('Fixed game start',
    'Changing this time updates all pending Sunday game drafts and future suggestions. It also sets the default for new 30-minute games in the weekly planner. Booked games keep their times.',
    'Save start time',()=>{
      if(!canSave())return;
      return [{op:'gameTime',week:plan.week,area:'games',time:input.value,previous},
        'Game start saved for '+input.value+' UK. Booked games are unchanged.'];
    });
  const label=el('label','Start time (UK)');
  label.append(input);
  $('content').append(label,help);
  input.oninput=()=>{
    const valid=validGameTime(input.value);
    input.setAttribute('aria-invalid',String(!valid));
    help.dataset.invalid=String(!valid);
    help.textContent=valid?'Choose a time from '+gameStartMin+' to '+gameStartMax+' UK. The default is 20:30.':
      'Enter a valid start time between '+gameStartMin+' and '+gameStartMax+' UK.';
    $('confirm').disabled=!canSave();
  };
  input.oninput();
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
    const edit=button('Fixed start · '+plan.gameTime+' UK · Edit',changeGameTime,'secondary timing');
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
  if(x.status==='draft'&&plan.modes[x.area]==='auto'){
    more.append(el('p','Sunday suggestions can be scheduled automatically. Skip to leave this slot out.','hint'));
  }
  const actions=el('div',null,'actions');
  if(['empty','draft'].includes(x.status)){
    actions.append(button(x.status==='draft'?'Replace':'Suggest',()=>adjust(x,'swap')),
      button('Skip',()=>adjust(x,'skip')));
  }else if(x.status==='skipped')actions.append(button('Restore',()=>adjust(x,'restore')));
  if(actions.childElementCount)more.append(actions);
  more.append(planner(x.area));
  wrap.append(summary,more);
  return wrap;
}
function drafts(){return plan.items.filter(x=>x.status==='draft'&&x.date>today());}
function render(focusKey){
  const {items,week}=plan;
  const now=today();
  items.sort((a,b)=>a.date.localeCompare(b.date)||areas.indexOf(a.area)-areas.indexOf(b.area));
  $('week').replaceChildren(...weeks().map(w=>new Option((w<=now?'Rest of this week · ':'')+weekLabel.format(midday(w)),w)));
  $('week').value=week;
  $('range').textContent=weekLabel.formatRange(midday(week<=now?add(now,1):week),midday(add(week,6)));
  $('areas').replaceChildren(...areas.map(areaCard));
  $('counts').replaceChildren();
  const count=drafts().length;
  for(const [key,label] of Object.entries({draft:'to approve',scheduled:'scheduled',empty:'empty',blocked:'to check',skipped:'skipped'})){
    const n=items.filter(x=>x.date>now&&x.status===key).length;
    if(!n&&['blocked','skipped'].includes(key))continue;
    const summary=el('span',null,key==='blocked'?'issue':'');
    summary.append(el('b',n),' '+label);
    $('counts').append(summary);
  }
  for(const id of ['review','reviewEnd']){
    $(id).disabled=!count;
    $(id).textContent=count?'Approve all ('+count+')':'No drafts to approve';
  }
  $('calendar').replaceChildren();
  for(let i=0;i<7;i++){
    const date=add(week,i);
    if(date<=now)continue;
    const day=el('section',null,'day'),slots=el('div',null,'slots');
    day.append(el('h3',dayLabel.format(midday(date))),slots);
    for(const item of items.filter(x=>x.date===date)){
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
  if(!plan||!drafts().length||busy)return;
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
$('cancel').onclick=clearDialog;
$('dialog').oncancel=e=>{e.preventDefault();clearDialog();};
window.addEventListener('pagehide',()=>lock(''));
window.addEventListener('pageshow',event=>{if(event.persisted)view(weeks()[0]);});
window.addEventListener('storage',event=>{
  if(event.key===null||event.key==='pineapple.community.auth.v1')lock('Your session changed. Check your login again.');
});
view(weeks()[0]);
