import assert from 'node:assert/strict';
import {createLockOwner,parseLockRequest} from '../components/server/lock-in-owner.mjs';
import {lockOwnerStore} from '../components/server/lock-in-owner-edge.mjs';

const ref={id:'movie-09',game:'lock-in-movie'};
const draft={...ref,difficulty:'nightmare',clues:['One','Two','Three','Four','Five','Six'],answer:"Owner's answer"};
const prepare={op:'manualPrepare',...draft};
const ticket='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const take={op:'manualTake',ticket};
const played={op:'manualPlayed',...ref};
const requests=[prepare,take,played];

for(const game of ['movie','celebrity','song','scotty','mystery-monday']){
 for(const difficulty of ['easy','medium','hard','expert','nightmare']){
  const p={...prepare,game:'lock-in-'+game,difficulty};
  assert.deepEqual(parseLockRequest(p),p);
 }
}
const edited=parseLockRequest({...prepare,answer:'  Long   film  ',clues:[' First   clue ',...draft.clues.slice(1)]});
assert.equal(edited.answer,'Long film');
assert.equal(edited.clues[0],'First clue');
assert.doesNotThrow(()=>parseLockRequest({...prepare,answer:'A'.repeat(120),clues:['B'.repeat(300),...draft.clues.slice(1)]}));
for(const invalid of [{difficulty:'random'},{difficulty:'Easy'},{answer:' /lock'},{answer:' ／bad'},
 {answer:'   '},{answer:'A'.repeat(121)},{answer:null},{clues:[]},{clues:draft.clues.slice(1)},
 {clues:['One','Two','Three','Four','Five','  ONE ']},{clues:['One','Two','Three','Four','Five','']},
 {clues:['B'.repeat(301),...draft.clues.slice(1)]},{clues:[null,...draft.clues.slice(1)]},
 {aliases:[]},{minutes:5},{roundId:'x'}])assert.throws(()=>parseLockRequest({...prepare,...invalid}));
for(const p of [prepare,played])for(const fields of [{id:''},{id:'../anything'},{id:12},{game:'lock-in-mystery-member'},
 {game:'lock-in-custom'},{game:'other'},{ticket}])assert.throws(()=>parseLockRequest({...p,...fields}));
for(const bad of ['unknown',null,'',ticket.slice(1),ticket+'x',[ticket]])assert.throws(()=>parseLockRequest({...take,ticket:bad}));
for(const p of requests)for(const extra of [{topic:806},{chat_id:123},{main:true},{date:'2027-01-01'}])
 assert.throws(()=>parseLockRequest({...p,...extra}));

const env={SUPABASE_URL:'https://iiykbpyfgqnzuhapvubp.supabase.co',SUPABASE_DB_URL:'postgres://postgres:test@db.invalid',
 PINE_TEASER_STAGE_DB_CA:'-----BEGIN CERTIFICATE----- fixture'};
const ownerId='11111111-1111-1111-1111-111111111111',calls=[];
let signedIn=false,roleOK=true,pending=null;
const used=new Set();
const store=lockOwnerStore({getEnv:k=>env[k],postgresFactory:opts=>({
 unsafe:async(q,params)=>{
  assert.equal(opts.username,'postgres');
  assert.equal(params,undefined);
  assert.ok(q.includes('vault.decrypted_secrets'));
  return [{credential:'fixture'}];
 },
 end:async()=>{},
 begin:async fn=>fn({unsafe:async(q,params,flags)=>{
  assert.equal(opts.username,'pine_lock_owner_login');
  if(q.includes('current_user=session_user'))return [{ok:roleOK}];
  calls.push({q,params});
  assert.equal(flags.prepare,false);
  assert.ok(!q.includes(ticket)&&!q.includes(draft.answer)&&!q.includes(ref.id));
  if(q.includes('pine_lock_bank_test.manual_prepare(')){
   if(params[0]!==ref.id||params[1]!==ref.game)throw Object.assign(Error('Private validation error'),{code:'22023'});
   pending={id:params[0],game:params[1],difficulty:params[2],clues:JSON.parse(params[3]),answer:params[4],extra:'private'};
   return [{value:ticket}];
  }
  if(q.includes('pine_lock_bank_test.manual_take(')){
   const value=params[0]===ticket?pending:null;
   if(value)pending=null;
   return [{value}];
  }
  if(q.includes('pine_lock_bank_test.manual_played(')){
   const valid=params[0]===ref.id&&params[1]===ref.game;
   if(valid)used.add(params[0]);
   return [{value:valid}];
  }
  throw Error('Unexpected database action');
 }})
})});
const api=createLockOwner({ownerId,publishableKey:'fixture',execute:store,fetchImpl:async()=>Response.json({
 id:signedIn?ownerId:'22222222-2222-2222-2222-222222222222'
})});
async function check(body,status,result={ok:false},origin='https://thepineapplelounge.co.uk',authorization='Bearer fixture'){
 const res=await api(new Request('https://fixture.invalid',{method:'POST',body:JSON.stringify(body),
  headers:{origin,authorization,'Content-Type':'application/json'}}));
 assert.equal(res.status,status);
 assert.equal(res.headers.get('cache-control'),'no-store');
 assert.deepEqual(await res.json(),result);
}
for(const body of requests)await check(body,403);
signedIn=true;
for(const body of requests){
 await check(body,401,undefined,undefined,'');
 await check(body,403,undefined,'https://foreign.invalid');
 await check({...body,unknown:true},400);
}
roleOK=false;
await check(prepare,503);
assert.equal(calls.length,0);
roleOK=true;
await check({...prepare,game:'lock-in-song'},400);
await check(prepare,200,{ok:true,ticket});
assert.deepEqual(calls.at(-1).params,[ref.id,ref.game,draft.difficulty,JSON.stringify(draft.clues),draft.answer]);
await check({...take,ticket:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'},400);
await check(take,200,{ok:true,round:draft});
assert.deepEqual(calls.at(-1).params,[ticket]);
await check(take,400);
assert.equal(used.size,0);
await check({...played,game:'lock-in-song'},400);
assert.equal(used.size,0);
for(let n=0;n<2;n++)await check(played,200,{ok:true,used:true});
assert.equal(used.size,1);
assert.deepEqual(calls.at(-1).params,[ref.id,ref.game]);
assert.ok(calls.every(({q})=>q.includes('pine_lock_bank_test.manual_')&&!q.includes('pine_lock_in_test')));
console.log('PASS owner-only manual handover, strict edits, single use, idempotent history and no bot bookings');
