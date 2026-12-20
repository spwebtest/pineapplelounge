import assert from 'node:assert/strict';
import {fixtureSql} from './fixtures/quiz-db-store.mjs';
import {createPrivateTeaserDbAdapter} from '../components/server/private-teaser-db-adapter.mjs';
import {prepareTeaserRevision,bindTeaserDate} from '../components/server/daily-teaser-library.mjs';
import {createDailyTeaserRunner} from '../components/server/daily-teaser-runner.mjs';
import {createDailyTeaserBotRoute} from '../components/server/daily-teaser-bot-route.mjs';
import {createTeaserReplyWorker} from './fixtures/daily-teaser-reply-worker.mjs';

// psql test trampoline only. The production candidate uses bound parameters with a real driver.
const literal=v=>typeof v==='number'&&Number.isSafeInteger(v)?String(v):
 typeof v==='string'?"convert_from(decode('"+Buffer.from(v).toString('hex')+"','hex'),'UTF8')":(()=>{throw Error('Invalid fixture parameter')})();
const query=async(sql,params)=>{
 if(!/^select pine_teaser_private\.[a-z_]+\(.*\) as value$/.test(sql))throw Error('Unexpected query');
 const bound=sql.replace(/\$([1-9][0-9]*)/g,(_,n)=>literal(params[Number(n)-1]));
 return [JSON.parse(await fixtureSql('set role pine_teaser_worker; select row_to_json(q) from ('+bound+') q;'))];
};
const store=createPrivateTeaserDbAdapter({environment:'isolated-test',query,verifyWorker:p=>p==='worker'});
const seed=async(date,prepared,release,close)=>fixtureSql('insert into pine_teaser_private.reservations(day,prepared,release_at,close_at,active) values('+literal(date)+'::date,'+literal(JSON.stringify(prepared))+'::jsonb,'+literal(release)+','+literal(close)+',true);');
const state=async(date)=>JSON.parse(await fixtureSql("select coalesce(jsonb_agg(jsonb_build_object('eventId',event_id,'state',state,'recipient',recipient,'kind',kind)),'[]') from pine_teaser_private.replies where day="+literal(date)+"::date;"));
const dbTime=async()=>Number(await fixtureSql('select floor(extract(epoch from clock_timestamp())*1000)::bigint;'));
for(const role of ['anon','authenticated','service_role','pine_teaser_worker']){
 for(const table of ['control','reservations','replies'])await assert.rejects(()=>fixtureSql('set role '+role+'; select * from pine_teaser_private.'+table+';'),/permission denied/);
}
for(const role of ['anon','authenticated','service_role'])await assert.rejects(()=>fixtureSql("set role "+role+"; select pine_teaser_private.load_runtime('2000-01-01');"),/permission denied/);
await assert.rejects(()=>store.loadRuntime('not-worker','2000-01-01'),/Worker access denied/);
const prepared=prepareTeaserRevision({id:'sample',revision:1,clues:['A synthetic clue'],answer:'pear',release:'00:00',close:'23:59'});
const old='2000-01-01',oldPlan=bindTeaserDate(prepared,old,{active:true}).plan;
await seed(old,prepared,oldPlan.releaseAt,oldPlan.closeAt);
assert.equal(await store.loadRuntime('worker',old),null); // default off even with active reservation
await fixtureSql('update pine_teaser_private.control set intake_enabled=true where singleton;');
let snapshot=await store.loadRuntime('worker',old);
assert.ok(Math.abs(snapshot.databaseNow-await dbTime())<10000);
const expiredAttempt={version:1,lastTime:oldPlan.releaseAt,entries:[{kind:'host',time:oldPlan.releaseAt,action:'start'}]};
assert.equal(await store.commitRuntime('worker',old,{revision:0,setupHash:'a'.repeat(64),checkpoint:expiredAttempt,canCommit:()=>true}),false);
assert.equal((await store.loadRuntime('worker',old)).revision,0);
assert.deepEqual(await state(old),[]);

// Real DB clock, no worker-provided timestamp. Use a fixed, open synthetic time window
// for direct transaction tests, independent of wall-clock day boundaries.
const synthetic='2000-01-02',t=await dbTime();
await seed(synthetic,prepared,t-60000,t+60000);
const start={version:1,lastTime:t,entries:[{kind:'host',time:t,action:'start'}]};
const commit=(revision,checkpoint)=>store.commitRuntime('worker',synthetic,{revision,setupHash:'b'.repeat(64),checkpoint,canCommit:()=>true});
assert.deepEqual((await Promise.all([commit(0,start),commit(0,start)])).sort(),[false,true]);
const accepted={version:1,lastTime:t,entries:[...start.entries,{kind:'accepted',time:t,eventId:'telegram:90',roundId:'sample-'+synthetic,playerId:'101',passed:false,correct:true}]};
assert.equal(await commit(1,accepted),true);
assert.equal((await state(synthetic)).length,1);
assert.equal(await store.claimReply('worker',synthetic,t,'00000000-0000-0000-0000-000000000001'),null); // delivery off, intent preserved
await fixtureSql('update pine_teaser_private.control set delivery_enabled=true where singleton;');
const worker=createTeaserReplyWorker({environment:'isolated-test',store,workerPrincipal:'worker',date:synthetic,now:()=>0,
 verifyRecipient:id=>id===101,simulateSend:i=>{assert.deepEqual(i,{method:'sendMessage',chat_id:101,text:'Your guess is recorded. Watch for the host’s reveal.'});return {status:'sent'};}});
assert.equal(await worker.runOne(),'sent');
assert.equal(await worker.runOne(),'idle');
await fixtureSql('update pine_teaser_private.control set intake_enabled=false,delivery_enabled=false where singleton;');
assert.equal(await store.loadRuntime('worker',synthetic),null);assert.equal(await commit(2,accepted),false);
assert.equal((await state(synthetic))[0].state,'sent'); // stop preserves data
await fixtureSql('update pine_teaser_private.control set intake_enabled=true where singleton;');

// Compose the real-clock adapter with the existing game runner for a genuine UK date.
// The date-window guard forces the separately stored resolved schedule to match its plan.
const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(await dbTime()).map(p=>[p.type,p.value]));
const today=parts.year+'-'+parts.month+'-'+parts.day,plan=bindTeaserDate(prepared,today,{active:true}).plan;
await seed(today,prepared,plan.releaseAt,plan.closeAt);
const config={environment:'isolated-test',store,workerPrincipal:'worker',date:today,roster:[{playerId:'101',alias:'Pine Star'}],testGroupId:'-123',mainGroupId:'-456',
 serverNow:()=>{throw Error('Application clock should not be called');},verifyHost:p=>p==='host',verifyTestMember:()=>true};
const runner=createDailyTeaserRunner(config);
const opened=await runner.tick();
if(opened.view.quiz.phase==='active'){
 const route=createDailyTeaserBotRoute({enabled:true,runnerConfig:config});
 const result=await route({update_id:91,message:{chat:{type:'private',id:101},from:{id:101,is_bot:false},text:'/guess sample-'+today+' pear'}},{verifiedTelegramWebhook:true});
 assert.deepEqual(result,{handled:true,status:200});
 assert.equal((await state(today)).length,1);
}else assert.equal(opened.action,null); // valid if test runs during last minute of UK day
console.log('PASS real-clock private DB candidate: deny ordinary roles, default-off switches, actual deadline, atomic outbox, stop preservation and date-bound runner');
