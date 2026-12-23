/* Draft planning only: no live switches, destination IDs, credentials, or delivery. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.PineBotPostingPlan=api})(typeof globalThis==='object'?globalThis:this,function(){
'use strict';
const workflows=Object.freeze([
 {id:'themes',title:'Daily Photo Themes',frequency:'daily',day:1,time:'07:00',destination:'Photo Themes · Test',state:'Existing tool',url:'daily-theme-picker.html?plan=week',description:'Open Daily Theme Hub to choose dates, review artwork and set weekday rules.'},
 {id:'teaser',title:'Morning Glory',frequency:'daily',day:1,time:'07:00',reveal:'10:00',destination:'Pineapple Games · Test',state:'Owner approval',url:null,description:'Plan between 07:00 and 10:00 UK. Open Morning Glory to schedule questions and add an optional hint, set to 08:30 by default.'},
 {id:'clubs',title:'Club Event Updates',frequency:'weekly',day:1,time:'09:00',destination:'Club topics · Test',state:'Existing tool',url:'community-planning.html?view=clubs&packs=1',description:'Review month-ahead packs and delivery history.'},
 {id:'attendance',title:'Who’s Going?',frequency:'weekly',day:1,time:'09:00',destination:'Attendance topics · Test',state:'Existing tool',url:'attendance-weekly-test.html',description:'Prepare attendance polls and review posting history.'},
 {id:'game-polls',title:'Game Polls & Quizzes',frequency:'manual',day:1,time:'19:00',destination:'Pineapple Games · Test',state:'Existing tool',url:'telegram-poll-builder.html',description:'Use existing scheduling and cancellation controls.'},
 {id:'games',title:'Pineapple Games',frequency:'manual',day:1,time:'19:00',destination:'Pineapple Games · Test',state:'In development',url:'wheres-scotty-hot-cold.html',description:'Open the existing manual Hot or Cold game. Telegram games are in development.'}
].map(Object.freeze));
const UK='Europe/London',fmt=new Intl.DateTimeFormat('en-GB',{timeZone:UK,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const hhmm=v=>typeof v==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v);
function parts(t){const p=Object.fromEntries(fmt.formatToParts(t).map(x=>[x.type,x.value]));return {date:p.year+'-'+p.month+'-'+p.day,time:p.hour+':'+p.minute};}
function makeDefault(){return {version:1,paused:false,rows:Object.fromEntries(workflows.map(w=>[w.id,{enabled:false,frequency:w.frequency,day:w.day,time:w.time,...(w.reveal?{reveal:w.reveal}:{})}]))};}
function validate(value){
 if(!value||value.version!==1||typeof value.paused!=='boolean'||!value.rows||Object.keys(value.rows).length!==workflows.length)return null;
 const result={version:1,paused:value.paused,rows:{}};
 for(const w of workflows){
  const v=value.rows[w.id];if(!v||typeof v.enabled!=='boolean'||!['daily','weekly','manual'].includes(v.frequency)||!Number.isInteger(v.day)||v.day<0||v.day>6||!hhmm(v.time))return null;
  const allowed=['enabled','frequency','day','time',...(w.id==='teaser'?['reveal']:[])];if(Object.keys(v).some(k=>!allowed.includes(k)))return null;
  if(w.id==='teaser'&&(!hhmm(v.reveal)||v.time<w.time||v.reveal>w.reveal||v.reveal<=v.time))return null;
  result.rows[w.id]={enabled:v.enabled,frequency:v.frequency,day:v.day,time:v.time,...(w.id==='teaser'?{reveal:v.reveal}:{})};
 }
 return result;
}
function load(raw){
 try{
  const plan=JSON.parse(raw),row=plan?.rows?.teaser;
  // Older device drafts allowed any ordered pair, including a 20:00 reveal.
  // Keep each time that still fits, and leave other draft choices in place.
  if(hhmm(row?.time)&&hhmm(row.reveal)&&row.time<row.reveal){
   const w=workflows.find(w=>w.id==='teaser');
   if(row.time<w.time||row.time>=w.reveal)row.time=w.time;
   if(row.reveal<=w.time||row.reveal>w.reveal)row.reveal=w.reveal;
  }
  return validate(plan)??makeDefault();
 }catch{return makeDefault()}
}
function nextRun(plan,id,now){
 const v=validate(plan);if(!v||!Number.isSafeInteger(now)||!Object.hasOwn(v.rows,id))throw Error('Invalid draft plan');
 const row=v.rows[id];if(v.paused||!row.enabled||row.frequency==='manual')return null;
 const day=parts(now).date;
 // Modern Europe/London UTC/GMT or UTC+1. Skip ambiguous/nonexistent local times.
 for(let i=0;i<15;i++){
  const d=new Date(Date.parse(day+'T00:00:00Z')+i*86400000),date=d.toISOString().slice(0,10);
  if(row.frequency==='weekly'&&d.getUTCDay()!==row.day)continue;
  const base=Date.parse(date+'T'+row.time+':00Z');const matches=[base,base-3600000].filter(t=>{const p=parts(t);return p.date===date&&p.time===row.time});
  if(matches.length===1&&matches[0]>now)return matches[0];
 }
 return null;
}
return Object.freeze({workflows,makeDefault,validate,load,nextRun});
});
