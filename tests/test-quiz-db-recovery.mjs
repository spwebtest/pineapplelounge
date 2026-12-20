import assert from 'node:assert/strict';
import {createDbQuizFixture,fixtureSql,quizSetup} from './fixtures/quiz-db-store.mjs';
import {createTestTelegramMembership,createTestTelegramWebhook} from '../components/server/telegram-test-gateway.mjs';
let now=1000;
const testGroupId='-12345',secret='fictional_secret_abcdefghijklmnopqrstuvwxyz',botId=999;
const verifyTestMember=createTestTelegramMembership({environment:'isolated-test',testGroupId,forbiddenGroupIds:['-99999'],botId,callBot:async (method,{chat_id,user_id})=>{assert.equal(method,'getChatMember');assert.equal(chat_id,testGroupId);return {ok:true,result:{user:{id:user_id,is_bot:user_id===botId},status:user_id===botId?'administrator':[101,102,103].includes(user_id)?'member':'left'}}}});
const config={environment:'isolated-test',presetId:'quick-fire',testGroupId:'-12345',
 rounds:[{id:'r1',clues:['Fruit'],answer:'pear',variants:['pears']},{id:'r2',clues:['Colour'],answer:'blue'}],
 roster:[{playerId:'101',alias:'Pine Star'},{playerId:'102',alias:'Pine Rocket'},{playerId:'103',alias:'Pine Comet'}],
 verifyHost:p=>p==='fixture-host',verifyTestMember,serverNow:()=>now};
