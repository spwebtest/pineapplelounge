import assert from 'node:assert/strict';
import {createLockOwner,parseLockRequest} from '../components/server/lock-in-owner.mjs';
import {createScheduledLockBot} from '../components/server/lock-in-scheduled-bot.mjs';
import {createLockInTestRelay} from '../components/server/lock-in-test-relay.mjs';
import {deriveTrialRelayProof,trialRelayDigest} from '../components/server/private-teaser-trial-proof.mjs';
import {lockGames} from '../bot-lock-in-games.mjs';

const epoch=Date.parse('2027-06-01T06:00:00Z');
const request={op:'schedule',game:'lock-in-song',date:'2027-06-01',time:'08:00',minutes:5,answer:'  First   Test  ',
 clues:['One','Two','Three','Four','Five','Six'],aliases:['First   Test!']};
const plan=parseLockRequest(request,epoch);
assert.equal(plan.opensAt,epoch+3600000);
assert.equal(plan.answer,'First Test');
assert.deepEqual(plan.aliases,['First Test!']);
for(const game of Object.keys(lockGames)){
 const p={...request,game};
 if(game==='lock-in-mystery-member'){assert.throws(()=>parseLockRequest(p,epoch));p.consent=true;}
 assert.equal(parseLockRequest(p,epoch).game,game);
}
for(const invalid of [{game:'unknown'},{clues:['one']},{answer:' '},{date:'2027-06-01',time:'07:01'},
 {minutes:3},{main:true},{chat_id:123},{clues:Array(6).fill('duplicate')},{aliases:Array(13).fill('alt')},
 {date:'2027-03-28',time:'01:30'},{date:'2027-10-31',time:'01:30'}]){
 const target={...request,...invalid};
 assert.throws(()=>parseLockRequest(target,invalid.date&&invalid.time==='01:30'?Date.parse(target.date)-86400000:epoch));
}
const ownerId='11111111-1111-1111-1111-111111111111',credentials={ingressNonce:'a'.repeat(64),workerNonce:'b'.repeat(64),operatorDigest:await trialRelayDigest('c'.repeat(64))};
let allowed=ownerId,executions=0;
const api=createLockOwner({ownerId,publishableKey:'fixture',now:()=>epoch,fetchImpl:async()=>Response.json({id:allowed}),
 execute:async p=>{executions++;if(p.op==='cancel')throw Object.assign(Error(),{code:'23P01'});return [{game:p.game,answer:'PRIVATE',clues:['PRIVATE']}];}});
const owner=(body,origin='https://thepineapplelounge.co.uk',auth='Bearer test')=>api(new Request('https://fixture.invalid',{method:'POST',headers:{origin,Authorization:auth,'Content-Type':'application/json'},body:JSON.stringify(body)}));
assert.equal((await owner(request,'https://other.invalid')).status,403);
assert.equal((await owner(request,undefined,'')).status,401);
allowed='22222222-2222-2222-2222-222222222222';
assert.equal((await owner(request)).status,403);
allowed=ownerId;
assert.equal((await owner({...request,destination:'main'})).status,400);
assert.equal(executions,0);
const scheduled=await owner(request);assert.equal(scheduled.status,200);assert.ok(!(await scheduled.text()).includes('PRIVATE'));
assert.equal((await owner({op:'cancel',roundId:'lock-'+ownerId})).status,409);
console.log('PASS owner identity, consent, six clues, UK summer time, clock changes, aliases, schedule privacy and conflicts');

