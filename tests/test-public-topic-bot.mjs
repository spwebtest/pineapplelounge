import assert from 'node:assert/strict';
import {createPublicTopicBot} from '../components/server/public-topic-bot.mjs';
import {createPublicTopicRelay} from '../components/server/public-topic-relay.mjs';
let phase='draft',notice='none',claimId=null,guesses=[],calls=[],events=new Set(),now=0;
const roundId='trial',hostId=101,topicId=806,testChatId=-123,until=1000;
const store={async startRound(){if(phase!=='draft')return false;phase='open';return true;},async abortStart(){phase='closed';return true;},async revealRound(){if(phase!=='open')return null;phase='revealed';return {answer:'pear',winnerCount:1};},
async accept(p){if(phase!=='open'||events.has(p.eventId))return false;events.add(p.eventId);guesses.push(p.guess==='pear');if(p.guess==='pear'&&notice==='none')notice='queued';return true;},
async claimNotice(p){if(notice!=='queued'||phase!=='open')return false;claimId=p.claim;notice='inflight';return true;},async readyNotice(p){return phase==='open'&&notice==='inflight'&&p.claim===claimId;},async finishNotice(p){if(p.claim!==claimId)return false;notice=p.outcome;return true;}};
const relay=createPublicTopicRelay({store,roundId,allowedIds:[101,102],until,now:()=>now});
const bot=createPublicTopicBot({testChatId,topicId,roundId,allowedIds:[101,102],hostId,question:'What fruit?',until,now:()=>now});
const api=async(method,body)=>{if(method==='getChatMember')return {user:{id:body.user_id,is_bot:false},status:body.user_id===hostId?'administrator':'member'};calls.push(body);return {chat:{id:testChatId},message_thread_id:topicId,message_id:calls.length};};
const u=(id,who,text,overrides={})=>({update_id:id,message:{chat:{id:testChatId,type:'supergroup'},message_thread_id:topicId,from:{id:who,is_bot:false},text,...overrides}});
assert.equal(await bot(u(1,102,'/pinegame'),{api,relay}),false);
assert.equal(await bot(u(2,101,'/pinegame',{message_thread_id:1}),{api,relay}),false);
await bot(u(3,101,'/pinegame'),{api,relay});await bot(u(3,101,'/pinegame'),{api,relay});
assert.equal(calls.length,1);assert.ok(calls[0].text.includes('What fruit?'));assert.ok(!calls[0].text.includes('pear'));
await bot(u(4,101,'wrong'),{api,relay});assert.equal(calls.length,1);
await bot(u(5,101,'pear'),{api,relay});await bot(u(6,102,'pear'),{api,relay});assert.equal(calls.length,2);assert.ok(calls[1].text.includes('Someone has got it right'));assert.ok(!calls[1].text.includes('pear'));
await bot(u(7,101,'/pinereveal'),{api,relay});await bot(u(8,101,'/pinereveal'),{api,relay});assert.equal(calls.length,3);assert.ok(calls[2].text.includes('PEAR'));assert.ok(calls.every(m=>m.chat_id===testChatId&&m.message_thread_id===topicId));
console.log('PASS full public group game: host question, plain repeated guesses, one suspense, host reveal, no private/group-other messages');

// All-members is explicit, still verifies real membership, never broadens host controls.
phase='draft';notice='none';guesses=[];calls=[];events.clear();
const broadRelay=createPublicTopicRelay({store,roundId,allowedIds:[hostId],allMembers:true,until,now:()=>now});
const broadBot=createPublicTopicBot({testChatId,topicId,roundId,allowedIds:[hostId],allMembers:true,hostId,question:'What fruit?',until,now:()=>now});
const memberApi=async(method,body)=>method==='getChatMember'&&body.user_id===404?{user:{id:404,is_bot:false},status:'left'}:api(method,body);
const invoke=x=>broadBot(x,{api:memberApi,relay:broadRelay});
assert.equal(await invoke(u(20,303,'/pinegame')),false);
await invoke(u(21,hostId,'/pinegame'));
await invoke(u(22,404,'pear'));await invoke(u(23,303,'pear',{message_thread_id:9}));
await invoke(u(24,303,'pear',{chat:{id:-999,type:'supergroup'}}));
await invoke(u(25,303,'pear',{from:{id:303,is_bot:true}}));
assert.equal(guesses.length,0);
await invoke(u(26,303,'pear'));await invoke(u(27,304,'pear'));
assert.equal(guesses.length,2);assert.equal(calls.length,2);
assert.equal(await invoke(u(28,303,'/pinereveal')),false);
await invoke(u(29,hostId,'/pinereveal'));assert.equal(calls.length,3);
assert.equal((await broadRelay({op:'accept',params:{roundId,eventId:'telegram:30',playerId:-1,guess:'pear'}})).ok,false);
console.log('PASS all-member topic: previously unknown current members may guess, left/bot/other topic rejected, host-only reveal, one suspense');

// Photo rounds reuse exactly the same host, guessing and reveal flow.
phase='draft';notice='none';guesses=[];calls=[];events.clear();
const photoBot=createPublicTopicBot({testChatId,topicId,roundId,allowedIds:[hostId],allMembers:true,hostId,question:'Which year?',questionPhotoId:'synthetic_file_ID_1234567890',format:'toybox',until,now:()=>now});
let methods=[];
const photoApi=async(method,body)=>{if(method!=='getChatMember')methods.push(method);return memberApi(method,body);};
await photoBot(u(40,hostId,'/pinegame'),{api:photoApi,relay:broadRelay});
assert.deepEqual(methods,['sendPhoto']);assert.equal(calls[0].photo,'synthetic_file_ID_1234567890');assert.ok(calls[0].caption.includes('Which year?'));assert.ok(!calls[0].caption.includes('pear'));
await photoBot(u(41,303,'pear'),{api:photoApi,relay:broadRelay});
await photoBot(u(42,hostId,'/pinereveal'),{api:photoApi,relay:broadRelay});
assert.deepEqual(methods,['sendPhoto','sendMessage','sendMessage']);assert.equal(calls.length,3);
phase='draft';methods=[];
const failedPhotoApi=async(method,body)=>{if(method==='sendPhoto'){methods.push(method);throw Error('synthetic network error');}return memberApi(method,body);};
await photoBot(u(43,hostId,'/pinegame'),{api:failedPhotoApi,relay:broadRelay});
assert.equal(phase,'closed');assert.deepEqual(methods,['sendPhoto']);
await photoBot(u(44,hostId,'/pinegame'),{api:failedPhotoApi,relay:broadRelay});assert.deepEqual(methods,['sendPhoto']);
console.log('PASS photo question, ordinary member answer, notice and reveal; ambiguous photo send aborts without retry');
