// Disposable CI only. Runs after rehearse-calendar-timer.mjs in the same
// localhost PostgreSQL service. Time is synthetic and all dispatches stay in memory.
import assert from 'node:assert/strict';
import postgres from 'postgres';
import {createStagingCalendarTimer} from '../components/server/staging-calendar-timer.mjs';
import {createCalendarWakeCoordinator} from '../components/server/calendar-wake-coordinator.mjs';
import {createStagingCalendarDiscovery} from '../components/server/staging-calendar-discovery.mjs';
import {createStagingCalendarWorkerStore} from '../components/server/staging-calendar-worker-store.mjs';
import {createReloadingCalendarRunner} from '../components/server/staging-calendar-runner.mjs';

assert.equal(process.env.GITHUB_ACTIONS,'true','Requires the disposable GitHub Actions service');
const local={host:'127.0.0.1',port:5432,database:'postgres',password:'disposable-test-only',ssl:false,max:1};
const admin=postgres({...local,username:'postgres'});
const chat=-1003721235759,topic=806;
const config={
 environment:'isolated-test',projectRef:'iiykbpyfgqnzuhapvubp',excludedChatIds:[-42],
 password:local.password,ca:'-----BEGIN CERTIFICATE-----',postgresFactory:opts=>postgres({...opts,...local})
};
const discovery=createStagingCalendarDiscovery(config);
const worker=createStagingCalendarWorkerStore(config);
const timer=createStagingCalendarTimer(config);
const {store}=worker;

// Only the disposable clock and final assertions use the admin connection.
// The queue operations execute as the same restricted login as discovery.
let time=0;
async function advance(t){
 assert.ok(Number.isSafeInteger(t)&&t>=time);
 await admin`update pine_daily_queue_test.fixture_clock set instant=${t}`;
 time=t;
}
const messages=[];

