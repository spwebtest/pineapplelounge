import assert from 'node:assert/strict';
import {createSharedBotTestTransport} from '../components/server/shared-bot-test-transport.mjs';
import {createSharedTeaserTestConnection} from '../components/server/shared-teaser-test-connection.mjs';
import {createTeaserFixtureStore} from './fixtures/daily-teaser-store.mjs';
import {createTeaserReplyWorker} from './fixtures/daily-teaser-reply-worker.mjs';
import {createDailyTeaserRunner} from '../components/server/daily-teaser-runner.mjs';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const date='2026-12-19',testGroupId='-123',mainGroupId='-456',botId=999,expectedWebhookUrl='https://example.invalid/functions/v1/existing-bot';
const token='999:synthetic_test_only_token_abcdef';
const calls=[];
let webhook=expectedWebhookUrl,actualBotId=botId,activeMember=true,botAdmin=true,sendOutcome='sent',membershipFailure=false,dispatch=true,beforeLookup=null;
const response=(status,data)=>({status,json:async()=>data});
const fetchImpl=async(url,opts)=>{
 assert.ok(url.startsWith('https://api.telegram.org/bot'+token+'/'));assert.equal(opts.redirect,'error');
 const method=url.split('/').at(-1),body=JSON.parse(opts.body);calls.push({method,body});
 if(method==='getMe')return response(200,{ok:true,result:{id:actualBotId,is_bot:true}});
 if(method==='getWebhookInfo')return response(200,{ok:true,result:{url:webhook,pending_update_count:4}});
 if(method==='getChat'){assert.equal(body.chat_id,testGroupId);return response(200,{ok:true,result:{id:Number(testGroupId),type:'supergroup'}});}
 if(method==='getChatMember'){
  assert.equal(body.chat_id,testGroupId);assert.ok([botId,101,102].includes(body.user_id));
  if(membershipFailure)throw Error('synthetic unavailable');
  if(beforeLookup)await beforeLookup(body);
  return response(200,{ok:true,result:{user:{id:body.user_id,is_bot:body.user_id===botId},status:body.user_id===botId?(botAdmin?'administrator':'member'):(activeMember?'member':'left')}});
 }
 assert.equal(method,'sendMessage');assert.ok([101,102].includes(body.chat_id));assert.deepEqual(Object.keys(body).sort(),['chat_id','text']);
 if(sendOutcome==='retry')return response(429,{ok:false,error_code:429,parameters:{retry_after:2}});
 if(sendOutcome==='permanent')return response(403,{ok:false,error_code:403});
 if(sendOutcome==='timeout')throw Error('synthetic unknown delivery');
 if(sendOutcome==='wrong-chat')return response(200,{ok:true,result:{chat:{id:mainGroupId,type:'supergroup'},message_id:1}});
 return response(200,{ok:true,result:{chat:{id:body.chat_id,type:'private'},message_id:1}});
};
const config={environment:'isolated-test',botId,token,testGroupId,excludedGroupIds:[mainGroupId],allowedPrivateIds:[101,102],expectedWebhookUrl,fetchImpl};
const intent={method:'sendMessage',chat_id:101,text:'Your guess is recorded. Watch for the host’s reveal.'};
const guard={canDispatch:()=>dispatch};
for(const bad of [{environment:'production'},{excludedGroupIds:[testGroupId]},{allowedPrivateIds:[-123]},{botId:998},{expectedWebhookUrl:'http://example.invalid'}])assert.throws(()=>createSharedBotTestTransport({...config,...bad}));
const transport=createSharedBotTestTransport({...config,enablePrivateSends:true});
assert.equal((await transport.sendPrivate(intent,guard)).status,'rejected-permanent');assert.equal(calls.length,0);
webhook='https://example.invalid/other';assert.equal((await transport.preflight()).reason,'existing-webhook-mismatch');
webhook=expectedWebhookUrl;actualBotId=998;assert.equal((await transport.preflight()).reason,'bot-identity');
actualBotId=botId;botAdmin=false;assert.equal((await transport.preflight()).reason,'bot-not-admin');botAdmin=true;
activeMember=false;assert.equal((await transport.preflight()).reason,'test-recipient-not-member');activeMember=true;
assert.equal((await transport.preflight()).ready,true);
const off=createSharedBotTestTransport(config);assert.equal((await off.preflight()).ready,true);
assert.equal((await off.sendPrivate(intent,guard)).status,'rejected-permanent');
const sends=()=>calls.filter(c=>c.method==='sendMessage').length;
const startCount=sends();
for(const bad of [{...intent,chat_id:-123},{...intent,chat_id:103},{...intent,text:'secret answer'},{...intent,message_thread_id:5}])
 assert.equal((await transport.sendPrivate(bad,guard)).status,'rejected-permanent');
