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
