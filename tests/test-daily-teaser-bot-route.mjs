import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {createTeaserFixtureStore} from './fixtures/daily-teaser-store.mjs';
import {createTeaserReplyWorker} from './fixtures/daily-teaser-reply-worker.mjs';
import {createDailyTeaserRunner} from '../components/server/daily-teaser-runner.mjs';
import {createDailyTeaserBotRoute} from '../components/server/daily-teaser-bot-route.mjs';
import {runHostedTeaserRehearsal} from './fixtures/hosted-teaser-rehearsal.mjs';
const dir=mkdtempSync(join(tmpdir(),'pine-teaser-bot-')),path=join(dir,'bot.fixture.sqlite');
const open=()=>createTeaserFixtureStore({environment:'isolated-test',path,verifyHost:p=>p==='worker'});
let s=open(),s2=open(),now=0;
const date='2026-12-19',roundId='fruit-'+date;
const roster=Array.from({length:9},(_,i)=>({playerId:String(101+i),alias:'Pine '+i}));
const config={environment:'isolated-test',workerPrincipal:'worker',date,roster,testGroupId:'-123',mainGroupId:'-456',
 serverNow:()=>now,verifyHost:p=>p==='host',verifyTestMember:({playerId})=>roster.some(p=>p.playerId===playerId)};
const runner=(store=s,overrides={})=>createDailyTeaserRunner({...config,store,...overrides});
const route=(store=s,overrides={})=>createDailyTeaserBotRoute({enabled:true,runnerConfig:{...config,store,...overrides}});
const update=(id,player,text,chat={type:'private',id:player})=>({update_id:id,message:{chat,from:{id:player,is_bot:false},text}});
const guess=(id,player,value,round=roundId)=>update(id,player,'/guess '+round+' '+value);
const verified={verifiedTelegramWebhook:true};
const handled={handled:true,status:200},pass={handled:false};
const sends=[];
const worker=(store=s,override={})=>createTeaserReplyWorker({environment:'isolated-test',store,workerPrincipal:'worker',date,now:()=>now,
 verifyRecipient:id=>roster.some(p=>p.playerId===String(id)),simulateSend:intent=>{sends.push(intent);return {status:'sent'};},...override});
