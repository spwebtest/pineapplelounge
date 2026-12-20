// Disposable CI database only. Preserve the seven synthetic rounds and timer
// produced by rehearse-calendar-writer for the subsequent week rehearsal.
import assert from 'node:assert/strict';
import postgres from 'postgres';
import {createCalendarWakeCoordinator} from '../components/server/calendar-wake-coordinator.mjs';
const local={host:'127.0.0.1',port:5432,database:'postgres',password:'disposable-test-only',ssl:false};
const admin=postgres({...local,username:'postgres'});
const worker=postgres({...local,username:'pine_teaser_test_login'});
const reader=async db=>(await db.unsafe('select pine_daily_queue_test.timer_read() as state'))[0].state;
const rollback=new Error('Rollback timer rehearsal');
try{
 const before=await reader(worker);
 assert.equal(before.status,'armed');
 assert.equal(before.version,1);
 const [permissions]=await admin.unsafe(`select
  bool_or(has_function_privilege(rolname,'pine_daily_queue_test.timer_read()','EXECUTE')
    or has_function_privilege(rolname,'pine_daily_queue_test.timer_replace(bigint,jsonb)','EXECUTE')) filter(where rolname<>'pine_teaser_worker') as exposed,
  bool_or(has_table_privilege(rolname,'pine_daily_queue_test.calendar_timer','SELECT,UPDATE,INSERT,DELETE')) as direct
  from pg_roles where rolname in ('anon','authenticated','service_role','pine_teaser_worker','pine_calendar_test_writer')`);
 assert.deepEqual({...permissions},{exposed:false,direct:false});
 await assert.rejects(admin.begin(async tx=>{
  const [round]=await tx.unsafe('select round_id,revision from pine_daily_queue_test.rounds order by starts limit 1');
  // Move only the first fixture into play. Phase changes must not signal.
  await tx.unsafe(`update pine_daily_queue_test.rounds set phase='open',
   starts=pine_daily_queue_test.ms()-1000, ends=pine_daily_queue_test.ms()+600000 where round_id=$1`,[round.round_id]);
  await tx.unsafe('set local role pine_teaser_test_login');
  const timer={
   read:()=>reader(tx),
   replace:async (expected,next)=>(await tx.unsafe(
    'select pine_daily_queue_test.timer_replace($1::bigint,$2::text::jsonb) as ok',
    [expected,JSON.stringify(next)]))[0].ok
  };
  const guess=async id=>(await tx.unsafe(`select pine_daily_queue_test.accept_guess(
    $1,-1003721235759,806,$2,$3,1,'fixture') as ok`,[round.round_id,round.revision,'telegram:'+id]))[0].ok;
  assert.deepEqual(await timer.read(),before);
  const now=Math.max(Date.now(),before.dueAt);
  const claim={version:before.version+1,status:'running',dueAt:now+60000,retries:0};
  for(const bad of [null,{},[],{secret:'x'},{version:0},{version:'2'},{dueAt:null},
   {dueAt:-1},{retries:4},{status:'unknown'},{status:'pending'}]){
   assert.equal(await timer.replace(before.version,!bad||Array.isArray(bad)||!Object.keys(bad).length?bad:{...claim,...bad}),false);
  }
  assert.deepEqual(await timer.read(),before);
  let calls=0;
  const runner={wake:async()=>{
   calls++;
   const lease=await timer.read();
   assert.equal(lease.status,'running');
   if(calls===1){
    assert.deepEqual(lease,claim);
    assert.equal(await timer.replace(before.version,claim),false);
    assert.equal(await guess(101),true);
    const pending={...lease,status:'pending',version:lease.version+1};
    assert.deepEqual(await timer.read(),pending);
    assert.equal(await guess(101),false);
    assert.equal(await guess(102),true);
    assert.deepEqual(await timer.read(),pending);
    return {status:'idle'};
   }
   if(calls===2)return {status:'waiting',dueAt:now+120000};
   return {status:'review'};
  }};
  const coordinator=createCalendarWakeCoordinator({environment:'isolated-test',enabled:true,until:now+600000,now:()=>now,runner,timer});
  const immediate=await coordinator.wake(before.version);
  assert.deepEqual(immediate,{status:'armed',version:before.version+3,dueAt:now});
  assert.deepEqual(await coordinator.wake(before.version),{status:'stale'});
  const future=await coordinator.wake(immediate.version);
  assert.equal(future.dueAt,now+120000);
  assert.equal(await guess(103),true);
  const urgent=await timer.read();
  assert.ok(urgent.dueAt<future.dueAt);
  assert.equal(urgent.version,future.version+1);
  const review=await createCalendarWakeCoordinator({environment:'isolated-test',enabled:true,until:now+600000,
   now:()=>urgent.dueAt,runner,timer}).wake(urgent.version);
  assert.equal(review.status,'review');
  assert.equal(calls,3);
  const stopped=await timer.read();
  assert.equal(await guess(104),true);
  assert.deepEqual(await timer.read(),stopped);
  assert.equal(await timer.replace(stopped.version,{...claim,version:stopped.version+1,status:'armed'}),false);
  throw rollback;
 }),err=>err===rollback);
 assert.deepEqual(await reader(worker),before);
 const [end]=await admin.unsafe("select count(*)::int as drafts from pine_daily_queue_test.rounds where phase='draft'");
 assert.equal(end.drafts,7);
 console.log('PASS restricted durable timer, save/guess triggers, stale CAS, pending lease, sticky review and transaction rollback');
}finally{await Promise.all([admin.end(),worker.end()]);}