function startRunner(until){
 return createReloadingCalendarRunner({
  environment:'isolated-test',enabled:true,excludedChatIds:[-42],allowedIds:[101,102,103],until,
  now:()=>time,verifyMember:async id=>id===101||id===102,discovery,store,
  send:async(body,{canDispatch})=>{
   assert.equal(await canDispatch(),true);
   assert.equal(body.chat_id,chat);assert.equal(body.message_thread_id,topic);
   assert.equal(body.disable_notification,true);
   messages.push(body.text);
   return {chat:{id:chat},message_thread_id:topic,message_id:messages.length};
  }
 });
}
let restore;
try{
 const rows=await discovery.schedule();
 assert.equal(rows.length,7);
 const [{fixtures,definition}]=await admin`
  select (select count(*)::int from pine_daily_queue_test.rounds
          where revision=2 and phase='draft' and enabled and approved
          and start_body like '%Synthetic question %' and answer ~ '^secret [0-6]$') as fixtures,
         pg_get_functiondef('pine_daily_queue_test.ms()'::regprocedure) as definition`;
 assert.equal(fixtures,7);
 await admin.begin(async sql=>{
  await sql`create table pine_daily_queue_test.fixture_clock(instant bigint not null)`;
  await sql`insert into pine_daily_queue_test.fixture_clock values (0)`;
  await sql`create or replace function pine_daily_queue_test.ms() returns bigint
            language sql volatile set search_path=pg_catalog as $$
             select instant from pine_daily_queue_test.fixture_clock
            $$`;
 });
 restore=definition;
 const until=rows.at(-1).closeAt+3600000;
 // Every scheduled callback reconstructs both coordinator and runner. Only
 // the saved timer version and deadline survive between callbacks.
 const callback=version=>createCalendarWakeCoordinator({
  environment:'isolated-test',enabled:true,until,now:()=>time,runner:startRunner(until),timer
 }).wake(version);
 let count=0;
 async function fire(expectedDue,nextDue){
  const saved=await timer.read();
  assert.equal(saved.status,'armed');
  assert.equal(saved.dueAt,expectedDue);
  await advance(saved.dueAt);
  const expected=nextDue===null?{status:'idle'}:
   {status:'armed',version:saved.version+2,dueAt:nextDue};
  assert.deepEqual(await callback(saved.version),expected);
  count++;
  const size=messages.length;
  assert.deepEqual(await callback(saved.version),{status:'stale'});
  assert.equal(messages.length,size);
  assert.deepEqual(await timer.read(),{version:saved.version+2,status:expected.status,dueAt:nextDue,retries:0});
 }
 const initial=await timer.read();
 assert.equal(initial.version,1);
 assert.ok(initial.dueAt>0&&initial.dueAt<rows[0].releaseAt);
 await assert.rejects(timer.replace(initial.version,{...initial,version:2,secret:'private'}),/Invalid timer record/);
 await fire(initial.dueAt,rows[0].releaseAt);
 for(const [i,row] of rows.entries()){
  // A fresh runner each day exercises schedule recovery across a process restart.
  const runner=startRunner(until);
  const route=(event,player,text,date=time,verifiedWebhook=true)=>runner.routeVerified({
   update_id:100*i+event,
   message:{chat:{id:chat,type:'supergroup'},message_thread_id:topic,from:{id:player,is_bot:false},
            date:Math.floor(date/1000),text}
  },{verifiedWebhook});
  const answer='secret '+i,base=3*i;
  await advance(row.releaseAt-1000);
  const start=await timer.read();
  assert.equal(start.dueAt,row.releaseAt);
  assert.deepEqual(await callback(start.version),{status:'early'});
  assert.deepEqual(await route(1,101,answer),{handled:false});
  assert.equal(messages.length,base);
  await fire(row.releaseAt,row.closeAt);
  assert.ok(messages[base].includes('Synthetic question '+i));
  assert.ok(!messages[base].includes('secret'));
  assert.equal((await discovery.current()).roundId,row.roundId);
  await advance(row.releaseAt+60000);
  assert.deepEqual(await route(2,101,answer,time,false),{handled:false});
  assert.deepEqual(await route(3,103,answer),{handled:false});
  assert.deepEqual(await route(4,101,answer,row.releaseAt-1000),{handled:false});
  assert.deepEqual(await route(5,101,'wrong'),{handled:true});
  await fire(time,row.closeAt);
  assert.equal(messages.length,base+1);
  for(const event of [6,6])assert.deepEqual(await route(event,101,'  SECRET   '+i),{handled:true});
  assert.equal((await discovery.nextWake()).dueAt,time);
  await fire(time,row.closeAt);
  assert.match(messages[base+1],/Someone has got it right/);
  assert.doesNotMatch(messages[base+1],/secret|101|102/);
  assert.deepEqual(await route(7,101,answer),{handled:true});
  assert.deepEqual(await route(8,102,answer),{handled:true});
  await fire(time,row.closeAt);
  assert.equal(messages.length,base+2);
  await advance((await timer.read()).dueAt);
  assert.equal(time,row.closeAt);
  assert.deepEqual(await route(9,101,answer),{handled:false});
  await fire(row.closeAt,rows[i+1]?.releaseAt??null);
  assert.equal(messages.length,base+3);
  assert.equal(messages[base+2],'🍍 Answer: '+answer+'\nCorrect players: 2');
  assert.equal(await discovery.current(),null);
  assert.equal((await discovery.schedule()).length,6-i);
 }
 const summaries=await admin`
  select phase,held,(select count(*)::int from pine_daily_queue_test.guesses g where g.round_id=r.round_id) as guesses,
         (select array_agg(a.kind order by a.kind) from pine_daily_queue_test.actions a
           where a.round_id=r.round_id and a.status='sent') as sent
  from pine_daily_queue_test.rounds r`;
 assert.equal(summaries.length,7);
 for(const r of summaries)assert.deepEqual({...r},{phase:'revealed',held:false,guesses:4,sent:['notice','reveal','start']});
 assert.equal(await discovery.nextWake(),null);
 assert.equal(count,36); // Activation + 7 x (release, three guess batches, reveal).
 assert.equal((await timer.read()).status,'idle');
 console.log('PASS 36 persisted wake callbacks and 36 rejected duplicates across cold coordinator restarts');
 console.log('PASS 7 simulated days, 28 unique guesses, 7 anonymous notices, 7 reveals, 21 in-memory sends and no pending wake');
}finally{
 try{
  if(restore)await admin.begin(async sql=>{
   await sql.unsafe(restore);
   await sql`drop table pine_daily_queue_test.fixture_clock`;
  });
 }finally{await Promise.all([timer.close(),discovery.close(),worker.close(),admin.end()]);}
}
