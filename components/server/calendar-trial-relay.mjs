// Private test project. A signed-in host cannot call this relay with a browser
// session. The original project's separately authenticated clock owns the timer.
import {createDailyQueueRelay} from './daily-queue-relay.mjs';
import {prepareTrialWeek} from './calendar-trial-week.mjs';
import {createStagingDailyQueuePostgres} from './staging-daily-queue-postgres.mjs';
import {createStagingCalendarTimer} from './staging-calendar-timer.mjs';
import {createStagingCalendarDiscovery} from './staging-calendar-discovery.mjs';
import {verifyTrialRelayProof} from './private-teaser-trial-proof.mjs';
const denied=()=>new Response(null,{status:404});
export function createCalendarTrialRelay(options={}){
 const {conf,now=Date.now}=options;
 if(conf?.week===undefined)return dailyRelay(options);
 const calendar=prepareTrialWeek(conf.week);
 const {week,...settings}=conf;
 return async req=>{
  const day=calendar.next(now());
  if(!day||day.until-now()>8*86400000)return denied();
  if(req.headers.get('x-calendar-clock')!=='v1'&&now()<day.releaseAt)return denied();
  return dailyRelay({...options,conf:{...settings,...day}},calendar)(req);
 };
}
function dailyRelay({conf,db,projectUrl,now=Date.now},calendar){
 if(projectUrl!=='https://iiykbpyfgqnzuhapvubp.supabase.co'||conf?.scope?.testChatId!==-1003721235759||
  conf.scope.topicId!==806||!/^daily-\d{4}-\d{2}-\d{2}$/.test(conf.scope.roundId)||
  !Number.isSafeInteger(conf.until)||(!calendar&&conf.until-now()>86400000))throw Error('Invalid isolated relay');
 const scope=Object.freeze({...conf.scope}),{enabled,until,workerDigest}=conf;
 const relay=createDailyQueueRelay({...conf,scope,now,connect:async key=>createStagingDailyQueuePostgres({...db,scope:key})});
 return async req=>{
  if(enabled!==true||now()>=until||req.method!=='POST')return denied();
  if(req.headers.get('x-calendar-clock')!=='v1')return relay(req);
  if(!await verifyTrialRelayProof(req.headers.get('x-pine-daily-relay-proof'),workerDigest))return denied();
  let conn;
  try{
   const raw=await req.text();if(raw.length>1024||now()>=until)return denied();
   const body=JSON.parse(raw);
   if(Object.keys(body).sort().join(',')!=='op,params')return denied();
   const {op,params}=body;
   if(!params||Array.isArray(params)||typeof params!=='object'||Object.keys(params).sort().join(',')!==(op==='replace'?'next,version':''))return denied();
   let value;
   if(op==='nextWake'){
    conn=createStagingCalendarDiscovery(db);
    value=await conn.nextWake();
    if(value!==null&&(calendar?!calendar.acceptsWake(value):Object.keys(scope).some(k=>value[k]!==scope[k])))return denied();
   }else{
    conn=createStagingCalendarTimer(db);
    if(op==='read')value=await conn.read();
    else if(op==='replace')value=await conn.replace(params.version,params.next);
    else return denied();
   }
   return Response.json({ok:true,value},{headers:{'Cache-Control':'no-store'}});
  }catch{return new Response(null,{status:503});}finally{try{await conn?.close();}catch{}}
 };
}
