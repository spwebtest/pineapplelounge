// Disposable CI only. Runs after rehearse-calendar-timer.mjs in the same
// localhost PostgreSQL service. Time is synthetic and all dispatches stay in memory.
import assert from 'node:assert/strict';
import postgres from 'postgres';
import {createStagingCalendarTimer} from '../components/server/staging-calendar-timer.mjs';
import {createStagingCalendarRuntime} from '../components/server/staging-calendar-runtime.mjs';
import {execFile} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {createStagingCalendarDiscovery} from '../components/server/staging-calendar-discovery.mjs';

assert.equal(process.env.GITHUB_ACTIONS,'true','Requires the disposable GitHub Actions service');
const local={host:'127.0.0.1',port:5432,database:'postgres',password:'disposable-test-only',ssl:false,max:1};
const chat=-1003721235759,topic=806;
const config={
 environment:'isolated-test',projectRef:'iiykbpyfgqnzuhapvubp',excludedChatIds:[-42],
 password:local.password,ca:'-----BEGIN CERTIFICATE-----',postgresFactory:opts=>postgres({...opts,...local})
};
const messages=[];
let time=0;
async function withRuntime(until,task,offset=0){
 let opens=0,closes=0;
 const runtime=createStagingCalendarRuntime({
  ...config,enabled:true,allowedIds:[101,102,103],until,
  now:()=>time,verifyMember:async id=>id===101||id===102,
  postgresFactory:opts=>{
   opens++;
   assert.equal(opts.username,'pine_teaser_test_login');
   assert.equal(opts.ssl.rejectUnauthorized,true);
   assert.equal(opts.max,1);
   const pool=config.postgresFactory(opts);
   return {begin:fn=>pool.begin(fn),end:async opts=>{closes++;await pool.end(opts);}};
  },
  send:async(body,{canDispatch})=>{
   assert.equal(await canDispatch(),true);
   assert.equal(body.chat_id,chat);assert.equal(body.message_thread_id,topic);
   assert.equal(body.disable_notification,true);
   messages.push(body.text);
   return {chat:{id:chat},message_thread_id:topic,message_id:offset+messages.length};
  }
 });
 try{return await task(runtime);}
 finally{
  await Promise.all([runtime.close(),runtime.close()]);
  assert.equal(await runtime.due(),null);
  assert.ok(opens<=1);
  assert.equal(closes,opens);
 }
}

// A callback runs in a separate process. No private question/answer content,
// credentials or durable timer state are passed on the command line.
if(process.argv[2]==='--callback'){
 const [instant,until,version,offset]=process.argv.slice(3).map(Number);
 assert.ok([instant,until,version,offset].every(Number.isSafeInteger));
 time=instant;
 const report=await withRuntime(until,async runtime=>{
  const before=await runtime.due();
  const result=await runtime.wake(version);
  const after=await runtime.due();
  return {before,result,after,messages};
 },offset);
 process.stdout.write(JSON.stringify(report));
}else{
 await rehearse();
}

async function rehearse(){
 const admin=postgres({...local,username:'postgres'});
 // Keep only one independent observer connection alongside the runtime.
 let observer;
 const inspect={...config,postgresFactory:opts=>({
  begin:fn=>(observer??=config.postgresFactory(opts)).begin(fn),async end(){}
 })};
 const discovery=createStagingCalendarDiscovery(inspect);
 const timer=createStagingCalendarTimer(inspect);
 // Only the disposable clock and final assertions use the admin connection.
 async function advance(t){
  assert.ok(Number.isSafeInteger(t)&&t>=time);
  await admin`update pine_daily_queue_test.fixture_clock set instant=${t}`;
  time=t;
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
  const deadline=record=>record.dueAt===null?null:{version:record.version,dueAt:record.dueAt};
  const callback=async version=>{
   const before=await timer.read();
   const {stdout}=await promisify(execFile)(process.execPath,[
    fileURLToPath(import.meta.url),'--callback',String(time),String(until),String(version),String(messages.length)
   ],{timeout:15000});
   const report=JSON.parse(stdout);
   assert.deepEqual(report.before,deadline(before));
   assert.deepEqual(report.after,deadline(await timer.read()));
   messages.push(...report.messages);
   return report.result;
  };
  const disabled=createStagingCalendarRuntime({...config,until,now:()=>time,postgresFactory:()=>assert.fail('disabled')});
  assert.equal(await disabled.due(),null);
  assert.deepEqual(await disabled.wake(1),{status:'inactive'});
  await disabled.close();
  time=until;
  await withRuntime(until,async runtime=>{
   assert.equal(await runtime.due(),null);
   assert.deepEqual(await runtime.wake(1),{status:'inactive'});
  });
  time=0;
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
   const route=(event,player,text,date=time,verifiedWebhook=true)=>withRuntime(until,runtime=>runtime.routeVerified({
    update_id:100*i+event,
    message:{chat:{id:chat,type:'supergroup'},message_thread_id:topic,from:{id:player,is_bot:false},
             date:Math.floor(date/1000),text}
   },{verifiedWebhook}));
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
  console.log('PASS 36 persisted wake callbacks and 36 rejected duplicates across isolated Node process restarts');
  console.log('PASS 7 simulated days, 28 unique guesses, 7 anonymous notices, 7 reveals, 21 in-memory sends and no pending wake');
 }finally{
  try{
   if(restore)await admin.begin(async sql=>{
    await sql.unsafe(restore);
    await sql`drop table pine_daily_queue_test.fixture_clock`;
   });
  }finally{await Promise.all([timer.close(),discovery.close(),observer?.end(),admin.end()]);}
 }
}