assert.equal((await transport.sendPrivate(intent)).status,'rejected-permanent');
dispatch=false;assert.equal((await transport.sendPrivate(intent,guard)).status,'rejected-permanent');dispatch=true;
assert.equal(sends(),startCount);
activeMember=false;assert.equal((await transport.sendPrivate(intent,guard)).status,'rejected-permanent');activeMember=true;
membershipFailure=true;assert.equal((await transport.sendPrivate(intent,guard)).status,'rejected-retry');membershipFailure=false;
for(const [value,status] of [['retry','rejected-retry'],['permanent','rejected-permanent'],['timeout','uncertain'],['wrong-chat','uncertain'],['sent','sent']]){
 sendOutcome=value;assert.equal((await transport.sendPrivate(intent,guard)).status,status);
}
assert.equal(await transport.verifyTestMember({testGroupId,playerId:'103'}),false);
assert.equal(await transport.verifyTestMember({testGroupId:mainGroupId,playerId:'101'}),false);
assert.equal(await transport.verifyTestMember({testGroupId,playerId:'101'}),true);

// Exercise the actual shared route -> saved game -> atomic outbox -> restricted transport.
const dir=mkdtempSync(join(tmpdir(),'pine-shared-transport-'));
const store=createTeaserFixtureStore({environment:'isolated-test',path:join(dir,'bot.fixture.sqlite'),verifyHost:p=>p==='worker'});
try{
 store.add('worker',{id:'sample',revision:1,clues:['A fruit'],answer:'pear'});store.approve('worker','sample',1);
 const reservation=store.reserve('worker',date);let now=reservation.releaseAt;
 const runnerConfig={environment:'isolated-test',store,workerPrincipal:'worker',date,roster:[{playerId:'101',alias:'Pine Star'},{playerId:'102',alias:'Pine Rocket'}],
  testGroupId,mainGroupId,serverNow:()=>now,verifyHost:p=>p==='host',verifyTestMember:()=>true};
 const connection=createSharedTeaserTestConnection({enableIntake:true,transportConfig:{...config,enablePrivateSends:true},runnerConfig});
 assert.throws(()=>createSharedTeaserTestConnection({enableIntake:true,transportConfig:config,runnerConfig:{...runnerConfig,mainGroupId:'-111'}}));
 await createDailyTeaserRunner(runnerConfig).tick();
 assert.equal((await connection.preflight()).ready,true);
 const u=(id,player,text,chat={type:'private',id:player})=>({update_id:id,message:{chat,from:{id:player,is_bot:false},text}});
 const verified={verifiedTelegramWebhook:true};
 assert.deepEqual(await connection.route(u(1,101,'/menu'),verified),{handled:false});
 assert.deepEqual(await connection.route(u(1,101,'/guess sample-'+date+' pear',{type:'supergroup',id:-456}),verified),{handled:false});
 assert.deepEqual(await connection.route(u(1,101,'/guess sample-'+date+' pear'),{...verified,adminRequest:true}),{handled:false});
 const previous=sends();
 assert.deepEqual(await connection.route(u(1,101,'/guess sample-'+date+' pear'),verified),{handled:true,status:200});
 assert.deepEqual(await connection.route(u(1,101,'/guess sample-'+date+' pear'),verified),{handled:true,status:200});
 assert.equal(sends(),previous); // webhook never sends acknowledgement inline
 const worker=createTeaserReplyWorker({environment:'isolated-test',store,workerPrincipal:'worker',date,now:()=>now,
  verifyRecipient:id=>connection.verifyTestMember({testGroupId,playerId:String(id)}),simulateSend:connection.sendPrivate});
 assert.equal(await worker.runOne(),'sent');assert.equal(sends(),previous+1);assert.equal(await worker.runOne(),'idle');
 await connection.route(u(2,102,'/guess sample-'+date+' wrong'),verified);
 // Simulate membership lookups consuming the lease inside transport, after worker's first check.
 let lookupCount=0;beforeLookup=()=>{if(++lookupCount===2)now+=30001;};
 assert.equal(await worker.runOne(),'uncertain');
 assert.equal(sends(),previous+1);
 beforeLookup=null;
 assert.equal(await worker.runOne(),'idle');
 assert.equal((await createSharedTeaserTestConnection().route(u(5,101,'/guess sample-'+date+' pear'),verified)).handled,false);
 assert.ok(calls.every(c=>['getMe','getWebhookInfo','getChat','getChatMember','sendMessage'].includes(c.method)));
 console.log('PASS restricted existing-bot transport: identity/webhook/group checks, explicit test recipients, no group sends, failure classification, committed route/outbox, late lease recheck');
}finally{store.close();rmSync(dir,{recursive:true,force:true});}
