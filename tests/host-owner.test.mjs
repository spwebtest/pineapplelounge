import assert from 'node:assert/strict';
import {createLockOwner,parseLockRequest} from '../components/server/lock-in-owner.mjs';
import {lockOwnerStore} from '../components/server/lock-in-owner-edge.mjs';
import {lockGames} from '../bot-lock-in-games.mjs';

const now=Date.parse('2027-03-21T08:00Z');
const parse=body=>parseLockRequest(body,now);
const games=['lock-in-mystery-monday','lock-in-song','lock-in-scotty','lock-in-celebrity','lock-in-movie','showdown','box'];
const clues=['A','B','C','D','E','F'];
const days=games.map((game,i)=>({id:'fixture-'+i,game,minutes:i===5?1:120,date:'2027-03-'+(22+i),
 time:i===5?'20:30':'08:00',clues:i<5?clues:[]}));
const week={op:'approveWeek',tone:'friendly',days};
const starts=parse(week).days;
for(const [i,slot] of starts.entries()){
 if(i===5)continue;
 const offset=i===6?-1:0;
 assert.equal(slot.opensAt,Date.parse(days[i].date+'T08:00:00Z')+offset*3600000);
 assert.equal(slot.opensAt+slot.minutes*360000,Date.parse(days[i].date+'T20:00:00Z')+offset*3600000);
 for(const time of ['07:59','08:01','20:30'])assert.throws(()=>parse({...week,days:[{...days[i],time}]}));
}
assert.throws(()=>parse({...week,days:[{...days[5],minutes:120,time:'08:00'}]}));
const single={op:'schedule',game:games[0],minutes:120,date:days[0].date,time:'08:00',clues,answer:'Blue',aliases:[]};
for(const game of Object.keys(lockGames)){
 const b={...single,game};
 if(game==='lock-in-mystery-member')b.consent=true;
 assert.equal(parse(b).opensAt,starts[0].opensAt);
 for(const time of ['07:59','08:01','20:30'])assert.throws(()=>parse({...b,time}));
}
assert.equal(parseLockRequest({...single,date:'2027-10-31'},Date.parse('2027-10-27')).opensAt,Date.parse('2027-10-31T08:00Z'));
console.log('PASS all-day individual and weekly London slots across both clock changes, with Saturday preserved');

const roundId='lock-12345678-abcd-4321-95ba-123456789abc';
const dashboard={op:'dashboard'},banter={op:'banter'};
const control={op:'control',roundId,action:'advance',published:2,version:3};
const lines={cheeky:{opening:['Ready?', 'Here we go!'],passed:['Another time.']},friendly:{joint:['Well played!']}};
const save={op:'saveBanter',revision:1,lines};
for(const body of [dashboard,banter,control,save]){
 assert.deepEqual(parse(body),body);
 for(const extra of [{topic:806},{chat_id:1},{destination:'main'},{override:true}]){
  assert.throws(()=>parse({...body,...extra}));
 }
}
for(const action of ['cancel','stop','pause','resume','advance'])assert.equal(parse({...control,action}).action,action);
for(const extra of [{action:'publish'},{roundId:'hot-1'},{roundId:'lock-'+'-'.repeat(36)},{roundId:null},
 {action:['pause']},{version:'1'},{version:-1},{version:2147483647},{published:1.5},{published:7},{published:-1}]){
 assert.throws(()=>parse({...control,...extra}));
}
for(const invalid of [null,[],{classic:{}},{friendly:null},{cheeky:[]},{friendly:{winner:[]}},
 {cheeky:{bad:[]}}, {friendly:{winner:['1','2','3','4','5','6']}},JSON.parse('{"__proto__":{}}'),
 ...[' ','abc\n','a\rb','a\tb','abc\u0000','a\u2028b','a\u2029b','\ud800','🍍'.repeat(101),123,null,{}].map(v=>({cheeky:{last:[v]}})),
 {cheeky:{last:['a',' a ']}}])assert.throws(()=>parse({...save,lines:invalid}));
for(const revision of [null,'0',-1,1.1,2147483647])assert.throws(()=>parse({...save,revision}));
assert.deepEqual(parse({...save,lines:{}}).lines,{});
assert.deepEqual(parse({...save,lines:{friendly:{missed:[' Hello! ']}}}).lines,{friendly:{missed:['Hello!']}});
console.log('PASS exact host action shapes, bounded revisions, distinct Unicode lines, reset and invalid characters');

const origin='https://thepineapplelounge.co.uk',ownerId=roundId.slice(5);
let allowed=false,roleOK=true,sqlError='',unsafeResult=false;
const calls=[];
const env={SUPABASE_URL:'https://iiykbpyfgqnzuhapvubp.supabase.co',SUPABASE_DB_URL:'postgres://postgres:test@db.invalid',
 PINE_TEASER_STAGE_DB_CA:'-----BEGIN CERTIFICATE----- fixture'};
const base={roundId,game:games[1],kind:'lock',tone:'cheeky',phase:'open',opensAt:starts[1].opensAt,
 closesAt:starts[1].opensAt+43200000,minutes:120,published:2,players:8,locks:2,correct:1,passes:7,
 nextAt:starts[1].opensAt+14400000,version:3,actions:['pause','advance','stop']};