const token='offline-bot-fixture-no-real-token',ref='iiykbpyfgqnzuhapvubp';
const proof=nonce=>deriveTrialRelayProof(token,nonce,'public-topic');
const ingress=await proof(credentials.ingressNonce),worker=await proof(credentials.workerNonce);
const relayConfig={environment:'isolated-test',enabled:true,mode:'schedule',ingressDigest:await trialRelayDigest(ingress),workerDigest:await trialRelayDigest(worker)};
let active=null,now=plan.opensAt,attempts=[],pending=false;
const db={projectRef:ref,password:'fixture-for-local-tests',ca:'-----BEGIN CERTIFICATE----- fixture',postgresFactory:()=>({
 end:async()=>{},begin:async fn=>fn({unsafe:async(q,args)=>{
  if(q.startsWith('select current_user'))return [{effective:'pine_teaser_test_login',session:'pine_teaser_test_login',database:'postgres',member:true,restricted:true,direct:false}];
  if(q.includes('active_round()'))return [{active}];
  assert.equal(args[0],active.roundId);assert.equal(args[1],-1003721235759);assert.equal(args[2],806);
  const op=q.match(/pine_lock_in_test\.(\w+)\(/)[1];
  attempts.push(op);
  if(op==='submit'){assert.equal(args[5],1);assert.equal(args[7],'first test');return [{value:'locked'}];}
  if(op==='claim_next')return [{value:pending?{seq:1,kind:'clue',clue:1,body:'Fixture'}:null}];
  if(op==='finish_send'){assert.equal(args.at(-1),'sent');pending=false;}
  return [{value:true}];
 }})
})};
const relay=createLockInTestRelay({config:relayConfig,db,projectUrl:'https://'+ref+'.supabase.co',now:()=>now});
const relayCall=(op,roundId,auth=worker)=>relay(new Request('https://fixture.invalid',{method:'POST',headers:{'x-pine-lock-proof':auth},body:JSON.stringify({op,params:{},roundId})}));
assert.equal((await relayCall('discover',undefined,'bad')).status,404);
const sent=[],privateReplies=[];
let calls=0;
const bot=createScheduledLockBot({projectUrl:'https://gbmsovbnvokdqxvihyek.supabase.co',token,credentials,now:()=>now,
 fetcher:async(url,opts)=>{calls++;assert.ok(url.endsWith('/pineapple-lock-in-relay-test'));return relay(new Request(url,opts));},
 loadCover:async()=>null,telegramFetch:async(url,opts)=>{
  const msg=JSON.parse(opts.body);assert.equal(msg.chat_id,-1003721235759);assert.equal(msg.message_thread_id,806);sent.push(msg);
  return Response.json({ok:true,result:{message_id:10,chat:{id:msg.chat_id},message_thread_id:msg.message_thread_id}});
 }});
const clock=(auth='c'.repeat(64))=>bot.clock(new Request('https://fixture.invalid',{method:'POST',body:'{}',headers:{'x-pine-lock-clock':auth}}));
const route=(text,chat='private')=>bot.route({update_id:123,message:{chat:{type:chat,id:37},from:{id:37,is_bot:false},date:now/1000,text}},
 {verifiedWebhook:true,api:async(action,body)=>{
  if(action==='getChatMember')return {status:'member',user:{id:37,is_bot:false}};
  assert.equal(body.chat_id,37);privateReplies.push(body.text);
 }});
assert.equal((await clock('d'.repeat(64))).status,404);
assert.equal(await route('ordinary private chat'),false);
assert.equal(await route('/lock First Test','group'),false);assert.equal(calls,0);
assert.equal((await (await clock()).json()).status,'idle');assert.equal(sent.length,0);
active={game:'lock-in-song',roundId:'lock-'+ownerId,opensAt:now,stepMs:300000,closesAt:now+1800000,until:now+2100000};
assert.equal((await relayCall('tick','lock-different')).status,503);
assert.equal((await relayCall('tick',active.roundId,ingress)).status,404);
assert.equal((await relayCall('tick')).status,404);
assert.equal(attempts.length,0);
pending=true;assert.equal((await (await clock()).json()).status,'sent');
assert.match(sent[0].text,/Guess the Song/);assert.match(sent[0].text,/song title/);
assert.equal((await (await clock()).json()).status,'idle');assert.equal(sent.length,1);
assert.equal(await route('/lock First Test'),true);
assert.match(privateReplies[0],/locked on clue 1/);assert.equal(attempts.at(-1),'submit');
active=null;assert.equal(await route('/lock First Test'),false);
assert.equal((await (await clock()).json()).status,'idle');
assert.equal(sent.length,1);
console.log('PASS signed schedule discovery, idle queue, stale and cross-role guards, one send, private receipt and no post outside round');
