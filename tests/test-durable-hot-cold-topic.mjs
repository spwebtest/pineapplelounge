import assert from 'node:assert/strict';
import {createDurableHotColdTopic} from '../components/server/durable-hot-cold-topic.mjs';
const roundId='fixture',testChatId=-123,topicId=806,hostId=101;
let sent=[],queue=[],state='draft',seq=0,claims=new Map(),events=new Set();
const enqueue=(kind,body)=>queue.push({seq:++seq,kind,body});
const relay=async({op,params:p})=>{assert.equal(p.roundId,roundId);let value=false;
 if(op==='startRound'&&state==='draft'){state='starting';enqueue('start','Question');value=true;}
 if(op==='accept'&&state==='open'&&!events.has(p.eventId)&&p.guess==='fixture place'){events.add(p.eventId);enqueue('feedback','HOT');value=true;}
 if(op==='revealRound'&&state==='open'){state='revealed';enqueue('reveal','Answer');value=true;}
 if(op==='claimNext'){let q=queue.shift();if(q)claims.set(q.seq,p.claim);value=q??null;}
 if(op==='readySend')value=claims.get(p.seq)===p.claim;
 if(op==='finishSend'&&claims.get(p.seq)===p.claim){claims.delete(p.seq);if(state==='starting'&&p.outcome==='sent')state='open';value=true;}
 return {ok:true,value};
};
const api=async(method,p)=>method==='getChatMember'?{user:{id:p.user_id,is_bot:false},status:p.user_id===hostId?'administrator':p.user_id===404?'left':'member'}:(sent.push(p),{chat:{id:-123},message_thread_id:806,message_id:sent.length});
const bot=createDurableHotColdTopic({environment:'isolated-test',testChatId,topicId,hostId,roundId,until:100,now:()=>0});
const u=(update_id,id,text,overrides={})=>({update_id,message:{chat:{id:testChatId,type:'supergroup'},message_thread_id:topicId,from:{id,is_bot:false},text,...overrides}});
const call=x=>bot(x,{verifiedWebhook:true,api,relay});
assert.equal(await call(u(1,102,'/pinehotcold')),false);
await call(u(2,hostId,'/pinehotcold'));
assert.equal(await call(u(3,404,'fixture place')),false);
assert.equal(await call(u(4,102,'fixture place',{message_thread_id:9})),false);
assert.equal(await call(u(5,102,'random chatter')),false);
await call(u(6,102,'Fixture Place'));await call(u(6,102,'Fixture Place'));
await call(u(7,hostId,'/pinereveal'));
assert.deepEqual(sent.map(s=>s.text),['Question','HOT','Answer']);assert.ok(sent.every(s=>s.chat_id===testChatId&&s.message_thread_id===topicId));
console.log('PASS durable webhook composition: scoped membership, host start, unknown chatter, duplicate event, feedback and reveal');
