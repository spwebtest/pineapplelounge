// Trusted server composition only. Authenticate webhook and timer requests
// before invoking this interface. No registration, scheduler or transport is
// created here. Save/guess transactions signal the durable timer in PostgreSQL.
import {createStagingCalendarTimer} from './staging-calendar-timer.mjs';
import {createStagingCalendarDiscovery} from './staging-calendar-discovery.mjs';
import {createStagingCalendarWorkerStore} from './staging-calendar-worker-store.mjs';
import {createReloadingCalendarRunner} from './staging-calendar-runner.mjs';
import {createCalendarWakeCoordinator} from './calendar-wake-coordinator.mjs';

const chat=-1003721235759,topic=806;
export function createStagingCalendarRuntime({
 environment,enabled=false,until,now=Date.now,allowedIds=[],allMembers=false,
 excludedChatIds,projectRef,password,ca,postgresFactory,verifyMember,send
}={}){
 if(environment!=='isolated-test'||typeof enabled!=='boolean'||!Number.isSafeInteger(until)||until<=0||
    typeof now!=='function'||typeof postgresFactory!=='function'||!Array.isArray(excludedChatIds)||
    typeof allMembers!=='boolean'||!Array.isArray(allowedIds)||allowedIds.some(id=>!Number.isSafeInteger(id)||id<=0)||
    (enabled&&((!allMembers&&!allowedIds.length)||typeof verifyMember!=='function'||typeof send!=='function')))
  throw Error('Explicit isolated calendar runtime required');
 let pool,closing;
 const inFlight=new Set();
 const active=()=>{if(!enabled||closing)return false;const t=now();return Number.isSafeInteger(t)&&t>=0&&t<until;};
 // All three restricted adapters use the same fixed project, identity and TLS
 // settings. Lease only the transaction method. This runtime alone closes it.
 const shared=settings=>({
  begin(fn){
   pool??=postgresFactory({...settings,connection:{...settings.connection,application_name:'pineapple-calendar-runtime'}});
   return pool.begin(fn);
  },
  async end(){}
 });
 const db={environment,projectRef,password,ca,postgresFactory:shared,excludedChatIds:Object.freeze([...excludedChatIds])};
 const timer=createStagingCalendarTimer(db);
 const discovery=createStagingCalendarDiscovery(db);
 const worker=createStagingCalendarWorkerStore(db);
 const runner=createReloadingCalendarRunner({
  environment,enabled,until,now,discovery,store:worker.store,excludedChatIds:db.excludedChatIds,
  allMembers,allowedIds:Object.freeze([...allowedIds]),
  verifyMember:async id=>active()&&await verifyMember(id)===true&&active(),
  send:async(body,{canDispatch})=>{
   if(body.chat_id!==chat||body.message_thread_id!==topic||body.disable_notification!==true)
    throw Error('Invalid test destination');
   const guard=async()=>active()&&await canDispatch()===true&&active();
   if(!await guard()||!active())throw Error('Calendar dispatch inactive');
   return send(Object.freeze({...body}),{canDispatch:guard});
  }
 });
 const coordinator=createCalendarWakeCoordinator({environment,enabled,until,now,runner,timer});
 async function run(task,inactive){
  if(!active())return inactive;
  const work=Promise.resolve().then(()=>active()?task():inactive);
  inFlight.add(work);
  try{return await work;}finally{inFlight.delete(work);}
 }
 async function shutdown(){
  // Let in-progress queue receipts finish before disposing the pool.
  await Promise.allSettled([...inFlight]);
  await Promise.all([worker.close(),timer.close(),discovery.close()]);
  if(pool)try{await pool.end({timeout:2});}catch{throw Error('Calendar runtime close unavailable');}
 }
 return Object.freeze({
  routeVerified:(update,verification)=>run(()=>runner.routeVerified(update,verification),{handled:false}),
  wake:version=>run(()=>coordinator.wake(version),{status:'inactive'}),
  due:()=>run(async()=>{
   const {version,dueAt}=await timer.read();
   return active()&&dueAt!==null&&dueAt<until?Object.freeze({version,dueAt}):null;
  },null),
  close:()=>closing??=shutdown()
 });
}
