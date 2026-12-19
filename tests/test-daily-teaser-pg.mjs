import assert from 'node:assert/strict';
import {fixtureSql} from './fixtures/quiz-db-store.mjs';
import {createPgTeaserFixtureStore,seedTeaserDate,setFixtureTime,cancelFixtureDate,fixtureReplies} from './fixtures/daily-teaser-pg-store.mjs';
import {createDailyTeaserRunner} from '../components/server/daily-teaser-runner.mjs';
import {createDailyTeaserBotRoute} from '../components/server/daily-teaser-bot-route.mjs';
import {createTeaserReplyWorker} from './fixtures/daily-teaser-reply-worker.mjs';

const date='2026-12-19',nextDate='2026-12-20';
const content={id:'fruit',revision:1,clues:['A fruit','Often green'],answer:'pear',hints:['12:00']};
const plan=await seedTeaserDate(date,content),next=await seedTeaserDate(nextDate,content);
const store=createPgTeaserFixtureStore({environment:'isolated-test',verifyHost:p=>p==='worker'});
let now=0;
async function clock(t){now=t;await setFixtureTime(t);}
const roster=Array.from({length:5},(_,i)=>({playerId:String(101+i),alias:'Pine '+i}));
const cfg={environment:'isolated-test',workerPrincipal:'worker',store,date,roster,testGroupId:'-123',mainGroupId:'-456',
 serverNow:()=>now,verifyHost:p=>p==='host',verifyTestMember:({playerId})=>roster.some(p=>p.playerId===playerId)};
const runner=(extra={})=>createDailyTeaserRunner({...cfg,...extra});
const route=(extra={})=>createDailyTeaserBotRoute({enabled:true,runnerConfig:{...cfg,...extra}});
const u=(id,player,guess,d=date)=>({update_id:id,message:{chat:{id:player,type:'private'},from:{id:player,is_bot:false},text:'/guess fruit-'+d+' '+guess}});
const verified={verifiedTelegramWebhook:true};
const handled={handled:true,status:200};
const sends=[];
const worker=(extra={})=>createTeaserReplyWorker({environment:'isolated-test',store,workerPrincipal:'worker',date,now:()=>now,
 verifyRecipient:id=>roster.some(p=>p.playerId===String(id)),simulateSend:intent=>{sends.push(intent);return {status:'sent'};},...extra});

for(const role of ['pine_teaser_fixture_anon','pine_teaser_fixture_host','pine_teaser_fixture_worker']){
 for(const table of ['reservations','replies','fixture_clock'])
  await assert.rejects(()=>fixtureSql('set role '+role+'; select * from pine_teaser_fixture.'+table+';'),/permission denied/);
}
for(const role of ['pine_teaser_fixture_anon','pine_teaser_fixture_host']){
 await assert.rejects(()=>fixtureSql("set role "+role+"; select pine_teaser_fixture.load_runtime('2026-12-19');"),/permission denied/);
 await assert.rejects(()=>fixtureSql("set role "+role+"; select pine_teaser_fixture.claim_reply('2026-12-19','00000000-0000-0000-0000-000000000001');"),/permission denied/);
 await assert.rejects(()=>fixtureSql("set role "+role+"; select pine_teaser_fixture.commit_runtime('2026-12-19',0,'x','{}');"),/permission denied/);
}
await assert.rejects(()=>store.loadRuntime('guest',date),/Host access denied/);
await clock(plan.releaseAt);
const starts=await Promise.all([runner().tick(),runner().tick()]);
assert.equal(starts.filter(r=>r.action?.endsWith(':start')).length,1);
assert.deepEqual(await Promise.all([route()(u(1,101,'pear'),verified),route()(u(1,101,'pear'),verified)]),[handled,handled]);
assert.deepEqual(await route()(u(2,102,'wrong private text'),verified),handled);
assert.equal((await fixtureReplies(date)).length,2);
const saved=await store.loadRuntime('worker',date);
assert.equal(saved.checkpoint.entries.filter(x=>x.kind==='accepted').length,2);
assert.ok(!JSON.stringify(saved.checkpoint).includes('wrong private text'));
assert.deepEqual(await Promise.all([worker().runOne(),worker().runOne()]),['sent','sent']);
assert.equal(sends.length,2);assert.equal(sends[0].text,sends[1].text);
assert.equal(await worker().runOne(),'idle');
await clock(plan.hintTimes[0]);
assert.ok((await runner().tick()).action.endsWith(':hint-1'));
// Stale application clock thinks a guess was early; DB clock crosses close while it prepares.
// Intentionally keep serverNow stale: database independently refuses all attempted writes.
await clock(plan.closeAt-1);
const staleRoute=route({beforeCommit:()=>setFixtureTime(plan.closeAt)});
assert.deepEqual(await staleRoute(u(3,103,'pear'),verified),{handled:true,status:503});
assert.equal((await fixtureReplies(date)).length,2);
assert.equal((await store.loadRuntime('worker',date)).checkpoint.entries.filter(x=>x.kind==='accepted').length,2);
await clock(plan.closeAt);
assert.ok((await runner().tick()).action.endsWith(':close'));
assert.equal((await runner().reveal('host')).view.quiz.round.answer,'pear');
// Cross-date global event dedup: no accepted event or ack for a reused update.
await clock(next.releaseAt);await runner({date:nextDate}).tick();
assert.deepEqual(await route({date:nextDate})(u(1,101,'pear',nextDate),verified),handled);
assert.equal((await fixtureReplies(nextDate)).length,0);
assert.equal((await store.loadRuntime('worker',nextDate)).checkpoint.entries.filter(x=>x.kind==='accepted').length,0);
await route({date:nextDate})(u(4,104,'pear',nextDate),verified);
const retry=worker({date:nextDate,simulateSend:()=>({status:'rejected-retry',retryAfterMs:1000})});
assert.equal(await retry.runOne(),'retry');assert.equal(await retry.runOne(),'idle');await clock(now+1000);
assert.equal(await worker({date:nextDate}).runOne(),'sent');
await route({date:nextDate})(u(5,105,'pear',nextDate),verified);
const cancelled=worker({date:nextDate,verifyRecipient:async()=>{await cancelFixtureDate(nextDate);return true;},simulateSend:()=>{throw Error('Must not send');}});
assert.equal(await cancelled.runOne(),'failed');
assert.equal((await fixtureReplies(nextDate)).find(r=>r.eventId==='telegram:5').state,'failed');
assert.equal((await runner({date:nextDate}).tick()).status,'inactive');
console.log('PASS PostgreSQL daily teaser: restricted roles, concurrent start and atomic outbox, independent DB cutoff, replay/dedup, retry and cancellation');
