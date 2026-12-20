// Server only. Use the trusted save receipt and restricted discovery, never an
// inbound round ID. Caller owns stores and the external wake timer.
import {createDailyQueueWindow} from './daily-queue-window.mjs';
import {createPublicDailyTopicIntake} from './public-daily-topic-intake.mjs';
import {createPublicTeaserQueue} from './public-teaser-queue.mjs';
const testChatId=-1003721235759,topicId=806;
export function createStagingCalendarRunner({environment,enabled=false,schedule,discovery,
 excludedChatIds,allowedIds=[],allMembers=false,verifyMember,store,send,until,now=Date.now}={}){
 if(environment!=='isolated-test'||typeof enabled!=='boolean'||!Array.isArray(schedule)||!schedule.length||schedule.length>35||
 !Number.isSafeInteger(until)||typeof now!=='function'||typeof discovery?.current!=='function'||
 typeof discovery.nextWake!=='function'||typeof send!=='function'||typeof store?.accept!=='function'||
 typeof store.tickDue!=='function')throw Error('Invalid calendar runner');
 const active=()=>{const t=now();return enabled&&Number.isSafeInteger(t)&&t>=0&&t<until;};
 const rounds=new Map();
 for(const row of schedule){
  const {roundId,revision,releaseAt,closeAt}=row;
  if(row.enabled!==true||!/^daily-\d{4}-\d{2}-\d{2}$/.test(roundId)||rounds.has(roundId))throw Error('Expected unique enabled rounds');
  const teaser=createDailyQueueWindow({environment,active:true,roundId,revision,testChatId,topicId,releaseAt,closeAt});
  const intake=createPublicDailyTopicIntake({environment,enabled,teaser,excludedChatIds,allowedIds,allMembers,verifyMember,now,
   store:{accept:p=>active()&&teaser.acceptsAt(now())?store.accept(p):false}});
  const queue=createPublicTeaserQueue({environment,enabled,teaser,scope:teaser.scope,excludedChatIds,store,now,
   send:async(body,{canDispatch})=>{
    const guard=async()=>active()&&await canDispatch()===true&&active();
    if(!await guard())throw Error('Dispatch expired');
    return send(body,{canDispatch:guard});
   }});
  rounds.set(roundId,{revision,teaser,intake,queue});
 }
 function resolve(key){
  const r=rounds.get(key?.roundId);
  if(!r||key.testChatId!==testChatId||key.topicId!==topicId||key.revision!==r.revision)throw Error('Refresh calendar');
  return r;
 }
 async function routeVerified(update,verification){
  const m=update?.message,skip={handled:false};
  if(!active()||verification?.verifiedWebhook!==true||m?.chat?.id!==testChatId||m.message_thread_id!==topicId||
   !Number.isSafeInteger(m.date)||!Number.isSafeInteger(m.date*1000))return skip;
  try{
   const key=await discovery.current();
   if(!key||!active())return skip;
   const r=resolve(key);
   if(!r.teaser.acceptsAt(m.date*1000)||m.date*1000>now())return skip;
   return await r.intake(update,verification);
  }catch{return skip;}
 }
 let busy=false;
 async function wake(){
  if(!active()||busy)return {status:'inactive'};
  busy=true;
  try{
   // A close and reveal can require two ticks. Bound backlog and avoid busy loops.
   for(let i=0;i<4&&active();i++){
    const key=await discovery.nextWake();
    if(!active()||key===null)return {status:'idle'};
    const {queue}=resolve(key);
    if(!Number.isSafeInteger(key.dueAt)||key.dueAt<0)throw Error('Invalid wake');
    if(key.dueAt>=until)return {status:'idle'};
    if(key.dueAt>now())return {status:'waiting',dueAt:key.dueAt};
    const tick=await queue.tick();
    if(!active())return {status:'inactive'};
    const result=await queue.deliver();
    if(result==='held'||result==='uncertain')return {status:'review'};
    if(tick==='idle'&&result==='idle')break;
   }
   return active()?{status:'retry',dueAt:Math.min(until,now()+15000)}:{status:'inactive'};
  }catch{return {status:'review'};}
  finally{busy=false;}
 }
 return Object.freeze({routeVerified,wake});
}


// Reload at each verified ingress or scheduled wake, including a cold start.
// The restricted queue rechecks revision, destination, time and approval under lock.
export function createReloadingCalendarRunner(options={}){
 const {discovery,enabled=false,environment,until,now=Date.now}=options;
 if(environment!=='isolated-test'||typeof enabled!=='boolean'||typeof discovery?.schedule!=='function'||
    typeof now!=='function'||!Number.isSafeInteger(until))throw Error('Invalid reload configuration');
 const config=Object.freeze({...options});
 const active=()=>{const t=now();return enabled&&Number.isSafeInteger(t)&&t>=0&&t<until;};
 let busy=false;
 async function reload(){
  const schedule=await discovery.schedule();
  if(!Array.isArray(schedule))throw Error('Invalid schedule');
  return active()&&schedule.length?createStagingCalendarRunner({...config,schedule}):null;
 }
 return Object.freeze({
  async routeVerified(update,verification){
   const m=update?.message,skip={handled:false};
   if(!active()||verification?.verifiedWebhook!==true||m?.chat?.id!==testChatId||
      m.message_thread_id!==topicId||typeof m.text!=='string'||m.from?.is_bot!==false)return skip;
   try{const runner=await reload();return runner?await runner.routeVerified(update,verification):skip;}
   catch{return skip;}
  },
  async wake(){
   if(!active()||busy)return {status:'inactive'};
   busy=true;
   try{const runner=await reload();return runner?await runner.wake():{status:'idle'};}
   catch{return {status:'review'};}
   finally{busy=false;}
  }
 });
}
