// End-to-end rehearsal against the disposable CI database. Telegram is a local stub.
import assert from 'node:assert/strict';
import postgres from 'postgres';
import {lockOwnerStore} from '../components/server/lock-in-owner-edge.mjs';
import {createLockOwner} from '../components/server/lock-in-owner.mjs';
import {createScheduledLockBot} from '../components/server/lock-in-scheduled-bot.mjs';
import {createLockInTestRelay} from '../components/server/lock-in-test-relay.mjs';
import {deriveTrialRelayProof,trialRelayDigest} from '../components/server/private-teaser-trial-proof.mjs';

assert.equal(process.env.GITHUB_ACTIONS,'true');
const local={host:'127.0.0.1',port:5432,database:'postgres',password:'disposable-test-only',ssl:false};
const sql=postgres({...local,username:'postgres'});
const ref='iiykbpyfgqnzuhapvubp',projectUrl='https://'+ref+'.supabase.co';
const ca='-----BEGIN CERTIFICATE----- fixture';
const games=['lock-in-mystery-monday','lock-in-song','lock-in-scotty','lock-in-celebrity','lock-in-movie','showdown','box'];
const ids=games.map((_,i)=>'ci-day-'+i);
const connect=opts=>postgres({...opts,...local});
const day=86400000, monday=Date.now()+(49-(new Date().getUTCDay()+6)%7)*day;
const ownerId='11111111-1111-1111-1111-111111111111';
const store=lockOwnerStore({
 getEnv:k=>({SUPABASE_URL:projectUrl,PINE_TEASER_STAGE_DB_CA:ca,SUPABASE_DB_URL:'postgres://postgres:fixture@localhost/postgres'})[k],
 postgresFactory:opts=>opts.username==='postgres'?{unsafe:async()=>[{credential:local.password}],end:async()=>{}}:connect(opts)
});
const owner=createLockOwner({ownerId,publishableKey:'fixture',execute:store,fetchImpl:async()=>Response.json({id:ownerId})});
function ownerRequest(payload){
 return owner(new Request('https://fixture.invalid',{method:'POST',body:JSON.stringify(payload),
  headers:{origin:'https://thepineapplelounge.co.uk','content-type':'application/json',authorization:'Bearer fixture'}}));
}
async function call(payload,status=200){
 const response=await ownerRequest(payload);
 assert.equal(response.status,status,payload.op+' got '+response.status);
 return response.json();
}
try {
 await sql.unsafe("alter role pine_lock_owner_login login password 'disposable-test-only'");
 for (const [i,game] of games.slice(0,5).entries()){
  await sql`insert into pine_lock_bank_test.cards values (${ids[i]},${game},${'Synthetic '+i},'{}',
   array['I1','I2','I3','I4','I5','I6','I7','I8','I9','I10'],array['D1','D2','D3','D4','D5','D6'])`;
 }
 await sql`insert into pine_week_test.extra values
  ('ci-day-5','showdown','Choose a side?','{}','{}',array['Alpha','Beta']),
  ('ci-day-6','box','Secret Object',array['Example Object'],array['One','Two','Three','Four','Five','Six'],'{}')`;
 const before=await call({op:'week'});
 assert.equal(before.items.filter(x=>ids.includes(x.id)&&!x.used).length,7);
 const {cards}=await call({op:'weekCards',ids});
 const days=cards.map((c,i)=>({id:c.id,game:c.game,date:new Date(monday+i*day).toISOString().slice(0,10),
  time:'20:30',minutes:i===5?1:5,clues:i<5?c.indirect.slice(2,8):[]}));
 const plan={op:'approveWeek',days,tone:'cheeky'};
 const [a,b]=await Promise.all([ownerRequest(plan),ownerRequest(plan)]);
 assert.deepEqual([a.status,b.status].sort(),[200,409]);
 const after=await (a.ok?a:b).json();
 assert.equal(after.items.filter(x=>ids.includes(x.id)&&x.used).length,7);
 assert.equal(after.rounds.filter(x=>x.kind&&x.tone==='cheeky').length,7);
 const getId=kind=>after.rounds.find(x=>x.kind===kind).roundId;
 const token='dummy-token-just-for-this-fixture';
 const clockProof='c'.repeat(64);
 const credentials={ingressNonce:'a'.repeat(64),workerNonce:'b'.repeat(64),operatorDigest:await trialRelayDigest(clockProof)};
 const digest=async nonce=>trialRelayDigest(await deriveTrialRelayProof(token,nonce,'public-topic'));
 const relay=createLockInTestRelay({projectUrl,db:{ca,projectRef:ref,password:local.password,postgresFactory:connect},
  config:{environment:'isolated-test',enabled:true,mode:'schedule',ingressDigest:await digest(credentials.ingressNonce),workerDigest:await digest(credentials.workerNonce)}});
 const sent=[],replies=[];
 const bot=createScheduledLockBot({token,credentials,projectUrl:'https://gbmsovbnvokdqxvihyek.supabase.co',
  loadCover:async()=>null,fetcher:(url,opts)=>relay(new Request(url,opts)),telegramFetch:async (url,opts)=>{
   const body=JSON.parse(opts.body);
   assert.equal(body.chat_id,-1003721235759);
   assert.equal(body.message_thread_id,806);
   sent.push(body);
   const poll=url.endsWith('/sendPoll')?{type:'regular',is_anonymous:true,allows_multiple_answers:false,options:body.options}:undefined;
   return Response.json({ok:true,result:{message_id:sent.length,chat:{id:body.chat_id},message_thread_id:806,poll}});
  }});
 const tick=async status=>{
  const result=await bot.clock(new Request('https://fixture.invalid',{method:'POST',body:'{}',headers:{'x-pine-lock-clock':clockProof}}));
  assert.equal((await result.json()).status,status);
 };
 const advance=async(kind,offset)=>{
  const start=Math.floor(Date.now()/60000)*60000-offset*60000;
  await sql`update pine_lock_in_test.rounds set opens_at=${start},closes_at=${start}::bigint+6*step_ms,
   until_at=${start}::bigint+6*step_ms+300000 where round_id=${getId(kind)}`;
 };
 await tick('idle');
 // Keep sufficient room in the first full-minute slot even on a slow runner.
 if(Date.now()%60000>40000)await new Promise(resolve=>setTimeout(resolve,61000-Date.now()%60000));
 await advance('showdown',0);
 await tick('sent');await tick('idle');
 assert.equal(sent.length,1);
 assert.equal(sent[0].options.length,2);
 assert.match(sent[0].question,/Showdown Saturday/);
 await advance('box',1);
 await tick('sent');
 assert.match(sent[1].text,/Mystery Box/);
 assert.doesNotMatch(sent[1].text,/Secret Object/);
 const locked=await bot.route({update_id:806110,message:{date:Math.floor(Date.now()/1000),from:{id:99,is_bot:false},
  chat:{id:99,type:'private'},text:'/lock eXamPle ObJect'}},{verifiedWebhook:true,api:async (method,payload)=>{
   if(method==='getChatMember')return {status:'member',user:{id:99,is_bot:false}};
   replies.push(payload.text);
  }});
 assert.ok(locked);
 assert.match(replies[0],/locked on clue 1/);
 assert.doesNotMatch(replies[0],/correct|Secret Object/);
 for(let clue=2;clue<=6;clue++){
  await advance('box',(clue-1)*5+1);await tick('sent');
 }
 await advance('box',31);await tick('sent');await tick('idle');
 assert.equal(sent.length,8);
 assert.match(sent.at(-1).text,/Secret Object/);
 assert.match(sent.at(-1).text,/1 winner on clue 1!/);
 console.log('PASS seven bookings, concurrent approval, real restricted SQL relay, one anonymous poll, private mixed-case alias and scored reveal');
} finally { await sql.end(); }
