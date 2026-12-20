import assert from 'node:assert/strict';
import {createCalendarWakeCoordinator} from '../components/server/calendar-wake-coordinator.mjs';
import {createReloadingCalendarRunner} from '../components/server/staging-calendar-runner.mjs';

const start=Date.parse('2027-01-01T07:00:00Z');
function fixture(){
 let state={version:0,status:'idle',dueAt:null,retries:0};
 const f={t:start,calls:0,work:async()=>({status:'idle'}),read:()=>state};
 f.timer={read:async()=>state,replace:async(version,next)=>{
  if(version!==state.version)return false;
  assert.equal(next.version,version+1);
  assert.deepEqual(Object.keys(next).sort(),['dueAt','retries','status','version']);
  state=next;
  return true;
 }};
 f.create=(overrides={})=>createCalendarWakeCoordinator({
  environment:'isolated-test',enabled:true,now:()=>f.t,until:start+86400000,
  runner:{wake:async()=>{f.calls++;return f.work();}},timer:f.timer,...overrides
 });
 f.fire=async()=>{f.t=state.dueAt;return f.create().wake(state.version);};
 return f;
}
{
 const f=fixture();
 assert.throws(()=>f.create({environment:'production'}));
 assert.throws(()=>f.create({timer:{}}));
 assert.deepEqual(await f.create({enabled:false}).signal(),{status:'inactive'});
 assert.deepEqual(await f.create({until:start}).wake(0),{status:'inactive'});
 assert.equal(f.read().version,0);
 const c=f.create();
 assert.equal((await c.wake(0)).status,'stale');
 const armed=await c.signal();
 assert.deepEqual(armed,{status:'armed',dueAt:start,version:1});
 assert.deepEqual(await c.signal(),armed);
 const results=await Promise.all([c.wake(armed.version),f.create().wake(armed.version)]);
 assert.deepEqual(results.map(r=>r.status).sort(),['idle','stale']);
 assert.equal(f.calls,1);
 assert.equal(f.read().dueAt,null);
}
{
 const f=fixture(),c=f.create();
 f.work=async()=>({status:'waiting',dueAt:start+300000});
 await c.signal();
 const first=await f.fire();
 assert.equal(first.dueAt,start+300000);
 assert.equal((await c.wake(first.version)).status,'early');
 f.t+=12000;
 const signal=await c.signal();
 assert.equal(signal.dueAt,f.t);
 assert.equal((await c.wake(first.version)).status,'stale');
 assert.equal(f.calls,1);
 f.work=async()=>({status:'waiting',dueAt:start+86400000});
 assert.equal((await f.fire()).status,'idle');
 assert.equal(f.read().dueAt,null);
}
{
 const f=fixture(),c=f.create();
 await c.signal();
 f.work=async()=>{
  assert.equal(f.read().status,'running');
  const signal=await f.create().signal();
  assert.equal(signal.status,'pending');
  assert.deepEqual(await c.signal(),signal);
  return {status:'idle'};
 };
 const next=await f.fire();
 assert.equal(next.status,'armed');
 assert.equal(next.dueAt,f.t);
 f.work=async()=>({status:'review'});
 assert.equal((await f.fire()).status,'review');
 assert.equal((await c.signal()).status,'review');
 assert.equal(f.read().dueAt,null);
}
{
 const f=fixture();
 await f.create().signal();
 f.work=async()=>({status:'retry',dueAt:f.t+1});
 for(const delay of [15000,30000,60000]){
  const next=await f.fire();
  assert.equal(next.status,'retry');
  assert.equal(next.dueAt-f.t,delay);
  assert.deepEqual(await f.create().signal(),next);
 }
 assert.equal((await f.fire()).status,'review');
 assert.equal(f.calls,4);
}
{
 // Simulate a process stall beyond its recovery deadline. The late result
 // must never overwrite a new worker's decision.
 const f=fixture(),c=f.create();
 await c.signal();
 let release,entered;
 const claimed=new Promise(resolve=>{entered=resolve;});
 f.work=()=>new Promise(resolve=>{release=resolve;entered();});
 const late=c.wake(f.read().version);
 await claimed;
 assert.equal(f.read().status,'running');
 assert.equal(f.read().dueAt,start+60000);
 f.work=async()=>({status:'waiting',dueAt:start+300000});
 const recovered=await f.fire();
 assert.equal(recovered.status,'armed');
 release({status:'idle'});
 assert.equal((await late).status,'stale');
 assert.equal(f.read().dueAt,recovered.dueAt);
 assert.equal(f.calls,2);
}
{
 const f=fixture(),c=f.create();
 await c.signal();
 f.work=async()=>{throw Error('private');};
 assert.deepEqual(await f.fire(),{status:'review'});
 assert.deepEqual(await f.create({timer:{...f.timer,read:async()=>{throw Error('private');}}}).signal(),{status:'unavailable'});
 assert.deepEqual(await f.create({timer:{...f.timer,read:async()=>({})}}).wake(1),{status:'unavailable'});
}
{
 const f=fixture();
 f.t=start-60000;
 const forbidden=()=>{throw Error('No dispatch');};
 const key={roundId:'daily-2027-01-01',revision:1,testChatId:-1003721235759,topicId:806};
 const runner=createReloadingCalendarRunner({environment:'isolated-test',enabled:true,until:start+86400000,
  now:()=>f.t,excludedChatIds:[-42],allowedIds:[1],verifyMember:forbidden,send:forbidden,
  store:{tickDue:forbidden,claim:forbidden,ready:forbidden,finish:forbidden,accept:forbidden},
  discovery:{schedule:async()=>[{...key,releaseAt:start,closeAt:start+3600000,enabled:true}],
   current:async()=>null,nextWake:async()=>({...key,dueAt:start})}});
 const c=f.create({runner});
 const a=await c.signal();
 assert.deepEqual(await c.wake(a.version),{status:'armed',version:3,dueAt:start});
}
console.log('PASS isolated wake coordinator: durable rearm, concurrent signals, stale suppression, deadlines, recovery, review and timer failures');
