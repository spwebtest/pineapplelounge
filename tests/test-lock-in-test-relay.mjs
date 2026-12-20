import assert from 'node:assert/strict';
import {createLockInTestRelay} from '../components/server/lock-in-test-relay.mjs';
import {trialRelayDigest} from '../components/server/private-teaser-trial-proof.mjs';

const projectRef='iiykbpyfgqnzuhapvubp',projectUrl='https://'+projectRef+'.supabase.co';
const ingress='a'.repeat(64),worker='b'.repeat(64),roundId='lock-fixture';
const config={environment:'isolated-test',enabled:true,opensAt:1000,stepMs:60000,closesAt:361000,until:661000,
 roundId,ingressDigest:await trialRelayDigest(ingress),workerDigest:await trialRelayDigest(worker)};
let t=500,opened=0,closed=0,direct=false,fakeValue=false;
const calls=[];
const db={projectRef,ca:'-----BEGIN CERTIFICATE----- fixture',password:'synthetic-password',
 postgresFactory:opts=>{
  opened++;
  assert.equal(opts.host,'db.'+projectRef+'.supabase.co');
  assert.equal(opts.username,'pine_teaser_test_login');
  assert.equal(opts.ssl.rejectUnauthorized,true);
  assert.equal(opts.max,1);
  return {end:async()=>{closed++;},begin:fn=>fn({unsafe:async(query,args)=>{
   if(query.startsWith('select current_user'))return [{effective:opts.username,session:opts.username,
    member:true,restricted:true,database:'postgres',direct}];
   assert.deepEqual(args.slice(0,3),[roundId,-1003721235759,806]);
   calls.push([query,args]);return [{value:fakeValue}];
  }})};
 }};
const options={config,db,projectUrl,now:()=>t};
for(const bad of [{roundId:'wrong'},{enabled:false},{stepMs:0},{until:661001},{closesAt:360999},{workerDigest:config.ingressDigest}]){
 assert.throws(()=>createLockInTestRelay({...options,config:{...config,...bad}}));
}
assert.throws(()=>createLockInTestRelay({...options,projectUrl:'https://example.invalid'}));
const handler=createLockInTestRelay(options);
const post=(proof,op,params={},extra={})=>handler(new Request('https://fixture.invalid',{
 method:'POST',headers:{'x-pine-lock-proof':proof},body:JSON.stringify({op,params,...extra})}));
async function success(proof,op,params,result){
 fakeValue=result;
 const r=await post(proof,op,params);
 assert.equal(r.status,200);
 assert.equal(r.headers.get('cache-control'),'no-store');
 assert.deepEqual(await r.json(),{ok:true,value:result});
}
async function denied(...args){
 const n=opened,r=await post(...args);
 assert.equal(r.status,404);assert.equal(await r.text(),'');assert.equal(opened,n);
}
const guess={clue:1,playerId:13,eventId:'telegram:123',sentAt:1000,guess:"O'Brien"};
const claim='00000000-0000-4000-8000-000000000001';
await denied(ingress,'submit',guess);
await success(worker,'tick',{},false);
await success(worker,'claimNext',{claim},null);
await denied(worker,'readySend',{claim,seq:2});
t=config.opensAt;
for(const op of ['claimNext','readySend','finishSend','tick'])await denied(ingress,op);
await denied(worker,'submit',guess);
await denied('bad','tick');
await denied(worker,'tick',{roundId:'test'});
await denied(worker,'tick',{}, {chat_id:1});
await denied(worker,'tick',[]);
await denied(worker,'toString');
await denied(worker,'claimNext',{claim:'wrong'});
await denied(worker,'readySend',{claim,seq:0});
await denied(worker,'finishSend',{claim,seq:2,outcome:'retry'});
for(const bad of [{playerId:0},{chat_id:1},{roundId},{guess:'   '},{guess:'x'.repeat(257)},{clue:0},{clue:7},{eventId:'user:12'},{sentAt:-1}]){
 await denied(ingress,'submit',{...guess,...bad});
}
await success(ingress,'submit',guess,'locked');
assert.ok(!calls.at(-1)[0].includes(guess.guess));
assert.deepEqual(calls.at(-1)[1].slice(3),[guess.eventId,13,1,1000,guess.guess]);
await success(ingress,'submit',{...guess,guess:null},'passed');
assert.equal(calls.at(-1)[1].at(-1),null);
for(const code of ['already','stale','ignored'])await success(ingress,'submit',guess,code);
await success(worker,'claimNext',{claim},{seq:2,clue:1,kind:'clue',body:'Synthetic clue'});
await success(worker,'readySend',{claim,seq:2},true);
assert.deepEqual(calls.at(-1)[1].slice(3),[2,claim]);
await success(worker,'finishSend',{claim,seq:2,outcome:'sent'},true);
assert.deepEqual(calls.at(-1)[1].slice(3),[2,claim,'sent']);
fakeValue='unexpected private content';
const unsafe=await post(ingress,'submit',guess);
assert.equal(unsafe.status,503);assert.equal(await unsafe.text(),'');
const n=calls.length;direct=true;
assert.equal((await post(worker,'tick')).status,503);
assert.equal(calls.length,n);direct=false;
t=config.closesAt;
await denied(ingress,'submit',guess);
await success(worker,'tick',{},true);
await success(worker,'claimNext',{claim},{seq:7,clue:0,kind:'reveal',body:'Synthetic reveal'});
await success(worker,'finishSend',{claim,seq:7,outcome:'uncertain'},true);
t=config.until;
await denied(worker,'tick');
await denied(worker,'claimNext',{claim});
assert.equal(opened,closed);
console.log('PASS restricted Lock In relay, proof separation, preflight, private submissions, null passes, claims, deadline and expiry');