const state=(id,d=date)=>s.replyStates('worker',d).find(r=>r.eventId==='telegram:'+id)?.state;
try{
 s.add('worker',{id:'fruit',revision:1,clues:['A fruit'],answer:'pear'});s.approve('worker','fruit',1);
 const day=s.reserve('worker',date);now=day.releaseAt;await runner().tick();
 assert.deepEqual(await createDailyTeaserBotRoute()(guess(1,101,'pear'),verified),pass);
 assert.throws(()=>route(s,{mainGroupId:'-123'}));
 assert.deepEqual(await route()(guess(1,101,'pear'),{}),pass);
 for(const u of [update(1,101,'/start'),update(1,101,'/schedule'),update(1,101,'/guess '+roundId+' pear',{type:'supergroup',id:-456}),{poll_answer:{user:{id:101}}},{callback_query:{data:'club:1'}}])
  assert.deepEqual(await route()(u,verified),pass);
 assert.deepEqual(await route()(guess(1,999,'pear'),verified),handled);
 assert.equal(s.replyStates('worker',date).length,0);
 // Two router invocations for one Telegram update, only one accepted event and intent.
 assert.deepEqual(await Promise.all([route()(guess(1,101,'pear'),verified),route(s2)(guess(1,101,'pear'),verified)]),[handled,handled]);
 assert.deepEqual(await route()(guess(2,102,'wrong confidential guess'),verified),handled);
 assert.deepEqual(await route()(update(3,103,'/pass '+roundId),verified),handled);
 assert.equal(s.replyStates('worker',date).length,3);
 assert.equal(s.loadRuntime('worker',date).checkpoint.entries.filter(e=>e.kind==='accepted').length,3);
 assert.ok(!JSON.stringify(s.replyStates('worker',date)).includes('pear'));
 s.close();s=open(); // simulate crash after accepting but before reply
 assert.deepEqual(await Promise.all([worker().runOne(),worker(s2).runOne()]),['sent','sent']);
 assert.equal(sends.length,2);
 assert.equal(sends[0].text,sends[1].text);
 assert.ok(sends.every(i=>i.chat_id>0&&Object.keys(i).sort().join(',')==='chat_id,method,text'));
 assert.equal(await worker().runOne(),'sent');assert.equal(sends.at(-1).text,'Pass recorded.');
 assert.equal(await worker().runOne(),'idle');
 assert.deepEqual(await route()(guess(1,101,'pear'),verified),handled);assert.equal(await worker().runOne(),'idle');
 // Definite transient error can retry after delay; ambiguous send is held, not repeated.
 await route()(guess(4,104,'pear'),verified);
 let retryCalls=0;
 const retry=worker(s,{simulateSend:()=>++retryCalls===1?{status:'rejected-retry',retryAfterMs:1000}:{status:'sent'}});
 assert.equal(await retry.runOne(),'retry');assert.equal(await retry.runOne(),'idle');now+=1000;
 assert.equal(await retry.runOne(),'sent');assert.equal(state(4),'sent');
 await route()(guess(5,105,'pear'),verified);
 const uncertain=worker(s,{simulateSend:()=>{throw Error('lost response')}});
 assert.equal(await uncertain.runOne(),'uncertain');assert.equal(state(5),'uncertain');assert.equal(await worker().runOne(),'idle');
 // Crash while holding a lease is never automatically re-sent.
 await route()(guess(6,106,'pear'),verified);
 assert.ok(s.claimReply('worker',date,now,randomUUID()));now+=30001;
 assert.equal(await worker().runOne(),'idle');assert.equal(state(6),'uncertain');
 // Membership revoked after acceptance: no delivery.
 await route()(guess(7,107,'pear'),verified);
 assert.equal(await worker(s,{verifyRecipient:()=>false}).runOne(),'failed');assert.equal(state(7),'failed');
 // A closing-time race cannot create an acknowledgement for an uncommitted guess.
 now=day.closeAt-1;
 const late=route(s,{beforeCommit:({kind,attempt})=>{if(kind==='intake'&&attempt===0)now=day.closeAt;}});
 assert.deepEqual(await late(guess(8,108,'pear'),verified),handled);assert.equal(state(8),undefined);
 // Same update ID on a new date is rejected atomically, even if the date-specific command changed.
 const tomorrow='2026-12-20',next=s.reserve('worker',tomorrow);now=next.releaseAt;
 await runner(s,{date:tomorrow}).tick();
 assert.deepEqual(await route(s,{date:tomorrow})(guess(1,101,'pear','fruit-'+tomorrow),verified),handled);
 assert.equal(s.replyStates('worker',tomorrow).length,0);
 assert.equal(s.loadRuntime('worker',tomorrow).checkpoint.entries.filter(e=>e.kind==='accepted').length,0);
 // Cancellation during membership lookup prevents the pending acknowledgement from being sent.
 await route(s,{date:tomorrow})(guess(9,109,'pear','fruit-'+tomorrow),verified);
 const cancelWorker=worker(s,{date:tomorrow,verifyRecipient:()=>{s2.cancel('worker',tomorrow);return true;},simulateSend:()=>{throw Error('Must not send');}});
 assert.equal(await cancelWorker.runOne(),'failed');assert.equal(state(9,tomorrow),'failed');
 assert.equal(await cancelWorker.runOne(),'idle');
 // Repeated definite rejection is capped and a membership lookup cannot consume the full lease then send.
 const third='2026-12-21',thirdDay=s.reserve('worker',third);now=thirdDay.releaseAt;
 await runner(s,{date:third}).tick();
 await route(s,{date:third})(guess(10,108,'pear','fruit-'+third),verified);
 const capped=worker(s,{date:third,simulateSend:()=>({status:'rejected-retry',retryAfterMs:1000})});
 assert.equal(await capped.runOne(),'retry');now+=1000;
 assert.equal(await capped.runOne(),'retry');now+=1000;
 assert.equal(await capped.runOne(),'failed');assert.equal(state(10,third),'failed');
 assert.equal(await capped.runOne(),'idle');
 await route(s,{date:third})(guess(11,109,'pear','fruit-'+third),verified);
 const slow=worker(s,{date:third,verifyRecipient:()=>{now+=30001;return true;},simulateSend:()=>{throw Error('Expired lease must not send');}});
 assert.equal(await slow.runOne(),'uncertain');assert.equal(state(11,third),'uncertain');
 assert.equal(await worker(s,{date:third}).runOne(),'idle');
 console.log('PASS daily teaser shared bot simulation: legacy pass-through, private acceptance/outbox atomicity, concurrent replay/claim, crash recovery, retry, uncertain/expired holds, membership and cancellation, deadline race, cross-date dedup');
}finally{s.close();s2.close();rmSync(dir,{recursive:true,force:true});}

// The same scenario used by the temporary hosted staging Edge rehearsal.
const rehearsalDir=mkdtempSync(join(tmpdir(),'pine-hosted-rehearsal-'));
const rehearsal=createTeaserFixtureStore({environment:'isolated-test',path:join(rehearsalDir,'rehearsal.fixture.sqlite'),verifyHost:p=>p==='rehearsal'});
try {
 rehearsal.add('rehearsal',{id:'hosted-rehearsal',revision:1,clues:['A fruit'],answer:'pear',release:'00:00',close:'23:59'});
 rehearsal.approve('rehearsal','hosted-rehearsal',1);rehearsal.reserve('rehearsal',date);
 assert.deepEqual(await runHostedTeaserRehearsal({store:rehearsal,date,now:()=>Date.parse(date+'T12:00:00Z')}),{ok:true,accepted:3,simulatedReplies:3,noAnswerLeak:true,earlyRevealBlocked:true,groupPassThrough:true,duplicateSuppressed:true});
 console.log('PASS hosted rehearsal scenario against disposable SQLite');
} finally {rehearsal.close();rmSync(rehearsalDir,{recursive:true,force:true});}

// Exercise the bounded private-message opt-in without a real bot.
await import("./test-pine-games-private-opt-in.mjs");

// Run scoped direct-message ingress and cross-project trial regressions in CI.
await import("./test-private-teaser-inbound-check.mjs");
await import("./test-private-teaser-trial-relay.mjs");

// Public-topic trial regressions: scope, durable suspense and host control.
await import("./test-public-topic-game.mjs");
await import("./test-staging-public-topic-postgres.mjs");
await import("./test-public-topic-bot.mjs");

await import("./test-public-guess-content.mjs");

await import("./test-scotty-lock-in.mjs");

await import("./test-hot-cold-game.mjs");

await import("./test-public-daily-hot-cold.mjs");
await import("./test-staging-hot-cold-postgres.mjs");
await import("./test-durable-hot-cold-topic.mjs");
