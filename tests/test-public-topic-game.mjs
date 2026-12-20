import assert from 'node:assert/strict';
import {createPublicTopicGame,createPublicTopicNoticeWorker} from '../components/server/public-topic-game.mjs';
const group=-123,topic=806,roundId='public-test',until=1000;
let now=0,member=true,events=new Map(),state='none',owner=null,calls=[],answer='pear';
const store={
 async accept({roundId:r,eventId,playerId,guess}){assert.equal(r,roundId);if(events.has(eventId))return false;events.set(eventId,{playerId,correct:guess===answer});if(guess===answer&&state==='none')state='queued';return true;},
 async claimNotice({claim}){if(state!=='queued')return false;state='inflight';owner=claim;return true;},
 async readyNotice({claim}){return state==='inflight'&&owner===claim;},
 async finishNotice({claim,outcome}){if(claim===owner)state=outcome;}
};
const route=createPublicTopicGame({environment:'isolated-test',enabled:true,testChatId:group,topicId:topic,roundId,allowedIds:[101,102],until,now:()=>now,verifyMember:async()=>member,store});
const worker=createPublicTopicNoticeWorker({environment:'isolated-test',enabled:true,testChatId:group,topicId:topic,roundId,until,now:()=>now,store,send:async m=>{calls.push(m);return {chat:{id:group},message_thread_id:topic,message_id:1}}});
const u=(id,player,text,overrides={})=>({update_id:id,message:{chat:{id:group,type:'supergroup'},message_thread_id:topic,from:{id:player,is_bot:false},text,...overrides}});
const verified={verifiedWebhook:true};
assert.deepEqual(await route(u(1,101,'pear'),{}),{handled:false});
for(const x of [u(1,101,'pear',{message_thread_id:722}),u(1,101,'pear',{chat:{id:-456,type:'supergroup'}}),u(1,101,'pear',{chat:{id:101,type:'private'}}),u(1,999,'pear'),u(1,101,'/menu')])assert.deepEqual(await route(x,verified),{handled:false});
member=false;await route(u(1,101,'pear'),verified);assert.equal(events.size,0);member=true;
assert.deepEqual(await route(u(2,101,'wrong'),verified),{handled:true});assert.equal(await worker(),'idle');
assert.deepEqual(await route(u(3,101,' PEAR  '),verified),{handled:true});
await route(u(3,101,'pear'),verified);await route(u(4,102,'pear'),verified);
assert.equal(events.size,3);assert.equal([...events.values()].filter(e=>e.correct).length,2);
assert.equal(JSON.stringify([...events.values()]).includes('pear'),false);
assert.deepEqual((await Promise.all([worker(),worker()])).sort(),['idle','sent']);
assert.equal(calls.length,1);assert.equal(calls[0].chat_id,group);assert.equal(calls[0].message_thread_id,topic);assert.equal(calls[0].text.includes('pear'),false);
now=until;assert.deepEqual(await route(u(5,101,'pear'),verified),{handled:false});
assert.equal(await worker(),'idle');console.log('PASS public topic scope, plain guesses, repeated guesses, membership, dedup, one neutral suspense notice, no private send, expiry');
