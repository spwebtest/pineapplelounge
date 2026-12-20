import assert from 'node:assert/strict';
import {createLockOwner,parseLockRequest} from '../components/server/lock-in-owner.mjs';
import {lockOwnerStore} from '../components/server/lock-in-owner-edge.mjs';
const ownerId='11111111-1111-1111-1111-111111111111';
const preferences={revision:0,difficulty:'hard',byGame:{},indirect:true};
const sample={op:'preferences',preferences};
for (const difficulty of ['easy','medium','hard','expert','nightmare','random']){
 const p={op:'preferences',preferences:{...preferences,difficulty,byGame:{'lock-in-celebrity':difficulty}}};
 assert.deepEqual(parseLockRequest(p),p);
}
for(const bad of [{revision:-1},{revision:1.1},{byGame:[]},{byGame:{'lock-in-custom':'hard'}},
 {byGame:{'lock-in-movie':'impossible'}},{difficulty:'none'},{indirect:'true'},{op:'schedule'}])
 assert.throws(()=>parseLockRequest({...sample,preferences:{...preferences,...bad}}));
for(const bad of [{op:'pick',id:'../name'},{op:'bank',topic:1},{op:'pick',id:''},{op:'preferences',preferences:null},{...sample,main:true}])
 assert.throws(()=>parseLockRequest(bad));
const item={id:'movie-01',answer:'Example',game:'lock-in-movie',used:false};
const card={...item,aliases:[],indirect:['private'],direct:['other']};
let signedIn=false;
const calls=[];
const env={SUPABASE_URL:'https://iiykbpyfgqnzuhapvubp.supabase.co',SUPABASE_DB_URL:'postgres://postgres:test@db.invalid',
 PINE_TEASER_STAGE_DB_CA:'-----BEGIN CERTIFICATE----- fixture'};
const store=lockOwnerStore({getEnv:k=>env[k],postgresFactory:()=>({
 unsafe:async()=>[{credential:'fixture'}],end:async()=>{},
 begin:async fn=>fn({unsafe:async(q,params)=>{
  if(q.includes('current_user=session_user'))return [{ok:true}];
  calls.push({q,params});
  if(q.includes('catalogue()'))return [{value:{preferences,items:[card]}}];
  if(q.includes('pick('))return [{value:params[0]===item.id?card:null}];
  if(q.includes('save_preferences('))return [{value:{...preferences,revision:1}}];
  throw Error('Unexpected call');
 }})})});
const api=createLockOwner({ownerId,publishableKey:'fixture',execute:store,fetchImpl:async()=>Response.json({id:signedIn?ownerId:'22222222-2222-2222-2222-222222222222'})});
const run=async (body,origin='https://thepineapplelounge.co.uk')=>api(new Request('https://fixture.invalid',{method:'POST',
 headers:{'Content-Type':'application/json',origin,Authorization:'Bearer test'},body:JSON.stringify(body)}));
const pick={op:'pick',id:item.id};
for(const p of [{op:'bank'},sample,pick])assert.equal((await run(p)).status,403);
signedIn=true;
assert.equal((await run(pick,'https://invalid.test')).status,403);
assert.equal(calls.length,0);
const list=await run({op:'bank'});
assert.equal(list.headers.get('Cache-Control'),'no-store');
assert.deepEqual(await list.json(),{ok:true,preferences,items:[item]});
assert.deepEqual((await (await run(pick)).json()).card.indirect,card.indirect);
assert.equal((await run({...pick,id:'missing'})).status,400);
assert.equal((await (await run(sample)).json()).preferences.revision,1);
assert.deepEqual(calls.at(-1).params,[0,'hard',true,'{}']);
assert.ok(calls.every(c=>!c.q.includes('owner_schedule')&&!c.q.includes('owner_cancel')));
console.log('PASS private catalogue, single card, strict preferences and owner-only database actions');

const {readFile} = await import('node:fs/promises');
const script = await readFile(new URL('../bot-lock-bank.js', import.meta.url));
const {buildClues} = await import('data:text/javascript;base64,' + script.toString('base64'));
const clues = {indirect:Array.from({length:10},(_,i)=>'I'+i),direct:Array.from({length:6},(_,i)=>'D'+i)};
for(const indirect of [true,false]){
 const sequence = indirect ? clues.indirect : [...clues.indirect.slice(0,4),...clues.direct];
 ['easy','medium','hard','expert','nightmare'].forEach((level,i)=>{
  const plan = {level,clues:sequence.slice(4-i,10-i)};
  assert.deepEqual(buildClues(clues,level,indirect),plan);
  assert.deepEqual(buildClues(clues,'random',indirect,()=> (i+.5)/5),plan);
 });
}
assert.throws(()=>buildClues(clues,'unknown',true));
console.log('PASS both styles and every fixed and random level produce the expected ordered set of six');
