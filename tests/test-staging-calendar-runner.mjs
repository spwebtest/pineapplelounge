import assert from 'node:assert/strict';
import {createStagingCalendarRunner} from '../components/server/staging-calendar-runner.mjs';
const start=Date.parse('2027-01-01T07:00Z'),day=86400000;
const schedule=[0,1].map(i=>({roundId:'daily-2027-01-0'+(i+1),revision:2,releaseAt:start+i*day,closeAt:start+i*day+3600000,enabled:true}));
const testChatId=-1003721235759,topicId=806;
const key=i=>({testChatId,topicId,roundId:schedule[i].roundId,revision:2});
let current=key(0),time=start,accepted=[],due=[],ticks=0,claims=[],sent=0;
const config={environment:'isolated-test',enabled:true,until:start+day*2,now:()=>time,schedule,
 discovery:{current:async()=>current,nextWake:async()=>due.shift()??null},excludedChatIds:[-99],
 allowedIds:[1],verifyMember:async()=>true,store:{
 accept:async p=>accepted.push(p),tickDue:async()=>{ticks++;return true;},
 claim:async()=>claims.shift()??null,ready:async()=>true,finish:async()=>true},
 send:async(body,{canDispatch})=>{assert.ok(await canDispatch());sent++;return {chat:{id:body.chat_id},message_thread_id:body.message_thread_id,message_id:1};}};
const runner=createStagingCalendarRunner(config);
const message={chat:{id:testChatId,type:'supergroup'},message_thread_id:topicId,from:{id:1,is_bot:false},text:' Guess ',date:start/1000};
const route=(changes={},verifiedWebhook=true)=>runner.routeVerified({message:{...message,...changes},update_id:time/1000},{verifiedWebhook});
await route({},false);await route({message_thread_id:99});await route({date:message.date-1});
assert.equal(accepted.length,0);
assert.deepEqual(await route(),{handled:true});
current=key(1);time+=day;
await route(); // yesterday's delayed update
await route({date:time/1000});
assert.deepEqual(accepted.map(p=>p.roundId),schedule.map(r=>r.roundId));
current={...key(1),revision:3};await route({date:time/1000});assert.equal(accepted.length,2);
const ready={...key(1),dueAt:time};
due=[ready,ready,{...ready,dueAt:time+10000}];
claims=[null,{kind:'reveal',id:'public-teaser:'+ready.roundId+':2:reveal',body:'Synthetic'}];
assert.deepEqual(await runner.wake(),{status:'waiting',dueAt:time+10000});
assert.equal(ticks,2);assert.equal(sent,1);
due=Array(9).fill(ready);
assert.equal((await runner.wake()).status,'retry');assert.equal(ticks,6);
due=[{...ready,revision:3}];assert.equal((await runner.wake()).status,'review');
time=config.until;assert.equal((await runner.wake()).status,'inactive');
assert.equal(ticks,6);
console.log('PASS two-day routing, delayed message rejection, bounded close/reveal and stale revision checks');
import {createReloadingCalendarRunner} from '../components/server/staging-calendar-runner.mjs';
time=start;current=key(0);
let reads=0,rows=[];
const cold=()=>createReloadingCalendarRunner({...config,discovery:{...config.discovery,schedule:async()=>{reads++;return rows;}}});
const first=cold();
assert.equal((await first.wake()).status,'idle');
await first.routeVerified({message},{verifiedWebhook:false});
assert.equal(reads,1);
rows=schedule;
assert.deepEqual(await cold().routeVerified({message,update_id:100},{verifiedWebhook:true}),{handled:true});
assert.equal(accepted.length,3);
rows=[{...schedule[0],revision:3}];
await first.routeVerified({message,update_id:101},{verifiedWebhook:true});
assert.equal(accepted.length,3);
current={...current,revision:3};
await first.routeVerified({message,update_id:102},{verifiedWebhook:true});
assert.equal(accepted[3].revision,3);
rows=null;assert.equal((await first.wake()).status,'review');
console.log('PASS cold restart, refreshed revision, empty schedule and failed reload');
