// Original bot project only. An operator can seal a single test or up to seven
// dates. No arbitrary round, destination or message text comes from HTTP.
import {prepareTrialWeek} from './calendar-trial-week.mjs';
import {deriveDailyRelayProofs,createDailyQueueLiveAdapter} from './daily-queue-live-adapter.mjs';
import {verifyTrialRelayProof} from './private-teaser-trial-proof.mjs';
import {createCalendarWakeCoordinator} from './calendar-wake-coordinator.mjs';
import {createTrialTransport} from './calendar-trial-transport.mjs';
const relay='https://iiykbpyfgqnzuhapvubp.supabase.co/functions/v1/pineapple-daily-queue-relay-test';
const denied=()=>new Response(null,{status:404});
const reply=(value,status=200)=>Response.json(value,{status,headers:{'cache-control':'no-store'}});
export function createCalendarTrialClock(options={}){
 const {conf,now=Date.now}=options;
 if(conf?.week===undefined)return dailyClock(options);
 const calendar=prepareTrialWeek(conf.week);
 const {week,...settings}=conf;
 return async req=>{
  const day=calendar.next(now());
  if(!day)return denied();
  return dailyClock({...options,conf:{...settings,...day}},calendar)(req);
 };
}
function dailyClock({conf,projectUrl,token,api,fetcher=fetch,telegramFetch=fetch,now=Date.now,openingPhoto},calendar){
 if(projectUrl!=='https://gbmsovbnvokdqxvihyek.supabase.co'||conf?.environment!=='isolated-test'||
  typeof conf.enabled!=='boolean'||conf.scope?.testChatId!==-1003721235759||conf.scope?.topicId!==806||
  !/^daily-\d{4}-\d{2}-\d{2}$/.test(conf.scope.roundId)||!Number.isSafeInteger(conf.releaseAt)||
  !Number.isSafeInteger(conf.closeAt)||!Number.isSafeInteger(conf.until)||conf.releaseAt>=conf.closeAt||
  conf.until<=conf.closeAt||conf.until-conf.closeAt>3600000||conf.until-conf.releaseAt>86400000||
  (api!==undefined&&typeof api!=='function')||typeof telegramFetch!=='function'||typeof now!=='function'||typeof fetcher!=='function')throw Error('Isolated clock configuration required');
 const config=Object.freeze({...conf,scope:Object.freeze({...conf.scope}),excludedChatIds:Object.freeze([...conf.excludedChatIds])});
 return async req=>{
  if(config.enabled!==true||now()>=config.until||req.method!=='POST'||
    !await verifyTrialRelayProof(req.headers.get('x-pine-daily-operator-proof'),config.operatorDigest))return denied();
  // Request-local summary only. Never retry a missing receipt from here.
  let transport;
  const summary=()=>transport?{transport:transport.diagnostic()}:{};
  try{
   if((await req.clone().text()).trim()!=='{}')return reply({ok:false},400);
   const {worker}=await deriveDailyRelayProofs(token,config.nonce);
   if(!api)transport=createTrialTransport({token,releaseAt:config.releaseAt,closeAt:config.closeAt,until:config.until,fetcher:telegramFetch,now,openingPhoto});
   const client=await createDailyQueueLiveAdapter({...config,projectUrl,token,api:api??transport.api,now,fetcher});
   const remote=async(op,params={})=>{
    if(now()>=config.until)throw Error('Expired');
    const headers={'Content-Type':'application/json','x-pine-daily-relay-proof':worker};
    if(op!=='tickDue')headers['x-calendar-clock']='v1';
    const response=await fetcher(relay,{method:'POST',headers,body:JSON.stringify({op,params}),redirect:'error',signal:AbortSignal.timeout(6500)});
    if(!response.ok)throw Error('Relay unavailable');
    const r=await response.json();if(r.ok!==true)throw Error('Rejected');
    return r.value;
   };
   const timer={read:()=>remote('read'),replace:(version,next)=>remote('replace',{version,next})};
   const saved=await timer.read();
   if(!calendar&&now()<config.releaseAt)return reply({ready:saved.status==='idle'&&(await remote('tickDue'))===false});
   if(saved.dueAt===null||saved.dueAt>now())return reply({ok:saved.status!=='review',status:saved.status,...summary()});
   const runner={async wake(){
    for(let i=0;i<4;i++){
     const due=await remote('nextWake');
     if(due===null)return {status:'idle'};
     if(calendar){
      if(!calendar.acceptsWake(due))return {status:'review'};
      // The next morning's key may be discovered during tonight's reveal.
      // Only its time can be used until a fresh invocation selects that day.
      if(due.dueAt>now())return {status:'waiting',dueAt:due.dueAt};
      if(now()<config.releaseAt)return {status:'review'};
     }
     if(!Number.isSafeInteger(due.dueAt)||Object.keys(config.scope).some(k=>due[k]!==config.scope[k]))return {status:'review'};
     if(due.dueAt>now())return {status:'waiting',dueAt:due.dueAt};
     const response=await client.run(req.clone());
     if(!response.ok)return {status:'review'};
     const {tick,delivery}=await response.json();
     if(delivery==='held'||delivery==='uncertain')return {status:'review'};
     if(tick==='idle'&&delivery==='idle')break;
    }
    return {status:'retry',dueAt:now()+15000};
   }};
   const coordinator=createCalendarWakeCoordinator({environment:'isolated-test',enabled:true,until:calendar?.until??config.until,runner,timer,now});
   const result=await coordinator.wake(saved.version);
   return reply({ok:!['review','unavailable'].includes(result.status),status:result.status,...summary()});
  }catch{return reply({ok:false,...summary()},503);}
 };
}
