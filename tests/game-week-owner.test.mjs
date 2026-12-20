import assert from 'node:assert/strict';
import {createLockOwner,parseLockRequest} from '../components/server/lock-in-owner.mjs';
import {lockOwnerStore} from '../components/server/lock-in-owner-edge.mjs';
import {lockGames} from '../bot-lock-in-games.mjs';

// The last Sunday of March changes offset. Keep the approved wall clock
// constant across the seven days, including an optional partial week.
const now=Date.parse('2027-03-21T18:00:00Z');
const games=['lock-in-mystery-monday','lock-in-song','lock-in-scotty','lock-in-celebrity','lock-in-movie','showdown','box'];
const clues=['One','Two','Three','Four','Five','Six'];
const days=games.map((game,i)=>({id:'fixture-'+i,game,date:'2027-03-'+(22+i),time:'20:15',
 minutes:game==='showdown'?1:5,clues:i<5?clues:[]}));
const ids=days.map(d=>d.id);
const overview={op:'week'},load={op:'weekCards',ids},approve={op:'approveWeek',tone:'cheeky',days};
const slots=days.map(({id,game,date,minutes,clues},i)=>({
 id,game,opensAt:Date.parse(date+(i===6?'T19:15:00Z':'T20:15:00Z')),minutes,clues
}));
const parse=body=>parseLockRequest(body,now);
assert.deepEqual(parse(overview),overview);
assert.deepEqual(parse(load),load);
assert.deepEqual(parse({...load,ids:ids.slice(0,1)}),{op:'weekCards',ids:ids.slice(0,1)});
for(const tone of ['classic','friendly','cheeky'])
 assert.deepEqual(parse({...approve,tone}),{op:'approveWeek',tone,days:slots});
for(const selected of [[0],[6],[1,4,6]])assert.deepEqual(
 parse({...approve,days:selected.map(i=>days[i])}).days,selected.map(i=>slots[i]));
const oneDay=(fields,i=0)=>({...approve,days:[{...days[i],...fields}]});
assert.equal(parse(oneDay({clues:['  First   clue ',...clues.slice(1)]})).days[0].clues[0],'First clue');
for(const body of [overview,load,approve])for(const field of [{chat_id:123},{topic:806},{main:true},{roundId:'x'},{secret:'private'}])
 assert.throws(()=>parse({...body,...field}));
for(const invalid of [null,{},[],['x'],['../bad'],[null],['abc','abc'],[...ids,'other-id']])
 assert.throws(()=>parse({...load,ids:invalid}));
for(const invalid of [null,{},[],[null],[...days,days[0]],days.toReversed(),[days[0],days[0]],
 [days[0],{...days[1],id:days[0].id}],[days[0],{...days[1],date:'2027-03-30'}]])
 assert.throws(()=>parse({...approve,days:invalid}));
for(const invalid of [null,'','CHEEKY','raw',['classic']])assert.throws(()=>parse({...approve,tone:invalid}));
for(const invalid of [{date:'2027-03-23'},{date:'2027-03-15'},{date:'2027-06-21'},{date:'2027-02-31'},
 {time:'24:00'},{time:'8:00'},{minutes:'5'},{minutes:1},{aliases:[]},{answer:'forged'},{opensAt:1},{chat_id:123},
 {game:'lock-in-custom'},{game:'lock-in-mystery-member'},{game:'box'},{id:'bad/id'},{clues:[]},
 {clues:['one','two','three','four','five','  ONE  ']},{clues:['x'.repeat(301),...clues.slice(1)]}])
 assert.throws(()=>parse(oneDay(invalid)));
for(const i of [5,6]){
 assert.throws(()=>parse(oneDay({clues},i)));
 assert.throws(()=>parse(oneDay({options:['a','b']},i)));
 assert.throws(()=>parse(oneDay({minutes:i===5?5:1},i)));
}
assert.throws(()=>parseLockRequest(oneDay({}),slots[0].opensAt-119999));
assert.throws(()=>parse(oneDay({time:'01:30'},6)));
assert.throws(()=>parseLockRequest(oneDay({date:'2027-10-31',time:'01:30'},6),Date.parse('2027-10-27')));
console.log('PASS UK week, clock changes, optional days, slot order, six-clue edits and fixed weekend formats');

const env={SUPABASE_URL:'https://iiykbpyfgqnzuhapvubp.supabase.co',SUPABASE_DB_URL:'postgres://postgres:test@db.invalid',
 PINE_TEASER_STAGE_DB_CA:'-----BEGIN CERTIFICATE----- fixture'};
const ownerId='11111111-1111-1111-1111-111111111111';
const preferences={revision:3,difficulty:'hard',indirect:true,byGame:{'lock-in-movie':'expert'}};
const items=games.map((game,i)=>({id:ids[i],game,answer:'Example '+i,used:false}));
const cards=items.map(({id,game,answer},i)=>({id,game,answer,aliases:[],...(
 i<5?{indirect:[...clues,'Seven','Eight','Nine','Ten'],direct:clues}:
 {clues:i===6?clues:[],options:i===5?['A','B']:[]})}));
