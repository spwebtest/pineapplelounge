import {lockGames} from '../../bot-lock-in-games.mjs';
import {createHostAuthorizer} from './host-authorizer.mjs';
const origins=new Set(['https://thepineapplelounge.co.uk','https://www.thepineapplelounge.co.uk']);
const issuer='https://gbmsovbnvokdqxvihyek.supabase.co';
const bankGames=new Set(['lock-in-movie','lock-in-song','lock-in-scotty','lock-in-celebrity','lock-in-mystery-monday']);
const weekGames=['lock-in-mystery-monday','lock-in-song','lock-in-scotty','lock-in-celebrity','lock-in-movie','showdown','box'];
const tones=new Set(['classic','friendly','cheeky']);
const hostActions=new Set(['pause','resume','advance','stop','cancel']);
const hostPhases=new Set(['draft','starting','open','closed','revealed','held','paused','stopped','cancelled']);
const banterStages=new Set(['opening','halfway','last','locked','passed','finalPass','reveal','winner','joint','none','missed','showdown']);
const counter=n=>Number.isSafeInteger(n)&&n>=0;
const revisionNumber=n=>counter(n)&&n<2147483647;
const object=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const cardId=id=>typeof id==='string'&&/^[a-z][a-z0-9-]{1,39}$/.test(id);
const levels=new Set(['easy','medium','hard','expert','nightmare','random']);
function preferences(p){
 if(!p||Object.keys(p).sort().join(',')!=='byGame,difficulty,indirect,revision'||
    !Number.isInteger(p.revision)||p.revision<0||p.revision>=2147483647||
    !levels.has(p.difficulty)||typeof p.indirect!=='boolean'||
    !p.byGame||typeof p.byGame!=='object'||Array.isArray(p.byGame)||
    Object.entries(p.byGame).some(([game,level])=>!bankGames.has(game)||!levels.has(level)))throw Error();
 return p;
}
const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const clean=(v,max)=>{
 if(typeof v!=='string'||v.includes('\0'))throw Error();
 const text=v.normalize('NFKC').trim().replace(/\s+/gu,' ');
 if(!text||text.length>max)throw Error();
 return text;
};
const validTicket=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
function bankRef({id,game}){
 if(!cardId(id)||!bankGames.has(game))throw Error();
 return {id,game};
}
function manualRound(b){
 const {id,game}=bankRef(b);
 if(!levels.has(b.difficulty)||b.difficulty==='random'||!Array.isArray(b.clues)||b.clues.length!==6)throw Error();
 const clues=Array.from(b.clues,c=>clean(c,300)),answer=clean(b.answer,120);
 if(new Set(clues.map(c=>c.toLowerCase())).size!==6||answer.startsWith('/'))throw Error();
 return {id,game,difficulty:b.difficulty,clues,answer};
}
function instant(date,time){
 if(typeof date!=='string'||typeof time!=='string'||!/^\d{4}-\d\d-\d\d$/.test(date)||!/^\d\d:\d\d$/.test(time))throw Error();
 const utc=Date.parse(date+'T'+time+':00Z');
 const times=[utc,utc-3600000].filter(t=>{
  const d=Object.fromEntries(fmt.formatToParts(t).map(x=>[x.type,x.value]));
  return d.year+'-'+d.month+'-'+d.day===date&&d.hour+':'+d.minute===time;
 });
 if(times.length!==1)throw Error();
 return times[0];
}
function weekIds(ids){
 if(!Array.isArray(ids)||ids.length<1||ids.length>7||new Set(ids).size!==ids.length||!Array.from(ids).every(cardId))throw Error();
 return ids;
}
// A full-day round always runs from 08:00 to 20:00 London time, even on
// a clock-change Sunday. The change has already happened by the first clue.
const allDay=(minutes,time)=>minutes===120&&time==='08:00';
// Compare the local calendar dates independently of the UTC offset. The
// London start instant for each day is resolved separately across clock changes.
function weekApproval({tone,days},now){
 if(!tones.has(tone)||!Number.isSafeInteger(now)||!Array.isArray(days)||days.length<1||days.length>7)throw Error();
 weekIds(days.map(day=>day.id));
 let monday,previous=-1;
 const slots=days.map(day=>{
  if(Object.keys(day).sort().join(',')!=='clues,date,game,id,minutes,time')throw Error();
  const {id,game,date,time,minutes}=day;
  const opensAt=instant(date,time);
  const localDay=Date.parse(date+'T00:00:00Z');
  const index=(new Date(localDay).getUTCDay()+6)%7;
  const start=localDay-index*86400000;
  if(monday===undefined)monday=start;
  if(start!==monday||index<=previous||game!==weekGames[index]||
    opensAt<now+120000||opensAt>now+90*86400000||
    (game==='showdown'?minutes!==1:minutes!==5&&!allDay(minutes,time))||
    !Array.isArray(day.clues)||day.clues.length!==(index<5?6:0))throw Error();
  previous=index;
  const clues=Array.from(day.clues,c=>clean(c,300));
  if(new Set(clues.map(c=>c.toLowerCase())).size!==clues.length)throw Error();
  return {id,game,opensAt,minutes,clues};
 });
 return {op:'approveWeek',tone,days:slots};
}
// Return only aggregate activity and the actions authorised for that round.
// Private clues, answers, player identities and receipts never enter this view.
function dashboard({rounds}){
 if(!Array.isArray(rounds))throw Error();
 return rounds.map(({roundId,game,kind,tone,phase,opensAt,closesAt,minutes,published,players,locks,correct,passes,nextAt,version,actions})=>{
  const readOnly=kind==='teaser'||kind==='hot';
  if(typeof roundId!=='string'||!/^[a-zA-Z0-9_-]{1,64}$/.test(roundId)||
    typeof game!=='string'||(readOnly?game!==kind:!['lock','box','showdown'].includes(kind)||!Object.hasOwn(lockGames,game))||
    !tones.has(tone)||!hostPhases.has(phase)||![opensAt,closesAt,minutes,published,players,locks,correct,passes,version].every(counter)||
    closesAt<=opensAt||(nextAt!==null&&!counter(nextAt))||!Array.isArray(actions)||
    actions.some(action=>!hostActions.has(action))||(readOnly&&actions.length))throw Error();
  return {roundId,game,kind,tone,phase,opensAt,closesAt,minutes,published,players,locks,correct,passes,nextAt,version,actions};
 });
}
// Overrides are plain one-line text. Omit a stage to restore its built-in lines.
function banter({revision,lines}){
 if(!revisionNumber(revision)||!object(lines))throw Error();
 const overrides={};
 for(const [tone,stages] of Object.entries(lines)){
  if(!['friendly','cheeky'].includes(tone)||!object(stages))throw Error();
  overrides[tone]={};
  for(const [stage,values] of Object.entries(stages)){
   if(!banterStages.has(stage)||!Array.isArray(values)||values.length<1||values.length>5)throw Error();
   const text=Array.from(values,v=>{
    if(typeof v!=='string'||/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/u.test(v))throw Error();
    const line=v.trim();
    if(!line||Array.from(line).length>100)throw Error();
    return line;
   });
   if(new Set(text).size!==text.length)throw Error();
   overrides[tone][stage]=text;
  }
 }
 return {revision,lines:overrides};
}
function roundList(rows){
 return rows.map(({game,roundId,opensAt,closesAt,minutes,phase,published,kind,tone,control})=>{
  const round={game,roundId,opensAt,closesAt,minutes,phase,published};
  if(phase==='held'&&(control==='paused'||control==='stopped'))round.control=control;
  if(tones.has(tone)){
   round.tone=tone;
   if(['lock','showdown','box'].includes(kind))round.kind=kind;
  }
  return round;
 });
}
function overview(rows){
 const items=rows.items.map(({id,game,answer,used})=>{
  if(!cardId(id)||!weekGames.includes(game)||typeof answer!=='string'||typeof used!=='boolean')throw Error();
  return {id,game,answer,used};
 });
 const blocked=rows.blocked.map(({opensAt,until})=>{
  if(!Number.isSafeInteger(opensAt)||!Number.isSafeInteger(until)||opensAt>=until)throw Error();
  return {opensAt,until};
 });
 return {preferences:preferences(rows.preferences),items,rounds:roundList(rows.rounds),blocked};
}
function weekCards(rows,ids){
 if(!Array.isArray(rows)||rows.length!==ids.length)throw Error();
 const valid=(xs,n)=>Array.isArray(xs)&&xs.length===n&&xs.every(x=>typeof x==='string'&&x.trim());
 return rows.map(({id,game,answer,aliases,indirect,direct,clues,options},i)=>{
  if(id!==ids[i]||!weekGames.includes(game)||typeof answer!=='string'||!answer.trim()||
   !Array.isArray(aliases)||aliases.length>12||!valid(aliases,aliases.length))throw Error();
  if(bankGames.has(game)){
   if(!valid(indirect,10)||!valid(direct,6))throw Error();
   return {id,game,answer,aliases,indirect,direct};
  }
  if(!valid(clues,game==='box'?6:0)||!valid(options,game==='showdown'?2:0))throw Error();
  return {id,game,answer,aliases,clues,options};
 });
}
export function parseLockRequest(b,now){
 const keys=Object.keys(b).sort().join(',');
 if(keys==='op'&&(b.op==='dashboard'||b.op==='banter'))return {op:b.op};
 if(keys==='lines,op,revision'&&b.op==='saveBanter')return {op:b.op,...banter(b)};
 if(keys==='action,op,published,roundId,version'&&b.op==='control'&&hostActions.has(b.action)&&
    typeof b.roundId==='string'&&b.roundId.startsWith('lock-')&&validTicket(b.roundId.slice(5))&&
    counter(b.published)&&b.published<=6&&revisionNumber(b.version))return b;
 if(keys==='op'&&b.op==='list')return {op:'list'};
 if(keys==='op'&&b.op==='bank')return {op:'bank'};
 if(keys==='op'&&b.op==='week')return {op:'week'};
 if(keys==='ids,op'&&b.op==='weekCards')return {op:'weekCards',ids:weekIds(b.ids)};
 if(keys==='days,op,tone'&&b.op==='approveWeek')return weekApproval(b,now);
 if(keys==='answer,clues,difficulty,game,id,op'&&b.op==='manualPrepare')return {op:b.op,...manualRound(b)};
 if(keys==='op,ticket'&&b.op==='manualTake'&&validTicket(b.ticket))return {op:b.op,ticket:b.ticket};
 if(keys==='game,id,op'&&b.op==='manualPlayed')return {op:b.op,...bankRef(b)};
 if(keys==='id,op'&&b.op==='pick'&&cardId(b.id))return {op:'pick',id:b.id};
 if(keys==='op,preferences'&&b.op==='preferences')return {op:'preferences',preferences:preferences(b.preferences)};
 if(keys==='op,roundId'&&b.op==='cancel'&&typeof b.roundId==='string'&&/^lock-[\da-f-]{36}$/.test(b.roundId))return b;
 const member=b.game==='lock-in-mystery-member';
 const fields=member?'aliases,answer,clues,consent,date,game,minutes,op,time':'aliases,answer,clues,date,game,minutes,op,time';
 const hasTone=Object.hasOwn(b,'tone');
 if(b.op!=='schedule'||keys!==fields+(hasTone?',tone':'')||(hasTone&&!tones.has(b.tone))||
    typeof b.game!=='string'||!Object.hasOwn(lockGames,b.game)||(member&&b.consent!==true)||
    (![1,2,5,10,15,30,60].includes(b.minutes)&&!allDay(b.minutes,b.time))||!Array.isArray(b.clues)||b.clues.length!==6||
    !Array.isArray(b.aliases)||b.aliases.length>12)throw Error();
 const opensAt=instant(b.date,b.time);
 if(opensAt<now+120000||opensAt>now+90*86400000)throw Error();
 const clues=b.clues.map(c=>clean(c,300));
 if(new Set(clues.map(c=>c.toLowerCase())).size!==6)throw Error();
 const schedule={op:b.op,game:b.game,opensAt,minutes:b.minutes,clues,answer:clean(b.answer,120),aliases:b.aliases.map(s=>clean(s,120))};
 if(hasTone)schedule.tone=b.tone;
 return schedule;
}
export function createLockOwner({ownerId,publishableKey,execute,fetchImpl,now=Date.now}){
 if(!/^[a-f0-9-]{36}$/.test(ownerId)||typeof execute!=='function')throw Error('Missing owner');
 const auth=createHostAuthorizer({authOrigin:issuer,publishableKey,fetchImpl,lookupGrant:async id=>id===ownerId?{role:'owner',enabled:true}:null});
 return async req=>{
  const origin=req.headers.get('origin');
  const headers={'Cache-Control':'no-store',Vary:'Origin'};
  const reply=(status,data={ok:false})=>Response.json(data,{status,headers});
  if(!origins.has(origin))return reply(403);
  Object.assign(headers,{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'});
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(req.method!=='POST')return reply(405);
  const token=req.headers.get('authorization');
  if(!token)return reply(401);
  if(!(await auth(token,'schedule-lock-in-test','pineapple-games-test-806')).allowed)return reply(403);
  let payload;
  try{
   // A complete two-voice library can contain 12,000 four-byte characters.
   const bytes=Number(req.headers.get('content-length'));
   if(!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')??'')||bytes>65536)throw Error();
   const raw=await req.text();if(raw.length>65536)throw Error();
   const input=JSON.parse(raw);
   if(input.op!=='saveBanter'&&(bytes>24576||raw.length>24576))throw Error();
   payload=parseLockRequest(input,now());
  }catch{return reply(400);}
  try{
   const rows=await execute(payload);
   if(payload.op==='dashboard'||payload.op==='control')return reply(200,{ok:true,rounds:dashboard(rows)});
   if(payload.op==='banter'||payload.op==='saveBanter')return reply(200,{ok:true,...banter(rows)});
   if(payload.op==='week'||payload.op==='approveWeek'){
    const data=overview(rows);
    if(payload.op==='week'&&rows.customLines!=null){
     const {lines}=banter({revision:0,lines:rows.customLines});
     if(Object.values(lines).some(stages=>Object.keys(stages).length))data.customLines=lines;
    }
    return reply(200,{ok:true,...data});
   }
   if(payload.op==='weekCards')return reply(200,{ok:true,cards:weekCards(rows,payload.ids)});
   if(payload.op==='manualPrepare')return validTicket(rows)?reply(200,{ok:true,ticket:rows}):reply(400);
   if(payload.op==='manualTake')return rows?reply(200,{ok:true,round:manualRound(rows)}):reply(400);
   if(payload.op==='manualPlayed')return rows===true?reply(200,{ok:true,used:true}):reply(400);
   if(payload.op==='bank'){
    const items=rows.items.map(({id,game,answer,used})=>({id,game,answer,used}));
    return reply(200,{ok:true,preferences:preferences(rows.preferences),items});
   }
   if(payload.op==='preferences')return reply(200,{ok:true,preferences:preferences(rows)});
   if(payload.op==='pick'){
    if(!rows||rows.id!==payload.id||!bankGames.has(rows.game))return reply(400);
    const {id,game,answer,aliases,indirect,direct}=rows;
    return reply(200,{ok:true,card:{id,game,answer,aliases,indirect,direct}});
   }
   return reply(200,{ok:true,rounds:roundList(rows)});
  }catch(e){return reply(e?.code==='23P01'?409:e?.code==='22023'?400:503);}
 };
}
