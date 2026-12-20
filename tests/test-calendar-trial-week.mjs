// No external calls. Exercise the real clock, relay, coordinator and transport
// against a synthetic DB clock and an in-memory Telegram receipt.
import assert from 'node:assert/strict';
import {createCalendarTrialClock} from '../components/server/calendar-trial-clock.mjs';
import {createCalendarTrialRelay} from '../components/server/calendar-trial-relay.mjs';
import {prepareTrialWeek} from '../components/server/calendar-trial-week.mjs';
import {deriveDailyRelayProofs} from '../components/server/daily-queue-live-adapter.mjs';
import {trialRelayDigest} from '../components/server/private-teaser-trial-proof.mjs';

const environment='isolated-test',token='disposable-test-bot-placeholder';
const nonce='a'.repeat(64),operator='b'.repeat(64),excludedChatIds=[-1];
const {ingressDigest,workerDigest}=await deriveDailyRelayProofs(token,nonce);
const operatorDigest=await trialRelayDigest(operator);
const testChatId=-1003721235759,topicId=806,hour=3600000;
const week=Array.from({length:7},(_,i)=>{
 const date='2026-12-'+(21+i);
 return {roundId:'daily-'+date,revision:1,releaseAt:Date.parse(date+'T07:00Z'),
  closeAt:Date.parse(date+'T20:00Z'),enabled:true};
});
const expiry=week.at(-1).closeAt+hour;
const common={environment,enabled:true,week,excludedChatIds};
const before=Date.parse('2026-12-20T21:00Z');
function fixture(badKey={}){
 let t=before,index=0,phase='draft',next=week[0].releaseAt;
 let timer={version:1,status:'armed',dueAt:t,retries:0};
 let queued=null,claimed=null,ticks=0;
 const now=()=>t,sent=[];
 const sql=async(query,args)=>{
  if(query.startsWith('select current_user'))return [{effective:'pine_teaser_test_login',
   session:'pine_teaser_test_login',database:'postgres',member:true,restricted:true,direct:false}];
  const op=query.match(/queue_test\.([a-z_]+)\(/)[1];
  const result=value=>[{value}],day=week[index];
  if(op==='timer_read')return result(timer);
  if(op==='timer_replace'){
   if(timer.version!==args[0])return result(false);
   timer=JSON.parse(args[1]);
   assert.equal(timer.version,args[0]+1);
   return result(true);
  }
  if(op==='next_calendar_wake'){
   assert.deepEqual(args,[testChatId,topicId]);
   return result(day?{roundId:day.roundId,revision:1,testChatId,topicId,dueAt:next,...badKey}:null);
  }
  assert.deepEqual(args.slice(0,4),[day.roundId,testChatId,topicId,day.revision]);
  if(op==='tick'){
   ticks++;
   assert.ok(t>=next && t<day.closeAt+hour);
   assert.equal(queued,null);
   // Closing and queuing the reveal are two distinct DB ticks.
   if(phase==='hinted'){phase='closed';return result(true);}
   const kind={draft:'start',open:'hint-1',closed:'reveal'}[phase];
   queued={id:'public-teaser:'+day.roundId+':1:'+kind,kind,body:day.roundId+' '+kind};
   return result(true);
  }
  if(op==='claim'){
   if(!queued||claimed)return result(null);
   claimed=args[4];return result(queued);
  }
  if(op==='ready'||op==='finish'){
   assert.equal(args[4],queued.id);assert.equal(args[5],claimed);
   if(op==='ready')return result(true);
   assert.equal(args[6],'sent');
   if(queued.kind==='start'){phase='open';next=day.releaseAt+6*hour;}
   else if(queued.kind==='hint-1'){phase='hinted';next=day.closeAt;}
   else {phase='draft';index++;next=week[index]?.releaseAt??null;}
   queued=claimed=null;return result(true);
  }
  assert.fail('Unexpected DB call '+op);
 };
 const db={environment,projectRef:'iiykbpyfgqnzuhapvubp',password:'fixture-only-password',
  ca:'-----BEGIN CERTIFICATE-----',excludedChatIds,
  postgresFactory:()=>({begin:fn=>fn({unsafe:sql}),end:async()=>{}})};
 const relay=createCalendarTrialRelay({conf:{...common,ingressDigest,workerDigest},db,now,
  projectUrl:'https://iiykbpyfgqnzuhapvubp.supabase.co'});
 const clock=createCalendarTrialClock({conf:{...common,nonce,operatorDigest},token,now,
  projectUrl:'https://gbmsovbnvokdqxvihyek.supabase.co',
  fetcher:(url,opts)=>relay(new Request(url,opts)),
  telegramFetch:async(url,opts)=>{
   assert.equal(url,'https://api.telegram.org/bot'+token+'/sendMessage');
   const body=JSON.parse(opts.body);
   assert.deepEqual(body,{chat_id:testChatId,message_thread_id:topicId,
    text:queued.body,disable_notification:true});
   sent.push([t,body.text]);
   return Response.json({ok:true,result:{chat:{id:testChatId},message_thread_id:topicId,message_id:sent.length}});
  }});
 const fire=instant=>{
  assert.ok(instant>=t);t=instant;
  return clock(new Request('https://fixture.invalid',{method:'POST',
   headers:{'x-pine-daily-operator-proof':operator},body:'{}'}));
 };
 return {fire,sent,get timer(){return timer;},get ticks(){return ticks;}};
}

const trial=fixture(),expected=[];
async function check(instant,dueAt){
 const r=await trial.fire(instant);
 assert.equal(r.status,200);
 const result=await r.json();
 assert.equal(result.ok,true,JSON.stringify(result));
 assert.equal(trial.timer.status,dueAt===null?'idle':'armed');
 assert.equal(trial.timer.dueAt,dueAt);
 assert.equal(trial.timer.retries,0);
 assert.deepEqual(trial.sent,expected);
}
await check(before,week[0].releaseAt);
assert.equal(trial.ticks,0);
for(const [i,day] of week.entries()){
 const hint=day.releaseAt+6*hour;
 for(const [time,kind,due] of [[day.releaseAt,'start',hint],[hint,'hint-1',day.closeAt],
  [day.closeAt,'reveal',week[i+1]?.releaseAt??null]]){
  await check(time-1,time);
  expected.push([time,day.roundId+' '+kind]);
  await check(time,due);
  const version=trial.timer.version;
  await check(time,due);
  assert.equal(trial.timer.version,version);
 }
}
assert.equal(trial.ticks,28);
assert.equal(trial.sent.length,21);
assert.equal((await trial.fire(expiry)).status,404);
assert.equal(trial.sent.length,21);
console.log('PASS weekly timer priming, 7 starts, 7 hints, 7 scheduled reveals, duplicate wakes, idle and expiry');

for(const badKey of [{revision:2},{roundId:'daily-2026-12-28'},{topicId:999},{testChatId:-1}]){
 const broken=fixture(badKey);
 const response=await broken.fire(week[0].releaseAt);
 assert.equal((await response.json()).status,'review');
 assert.equal(broken.timer.status,'review');
 await broken.fire(week[0].releaseAt+1000);
 assert.equal(broken.ticks,0);
 assert.deepEqual(broken.sent,[]);
}
console.log('PASS stale revision, unapproved date, wrong topic and wrong chat stop without dispatch');

const calendar=prepareTrialWeek(week);
for(const {roundId,releaseAt,closeAt} of week){
 const msg={chat:{id:testChatId},message_thread_id:topicId,date:releaseAt/1000,text:'My guess'};
 const expectedScope={roundId,revision:1,testChatId,topicId};
 assert.deepEqual(calendar.forGuess(msg,releaseAt).scope,expectedScope);
 assert.deepEqual(calendar.forGuess({...msg,date:closeAt/1000-1},closeAt-1).scope,expectedScope);
 for(const t of [releaseAt-1,closeAt,closeAt+hour-1,expiry]){
  assert.equal(calendar.forGuess(msg,t),null);
 }
 // Both receipt time and Telegram event time must belong to today's game.
 for(const bad of [{date:msg.date-86400},{date:msg.date-1},{date:msg.date+1},
  {date:undefined},{date:String(msg.date)},{date:msg.date+0.5},{chat:{id:-1}},
  {message_thread_id:999},{message_thread_id:undefined},{text:'  /start'},{text:null}]){
  assert.equal(calendar.forGuess({...msg,...bad},releaseAt),null);
 }
}
console.log('PASS guesses select the active test date only, rejecting late updates, commands, wrong destinations and invalid timestamps');

const first=week[0],eighth={...first,roundId:'daily-2026-12-28',
 releaseAt:first.releaseAt+7*24*hour,closeAt:first.closeAt+7*24*hour};
assert.equal(prepareTrialWeek([first]).until,first.closeAt+hour);
for(const malformed of [null,[],[...week,eighth],[first,eighth],[first,first],[week[1],first],
 [null],[{}],...[{enabled:false},{revision:0},{revision:1.5},{revision:2147483648},
  {releaseAt:NaN},{closeAt:first.releaseAt},{closeAt:first.closeAt+5*hour},
  {roundId:week[1].roundId},{topicId:999},{testChatId:-1},{answer:'private'}]
  .map(change=>[{...first,...change}])]){
 assert.throws(()=>prepareTrialWeek(malformed),/Invalid test week/);
}
console.log('PASS invalid, oversized, duplicate, reordered and out-of-window weeks rejected');