const rounds=slots.map(({game,opensAt,minutes},i)=>({
 game:i<5?game:'lock-in-custom',roundId:'lock-'+ownerId.slice(0,-1)+i,opensAt,closesAt:opensAt+minutes*360000,
 minutes,phase:'draft',published:0,kind:i<5?'lock':game,tone:'cheeky'
}));
const individual={...rounds[0],roundId:'lock-'+ownerId.slice(0,-1)+'7',tone:'friendly'};
delete individual.kind;
rounds.push(individual);
const blocked=rounds.map(({opensAt,closesAt})=>({opensAt,until:closesAt+300000}));
const hidden=row=>({...row,unrelated:'private'});
const listed=rounds.map(row=>({...hidden(row),answer:'private',aliases:['private'],clues:['private']}));
const data={preferences,items:items.map(hidden),rounds:listed,blocked:blocked.map(hidden)};
const expected={ok:true,preferences,items,rounds,blocked};
const calls=[];
let signedIn=false,roleOK=true,sqlError='',wrongRows=false;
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
  if(q.includes('current_user=session_user')){
   assert.ok(q.includes('pine_week_test')&&q.includes("'schedule'"));
   return [{ok:roleOK}];
  }
  calls.push({q,params});
  if(sqlError)throw Object.assign(Error('Private database diagnostic'),{code:sqlError});
  if(q.includes('pine_lock_in_test.owner_list()'))return [{rounds:listed}];
  if(q.includes('pine_week_test.overview()'))return [{value:data}];
  assert.equal(flags.prepare,false);
  assert.ok(!q.includes(ids[0])&&!q.includes('cheeky'));
  if(q.includes('pine_week_test.cards('))return [{value:(wrongRows?cards.toReversed():cards).map(hidden)}];
  if(q.includes('pine_week_test.approve('))return [{value:data}];
  if(q.includes('pine_week_test.schedule(')||q.includes('pine_lock_in_test.owner_schedule('))return [];
  throw Error('Unexpected database action');
 }})
})});
const api=createLockOwner({ownerId,publishableKey:'fixture',execute:store,now:()=>now,fetchImpl:async()=>Response.json({
 id:signedIn?ownerId:'22222222-2222-2222-2222-222222222222'
})});
async function check(body,status,result={ok:false},origin='https://thepineapplelounge.co.uk',authorization='Bearer fixture'){
 const res=await api(new Request('https://fixture.invalid',{method:'POST',body:JSON.stringify(body),
  headers:{origin,authorization,'Content-Type':'application/json'}}));
 assert.equal(res.status,status);
 assert.equal(res.headers.get('cache-control'),'no-store');
 assert.deepEqual(await res.json(),result);
}
for(const body of [overview,load,approve])await check(body,403);
signedIn=true;
for(const body of [overview,load,approve]){
 await check(body,401,undefined,undefined,'');
 await check(body,403,undefined,'https://foreign.invalid');
 await check({...body,topic:807},400);
}
roleOK=false;
await check(approve,503);
assert.equal(calls.length,0);
roleOK=true;
await check(overview,200,expected);
await check(load,200,{ok:true,cards});
assert.deepEqual(calls.at(-1).params,[JSON.stringify(ids)]);
assert.ok(calls.every(c=>!c.q.includes('approve(')));
wrongRows=true;
await check(load,503);
wrongRows=false;
await check(approve,200,expected);
assert.deepEqual(calls.at(-1).params,['cheeky',JSON.stringify(slots)]);
assert.equal(calls.filter(c=>c.q.includes('approve(')).length,1);
await check({op:'list'},200,{ok:true,rounds});
for(const [code,status] of [['23P01',409],['22023',400],['XX000',503]]){
 sqlError=code;
 await check(approve,status);
}
assert.ok(calls.every(c=>!c.q.includes('owner_schedule')&&!c.q.includes('owner_cancel')));
console.log('PASS owner-only read and approval, restricted login, parameter binding, response privacy, poll labels and conflicts');

sqlError='';
const single={op:'schedule',date:days[0].date,time:days[0].time,game:games[0],minutes:5,clues,
 answer:'Example',aliases:['Sample']};
for(const bad of [null,'','CHEEKY',false,{},['friendly']])await check({...single,tone:bad},400);
for(const extra of [{kind:'lock'},{topic:806},{consent:true},{game:'showdown'},{game:'box'},
 {game:'lock-in-mystery-member'},{game:'lock-in-mystery-member',consent:false}]){
 await check({...single,tone:'cheeky',...extra},400);
}
for(const game of Object.keys(lockGames)){
 const body={...single,game};
 if(game==='lock-in-mystery-member')body.consent=true;
 for(const tone of [undefined,'classic','friendly','cheeky']){
  const request=tone?{...body,tone}:body;
  assert.equal(parse(request).tone,tone);
  await check(request,200,{ok:true,rounds});
  const styled=tone==='friendly'||tone==='cheeky';
  const expectedArgs=[game,slots[0].opensAt,single.minutes,JSON.stringify(clues),single.answer,JSON.stringify(single.aliases)];
  if(styled)expectedArgs.push(tone);
  assert.ok(calls.at(-2).q.includes(styled?'pine_week_test.schedule(':'pine_lock_in_test.owner_schedule('));
  assert.deepEqual(calls.at(-2).params,expectedArgs);
  assert.ok(calls.at(-1).q.includes('pine_lock_in_test.owner_list()'));
 }
}
console.log('PASS all seven standalone game types, optional voice, classic route, consent and schedule labels');
