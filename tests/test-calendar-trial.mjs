import assert from 'node:assert/strict';
import {createCalendarTrialClock} from '../components/server/calendar-trial-clock.mjs';
import {createCalendarTrialRelay} from '../components/server/calendar-trial-relay.mjs';
import {deriveDailyRelayProofs} from '../components/server/daily-queue-live-adapter.mjs';
import {trialRelayDigest} from '../components/server/private-teaser-trial-proof.mjs';
const environment='isolated-test',nonce='a'.repeat(64),operator='b'.repeat(64),token='disposable-test-bot-placeholder';
const scope={roundId:'daily-2026-12-20',revision:1,testChatId:-1003721235759,topicId:806};
const {ingress,worker,ingressDigest,workerDigest}=await deriveDailyRelayProofs(token,nonce);
const conf={environment,enabled:true,scope,excludedChatIds:[-1],releaseAt:1000,closeAt:601000,until:841000,nonce,operatorDigest:await trialRelayDigest(operator)};
let t=100,scheduled=null,overlap=false,simulateFailure=false;
let timer={version:0,status:'idle',dueAt:null,retries:0},queued=null,phase='draft';
const now=()=>t;
const sql=async(query,args)=>{
 if(query.startsWith('select current_user'))return [{effective:'pine_teaser_test_login',session:'pine_teaser_test_login',database:'postgres',member:true,restricted:true,direct:false}];
 const op=query.match(/queue_test\.([a-z_]+)\(/)[1];
 const response=value=>[{value}];
 if(op==='timer_read')return response(timer);
 if(op==='timer_replace'){
  if(timer.version!==args[0])return response(false);
  timer=JSON.parse(args[1]);return response(true);
 }
 if(op==='next_calendar_wake')return response(scheduled===null?null:{...scope,dueAt:scheduled,revision:overlap?2:1});
 assert.deepEqual(args.slice(0,4),[scope.roundId,scope.testChatId,806,1]);
 if(op==='tick'){
  if(t<conf.releaseAt)return response(false);
  if(t>=conf.closeAt&&phase==='open'){phase='closed';return response(true);}
  const kind=phase==='draft'?'start':phase==='closed'?'reveal':'hint-1';
  queued={kind,id:'public-teaser:'+scope.roundId+':1:'+kind,body:'Fixture '+kind};
  return response(true);
 }
 if(op==='claim')return response(queued);
 if(op==='ready')return response(!!queued);
 if(op==='finish'){
  assert.equal(args[6],simulateFailure?'uncertain':'sent');
  if(queued.kind==='start'){phase='open';scheduled=301000;}
  else if(queued.kind==='hint-1')scheduled=601000;
  else {phase='revealed';scheduled=null;}
  queued=null;return response(true);
 }
 throw Error('Unknown operation');
};
const db={environment,projectRef:'iiykbpyfgqnzuhapvubp',password:'fixture-only-password',ca:'-----BEGIN CERTIFICATE-----',excludedChatIds:[-1],
 postgresFactory:()=>({begin:fn=>fn({unsafe:sql}),end:async()=>{}})};
const stage=createCalendarTrialRelay({conf:{environment,enabled:true,scope,until:conf.until,ingressDigest,workerDigest,excludedChatIds:[-1]},db,projectUrl:'https://iiykbpyfgqnzuhapvubp.supabase.co',now});
const sent=[];
const clock=createCalendarTrialClock({conf,projectUrl:'https://gbmsovbnvokdqxvihyek.supabase.co',token,now,
 fetcher:async(url,options)=>stage(new Request(url,options)),
 api:async(method,body)=>{
  assert.equal(method,'sendMessage');assert.equal(body.chat_id,scope.testChatId);assert.equal(body.message_thread_id,806);
  sent.push(body.text);
  return {message_id:sent.length,chat:{id:scope.testChatId},message_thread_id:806};
 }});
const fire=(proof=operator,body='{}')=>clock(new Request('https://fixture.invalid',{method:'POST',headers:{'x-pine-daily-operator-proof':proof},body}));
assert.equal((await fire('invalid')).status,404);
assert.equal((await fire(operator,'{"scope":1}')).status,400);
for(const [secret,op] of [[ingress,'read'],[operator,'replace'],[worker,'arbitrary']]){
 const r=await stage(new Request('https://fixture.invalid',{method:'POST',headers:{'x-calendar-clock':'v1','x-pine-daily-relay-proof':secret},body:JSON.stringify({op,params:{}})}));
 assert.equal(r.status,404);
}
assert.deepEqual(await (await fire()).json(),{ready:true});
scheduled=t=1000;timer={version:1,status:'armed',dueAt:900,retries:0};
for(const time of [1000,1000,299999,301000,301000,601000,601001]){
 t=time;const result=await (await fire()).json();
 assert.equal(result.ok,true);assert.notEqual(result.status,'review');
}
assert.deepEqual(sent,['Fixture start','Fixture hint-1','Fixture reveal']);assert.equal(timer.status,'idle');
timer={version:10,status:'armed',dueAt:t,retries:0};scheduled=t;overlap=true;
assert.equal((await (await fire()).json()).status,'review');assert.equal(sent.length,3);
t=conf.until;assert.equal((await fire()).status,404);
console.log('PASS remote trial clock with separate proofs, early and repeated wakes, timed hint, same-tick close and reveal, stale scope and expiry');

// A real transport error must reach the operator without disclosing the raw
// response or causing another send on a subsequent scheduler invocation.
t=conf.closeAt;phase='closed';scheduled=t;overlap=false;simulateFailure=true;
timer={version:40,status:'armed',dueAt:t,retries:0};
let attempts=0;
const guarded=createCalendarTrialClock({conf,projectUrl:'https://gbmsovbnvokdqxvihyek.supabase.co',token,now,
 fetcher:async (url,options)=>stage(new Request(url,options)),
 telegramFetch:async()=>{attempts++;return Response.json({ok:false,error_code:429,description:'private reason'},{status:429});}});
const check=async()=> (await guarded(new Request('https://fixture.invalid',{method:'POST',headers:{'x-pine-daily-operator-proof':operator},body:'{}'}))).json();
assert.deepEqual(await check(),{ok:false,status:'review',transport:'rejected_429'});
assert.deepEqual(await check(),{ok:false,status:'review',transport:'not_attempted'});
assert.equal(attempts,1);
console.log('PASS unconfirmed reveal triggers review, safe diagnostics, no automatic resend');
