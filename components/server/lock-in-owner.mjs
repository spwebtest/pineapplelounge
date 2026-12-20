import {lockGames} from '../../bot-lock-in-games.mjs';
import {createHostAuthorizer} from './host-authorizer.mjs';
const origins=new Set(['https://thepineapplelounge.co.uk','https://www.thepineapplelounge.co.uk']);
const issuer='https://gbmsovbnvokdqxvihyek.supabase.co';
const bankGames=new Set(['lock-in-movie','lock-in-song','lock-in-scotty','lock-in-celebrity','lock-in-mystery-monday']);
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
 if(typeof id!=='string'||!/^[a-z][a-z0-9-]{1,39}$/.test(id)||!bankGames.has(game))throw Error();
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
export function parseLockRequest(b,now){
 const keys=Object.keys(b).sort().join(',');
 if(keys==='op'&&b.op==='list')return {op:'list'};
 if(keys==='op'&&b.op==='bank')return {op:'bank'};
 if(keys==='answer,clues,difficulty,game,id,op'&&b.op==='manualPrepare')return {op:b.op,...manualRound(b)};
 if(keys==='op,ticket'&&b.op==='manualTake'&&validTicket(b.ticket))return {op:b.op,ticket:b.ticket};
 if(keys==='game,id,op'&&b.op==='manualPlayed')return {op:b.op,...bankRef(b)};
 if(keys==='id,op'&&b.op==='pick'&&typeof b.id==='string'&&/^[a-z][a-z0-9-]{1,39}$/.test(b.id))return {op:'pick',id:b.id};
 if(keys==='op,preferences'&&b.op==='preferences')return {op:'preferences',preferences:preferences(b.preferences)};
 if(keys==='op,roundId'&&b.op==='cancel'&&typeof b.roundId==='string'&&/^lock-[\da-f-]{36}$/.test(b.roundId))return b;
 const member=b.game==='lock-in-mystery-member';
 if(b.op!=='schedule'||keys!==(member?'aliases,answer,clues,consent,date,game,minutes,op,time':'aliases,answer,clues,date,game,minutes,op,time')||
    typeof b.game!=='string'||!Object.hasOwn(lockGames,b.game)||(member&&b.consent!==true)||
    ![1,2,5,10,15,30,60].includes(b.minutes)||!Array.isArray(b.clues)||b.clues.length!==6||
    !Array.isArray(b.aliases)||b.aliases.length>12)throw Error();
 const opensAt=instant(b.date,b.time);
 if(opensAt<now+120000||opensAt>now+90*86400000)throw Error();
 const clues=b.clues.map(c=>clean(c,300));
 if(new Set(clues.map(c=>c.toLowerCase())).size!==6)throw Error();
 return {op:b.op,game:b.game,opensAt,minutes:b.minutes,clues,answer:clean(b.answer,120),aliases:b.aliases.map(s=>clean(s,120))};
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
   if(!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')??'')||Number(req.headers.get('content-length'))>24576)throw Error();
   const raw=await req.text();if(raw.length>24576)throw Error();
   payload=parseLockRequest(JSON.parse(raw),now());
  }catch{return reply(400);}
  try{
   const rows=await execute(payload);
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
   const rounds=rows.map(({game,roundId,opensAt,closesAt,minutes,phase,published})=>({game,roundId,opensAt,closesAt,minutes,phase,published}));
   return reply(200,{ok:true,rounds});
  }catch(e){return reply(e?.code==='23P01'?409:e?.code==='22023'?400:503);}
 };
}
