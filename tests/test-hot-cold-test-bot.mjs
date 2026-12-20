// No external connections. Exercise the bot, relay, restricted driver, outbox
// and receipt validation against a synthetic DB, clock and Telegram transport.
import assert from 'node:assert/strict';
import {createHotColdTestBot} from '../components/server/hot-cold-test-bot.mjs';
import {createHotColdTestRelay} from '../components/server/hot-cold-test-relay.mjs';
import {deriveTrialRelayProof,trialRelayDigest} from '../components/server/private-teaser-trial-proof.mjs';

const token='never-a-real-bot-token-synthetic',operator='c'.repeat(64);
const ingressNonce='a'.repeat(64),workerNonce='b'.repeat(64);
const proof=n=>deriveTrialRelayProof(token,n,'public-topic');
const ingress=await proof(ingressNonce),worker=await proof(workerNonce);
const roundId='hot-cold-fixture',chat=-1003721235759,topic=806;
const config={environment:'isolated-test',roundId,enabled:true,opensAt:100000,deadline:200000,until:500000};
const base='https://gbmsovbnvokdqxvihyek.supabase.co',stage='https://iiykbpyfgqnzuhapvubp.supabase.co';
const relayConfig={...config,ingressDigest:await trialRelayDigest(ingress),workerDigest:await trialRelayDigest(worker)};
const botConfig={...config,ingressNonce,workerNonce,operatorDigest:await trialRelayDigest(operator)};