const id='00000000-0000-0000-0000-000000000111',hash=quizSetup(config).hash;
const scope="'"+id+"'::uuid,'"+hash+"'";
await fixtureSql("insert into pine_quiz_fixture.sessions(session_id,setup_hash) values ("+scope+");");
const worker=sql=>fixtureSql('set role pine_quiz_fixture_worker; '+sql);
for(const role of ['pine_quiz_fixture_host','pine_quiz_fixture_anon']){
 await assert.rejects(fixtureSql('set role '+role+'; select pine_quiz_fixture.load_checkpoint('+scope+');'),/permission denied/);
 await assert.rejects(fixtureSql('set role '+role+'; select pine_quiz_fixture.commit_checkpoint('+scope+",0,'{}'::jsonb);"),/permission denied/);
}
await assert.rejects(worker('select * from pine_quiz_fixture.sessions;'),/permission denied/);
await assert.rejects(worker("update pine_quiz_fixture.sessions set revision=99;"),/permission denied/);
let conflicts=0;
const make=opts=>createDbQuizFixture({id,config,onConflict:()=>conflicts++,...opts});
let a=make(),b=make();
const host=(w,action,roundId,mode)=>w.hostAction('fixture-host',{action,roundId,mode});
const gateway=w=>createTestTelegramWebhook({environment:'isolated-test',secret,intake:w.intake});
const guess=async(w,event,player,round,answer)=>{
 const response=await gateway(w)({method:'POST',secretHeader:secret,contentType:'application/json',body:JSON.stringify({update_id:event,message:{from:{id:player,is_bot:false},chat:{id:player,type:'private'},text:'/guess '+round+' '+answer}})});
 assert.equal(response.status,200);
 assert.equal(response.replyIntent.chat_id,player);
 return response.replyIntent;
};
await assert.rejects(a.hostAction('intruder',{action:'start'}),/Host access denied/);
await host(a,'start');
const invalidBefore=await host(a,'view');
assert.deepEqual(await gateway(a)({method:'POST',secretHeader:'incorrect_secret_abcdefghijklmnopqrstuvwxyz',contentType:'application/json',body:JSON.stringify({update_id:1,message:{from:{id:101,is_bot:false},chat:{id:101,type:'private'},text:'/guess r1 pear'}})}),{status:403});
assert.deepEqual((await host(a,'view')).counts,invalidBefore.counts);
function barrier(n){
 let arrived=0,release;
 const ready=new Promise(r=>release=r);
 return async({attempt})=>{if(attempt!==0)return;if(++arrived===n)release();await ready};
}
now=1001;
let sync=barrier(2);a=make({beforeCommit:sync});b=make({beforeCommit:sync});
const replies=await Promise.all([guess(a,1,101,'r1','pears'),guess(b,2,102,'r1','PRIVATE_WRONG_TEXT_291')]);
assert.equal(replies[0].text,replies[1].text);assert.ok(conflicts>=1,'expected real database write conflict');
a=make();assert.equal((await host(a,'view')).counts.answered,2);
assert.equal((await host(a,'view')).counts.correct,1);
sync=barrier(2);a=make({beforeCommit:sync});b=make({beforeCommit:sync});
const retry=await Promise.all([guess(a,3,103,'r1','pear'),guess(b,3,103,'r1','pear')]);
assert.deepEqual(retry[0],retry[1]);assert.ok(conflicts>=2);
a=make();assert.equal((await host(a,'view')).counts.answered,3);
assert.equal((await host(a,'view')).scores.individual.rows.length,0);
const saved=JSON.parse(await worker('select pine_quiz_fixture.load_checkpoint('+scope+');'));
assert.equal(saved.checkpoint.entries.filter(e=>e.kind==='accepted').length,3);
assert.ok(!JSON.stringify(saved).includes('PRIVATE_WRONG_TEXT_291'));assert.ok(!JSON.stringify(saved).includes('pear'));
const valid=JSON.stringify(saved.checkpoint);
const sqlJson=j=>"convert_from(decode('"+Buffer.from(j).toString('hex')+"','hex'),'UTF8')::jsonb";
assert.equal(await worker('select pine_quiz_fixture.commit_checkpoint('+scope+','+(saved.revision-1)+','+sqlJson(valid)+');'),'');
const malicious=structuredClone(saved.checkpoint);malicious.entries[1].guess='raw-private-text';
await assert.rejects(worker('select pine_quiz_fixture.commit_checkpoint('+scope+','+saved.revision+','+sqlJson(JSON.stringify(malicious))+');'),/invalid checkpoint/);
const duplicate=structuredClone(saved.checkpoint);duplicate.entries.push(duplicate.entries.at(-1));
await assert.rejects(worker('select pine_quiz_fixture.commit_checkpoint('+scope+','+saved.revision+','+sqlJson(JSON.stringify(duplicate))+');'),/invalid checkpoint/);
// Transaction rollback keeps the previous revision intact.
await worker('begin; select pine_quiz_fixture.commit_checkpoint('+scope+','+saved.revision+','+sqlJson(valid)+'); rollback;');
assert.equal(JSON.parse(await worker('select pine_quiz_fixture.load_checkpoint('+scope+');')).revision,saved.revision);
now=31000;a=make();assert.equal((await a.publicView()).quiz.round.phase,'closed');
now=500;b=make();assert.equal((await b.publicView()).quiz.round.phase,'closed');
await host(a,'reveal','r1');await host(a,'advance','r1');
assert.match((await guess(b,1,101,'r2','blue')).text,/could not be recorded/);
now=32000;await guess(b,4,101,'r2','blue');
await host(a,'close','r2');await host(b,'reveal','r2');await host(a,'advance','r2');
assert.equal((await make().publicView()).published,null);
await host(b,'publish-results',undefined,'individual');
const final=await make().publicView();
assert.deepEqual(final.published.results.rows.map(r=>[r.alias,r.points]),[['Pine Star',4],['Pine Comet',2],['Pine Rocket',0]]);
await assert.rejects(createDbQuizFixture({id,config:{...config,presetId:'classic'}}).publicView(),/session or setup not found/);
assert.ok(conflicts>=2);
console.log('PASS: PostgreSQL checkpoint CAS, concurrent distinct and duplicate guesses, stale-write/rollback denial, private roles/payload, restart, deadline and final scores; conflicts='+conflicts);