const rounds=[base,...['teaser','hot'].map(kind=>({...base,kind,game:kind,roundId:kind+'-demo',tone:'classic',
 minutes:0,published:7,nextAt:null,actions:[]}))];
const overview={preferences:{revision:0,difficulty:'hard',byGame:{},indirect:true},items:[],rounds:[],blocked:[]};
let customLines=lines;
const store=lockOwnerStore({getEnv:k=>env[k],postgresFactory:opts=>({
 end:async()=>{},
 unsafe:async(q,args)=>{
  assert.equal(opts.username,'postgres');
  assert.ok(q.includes('vault.decrypted_secrets'));
  assert.equal(args,undefined);
  return [{credential:'fixture'}];
 },
 begin:async fn=>fn({unsafe:async(q,args,flags)=>{
  assert.equal(opts.username,'pine_lock_owner_login');
  if(q.includes('current_user=session_user')){
   assert.ok(q.includes("'pine_host_test'::regnamespace")&&q.includes("'save_banter'"));
   return [{ok:roleOK}];
  }
  calls.push({q,args});
  if(sqlError)throw Object.assign(Error('sensitive'),{code:sqlError});
  if(args){
   assert.equal(flags.prepare,false);
   assert.ok(!q.includes('cheeky')&&!q.includes('advance')&&!q.includes(roundId));
  }
  if(q.includes('pine_host_test.dashboard(')||q.includes('pine_host_test.control(')){
   const projected=rounds.map(r=>({...r,answer:'private',guesses:['private'],chat:1,playerId:100}));
   if(unsafeResult)projected[1].actions=['resume'];
   return [{value:{rounds:projected,credentials:'private'}}];
  }
  if(q.includes('pine_week_test.overview(')||q.includes('pine_week_test.approve(')){
   if(!args)assert.ok(q.includes('pine_host_test.banter()'));
   return [{value:{...overview,customLines}}];
  }
  if(q.includes('pine_host_test.banter('))return [{value:{revision:1,lines,secret:'private'}}];
  if(q.includes('pine_host_test.save_banter('))return [{value:{revision:args[0]+1,lines:JSON.parse(args[1])}}];
  if(q.includes('pine_lock_in_test.owner_list()'))return [{rounds:[{...base,phase:'held',control:'paused'}]}];
  throw Error('Unexpected operation');
 }})
})});
const api=createLockOwner({ownerId,publishableKey:'fixture',execute:store,now:()=>now,fetchImpl:async()=>Response.json({
 id:allowed?ownerId:'99999999-9999-9999-9999-999999999999'
})});
async function check(body,status,result={ok:false},headers={}){
 const raw=JSON.stringify(body);
 const res=await api(new Request('https://fixture.invalid',{method:'POST',body:raw,
  headers:{origin,authorization:'Bearer fixture','content-type':'application/json','content-length':String(Buffer.byteLength(raw)),...headers}}));
 assert.equal(res.status,status);
 assert.equal(res.headers.get('cache-control'),'no-store');
 assert.deepEqual(await res.json(),result);
}
for(const body of [dashboard,control,banter,save]){
 await check(body,403);
 await check(body,403,undefined,{origin:'https://foreign.invalid'});
 await check(body,401,undefined,{authorization:''});
}
allowed=true;
roleOK=false;
await check(dashboard,503);
roleOK=true;
await check({...control,action:'post'},400);
assert.equal(calls.length,0);
await check(dashboard,200,{ok:true,rounds});
await check(control,200,{ok:true,rounds});
assert.deepEqual(calls.at(-1).args,[roundId,'advance',2,3]);
await check(banter,200,{ok:true,revision:1,lines});
await check(save,200,{ok:true,revision:2,lines});
assert.deepEqual(calls.at(-1).args,[1,JSON.stringify(lines)]);
await check({op:'week'},200,{ok:true,...overview,customLines:lines});
await check(week,200,{ok:true,...overview});
customLines={};
await check({op:'week'},200,{ok:true,...overview});
customLines={friendly:{winner:['blocked\ntext']}};
await check({op:'week'},503);
const stages=['opening','halfway','last','locked','passed','finalPass','reveal','winner','joint','none','missed','showdown'];
const all=Object.fromEntries(stages.map(stage=>[stage,[1,2,3,4,5].map(i=>'🍍'.repeat(99)+i)]));
const full={cheeky:all,friendly:all};
assert.ok(Buffer.byteLength(JSON.stringify(full))>24576);
await check({...save,lines:full},200,{ok:true,revision:2,lines:full});
const {game,opensAt,closesAt,minutes,published,kind,tone}=base;
await check({op:'list'},200,{ok:true,rounds:[{game,roundId,opensAt,closesAt,minutes,published,kind,tone,phase:'held',control:'paused'}]});
unsafeResult=true;
await check(dashboard,503);
for(const [code,status] of [['23P01',409],['22023',400],['XX000',503]]){
 sqlError=code;
 await check(save,status);
 await check(control,status);
}
console.log('PASS owner checks, aggregate-only projection, parameter binding, read-only activities, complete emoji library and stale controls');