function fixture(mismatch=false){
 let t=config.opensAt,phase='starting',seq=1,memberChecks=0,connections=0;
 const calls=[],sent=[],events=new Set(),places=new Set();
 const queue=[{seq:1,kind:'start',body:'Guess a city'}];
 const now=()=>t;
 const sql=async(query,args)=>{
  if(query.startsWith('select current_user'))return [{effective:'pine_teaser_test_login',
    session:'pine_teaser_test_login',database:'postgres',member:true,restricted:true}];
  const op=query.match(/pine_hot_cold_test\.([a-z_]+)\(/)[1];
  assert.deepEqual(args.slice(0,3),[roundId,chat,topic]);
  calls.push(op);
  const row=queue[0],result=value=>[{value}];
  if(op==='claim_next'){
   if(!row||row.claim)return result(null);
   row.claim=args[3];
   return result({seq:row.seq,kind:row.kind,body:row.body});
  }
  if(op==='ready_send'||op==='finish_send'){
   assert.equal(args[3],row.seq);
   assert.equal(args[4],row.claim);
   if(op==='ready_send')return result(true);
   assert.equal(args[5],mismatch?'uncertain':'sent');
   if(row.kind==='start')phase=mismatch?'closed':'open';
   queue.shift();return result(true);
  }
  if(op==='accept_guess'){
   const [, , ,event,player,guess]=args;
   assert.equal(player,42);
   if(phase!=='open'||events.has(event)||places.has(guess))return result(false);
   events.add(event);places.add(guess);
   if(guess==='lisbon')phase='closed';
   queue.push({seq:++seq,kind:'feedback',body:guess==='lisbon'?'Found':'Warm'});
   return result(true);
  }
  if(op==='reveal_if_unsolved'){
   assert.ok(t>=config.deadline);
   if(phase!=='open')return result(false);
   phase='revealed';queue.push({seq:++seq,kind:'reveal',body:'Answer'});return result(true);
  }
  assert.fail('Unexpected DB operation');
 };
 const db={projectRef:'iiykbpyfgqnzuhapvubp',password:'fixture-only-password',ca:'-----BEGIN CERTIFICATE-----',
  postgresFactory:()=>{connections++;return {begin:fn=>fn({unsafe:sql}),end:async()=>{connections--;}}}};
 const relay=createHotColdTestRelay({config:relayConfig,db,projectUrl:stage,now});
 const bot=createHotColdTestBot({config:botConfig,token,projectUrl:base,now,aliases:['london','lisbon','paris'],
  fetcher:async(url,opts)=>{
   assert.equal(url,stage+'/functions/v1/pineapple-hot-cold-relay-test');
   assert.equal(opts.redirect,'error');
   return relay(new Request(url,opts));
  },
  telegramFetch:async(url,opts)=>{
   assert.equal(url,'https://api.telegram.org/bot'+token+'/sendMessage');
   assert.equal(opts.redirect,'error');
   const body=JSON.parse(opts.body);
   assert.deepEqual(body,{chat_id:chat,message_thread_id:topic,disable_notification:true,text:queue[0].body});
   sent.push(body.text);
   return Response.json({ok:true,result:{message_id:sent.length,chat:{id:chat},message_thread_id:mismatch?123:topic}});
  }});
 const member=async p=>{
  memberChecks++;
  assert.equal(p.chat_id,chat);
  return {user:{id:p.user_id,is_bot:false},status:p.user_id===42?'member':'left'};
 };
 return {
  calls,sent,advance:v=>{t=v;},get checks(){return memberChecks;},get connections(){return connections;},
  clock:(auth=operator,body='{}')=>bot.clock(new Request(base,{method:'POST',headers:{'x-pine-temperature-clock':auth},body})),
  direct:(auth,op,id=roundId)=>relay(new Request(stage,{method:'POST',headers:{'x-pine-temperature':auth},
   body:JSON.stringify({op,params:{roundId:id}})})),
  guess:(update_id,text,changes={},verifiedWebhook=true)=>bot.route({update_id,message:{
   chat:{id:chat,type:'supergroup'},message_thread_id:topic,date:Math.floor(t/1000),from:{id:42,is_bot:false},text,...changes}},
   {verifiedWebhook,member})
 };
}
const f=fixture();
for(const [key,op,id] of [[ingress,'claimNext'],[worker,'accept'],[worker,'deadline'],[worker,'startRound'],
 [worker,'revealRound'],[operator,'accept'],[worker,'claimNext','hot-cold-other']]){
 assert.equal((await f.direct(key,op,id)).status,404);
}
assert.equal((await f.clock(ingress)).status,404);
assert.equal((await f.clock(operator,'{"target":1}')).status,404);
assert.deepEqual(f.calls,[]);
assert.deepEqual(await (await f.clock()).json(),{ok:true,status:'sent',transport:'confirmed',messageId:1});
assert.equal((await (await f.clock()).json()).status,'idle');
for(const m of [{date:99},{date:101},{message_thread_id:123},{chat:{id:-1,type:'supergroup'}},
 {from:{id:42,is_bot:true}},{forward_origin:{}},{sender_chat:{}}]){
 assert.equal(await f.guess(1,'london',m),false);
}
assert.equal(await f.guess(1,'london',{},false),false);
for(const text of ['any chatter','/pinereveal','/pinehotcold'])assert.equal(await f.guess(1,text),false);
assert.equal(f.checks,0);
assert.equal(await f.guess(1,'london',{from:{id:99,is_bot:false}}),false);
assert.ok(!f.calls.includes('accept_guess'));
assert.equal(await f.guess(1,'  LoNDoN?! '),true);
assert.equal(await f.guess(1,'paris'),false);
assert.equal(await f.guess(2,'London'),false);
assert.equal(await f.guess(3,'Lisbon'),true);
assert.equal(await f.guess(4,'Paris'),false);
f.advance(config.deadline);
assert.equal((await (await f.clock()).json()).status,'idle');
assert.deepEqual(f.sent,['Guess a city','Warm','Found']);
assert.equal(f.connections,0);
const idle=fixture();
await idle.clock();idle.advance(config.deadline);
assert.equal(await idle.guess(1,'Lisbon'),false);
assert.equal((await idle.direct(ingress,'accept')).status,404);
assert.equal((await (await idle.clock()).json()).status,'sent');
assert.equal((await (await idle.clock()).json()).status,'idle');
idle.advance(config.until);
assert.equal((await idle.clock()).status,404);
assert.equal((await idle.direct(worker,'deadline')).status,404);
assert.deepEqual(idle.sent,['Guess a city','Answer']);
const uncertain=fixture(true);
assert.equal((await (await uncertain.clock()).json()).status,'uncertain');
assert.equal((await (await uncertain.clock()).json()).status,'idle');
assert.deepEqual(uncertain.sent,['Guess a city']);
console.log('PASS isolated Hot or Cold transport, proof boundaries, topic and member checks, deduplication, winner, deadline and ambiguous receipt');
