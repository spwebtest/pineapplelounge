import assert from 'node:assert/strict';
import {createTrialTransport} from '../components/server/calendar-trial-transport.mjs';
const body={chat_id:-1003721235759,message_thread_id:806,disable_notification:true,text:'secret question'};
const fixture={token:'fixture-only-not-a-real-bot-token',releaseAt:1,closeAt:2000,until:3000,now:()=>100};
const ok={chat:{id:body.chat_id},message_thread_id:806,message_id:42};
let calls=0;
for(const [label,send] of [
 ['network_error',()=>{throw Error('private details');}],
 ['timeout',()=>{throw new DOMException('details','TimeoutError');}],
 ['rejected_429',()=>Response.json({ok:false,error_code:429,description:'private details'},{status:429})],
 ['receipt_mismatch',()=>Response.json({ok:true,result:{...ok,message_thread_id:1}})],
 ['unreadable_response',()=>new Response('bad')],
 ['invalid_response',()=>Response.json({})],
 ['confirmed',()=>Response.json({ok:true,result:{...ok,text:body.text}})]
]){
 const t=createTrialTransport({...fixture,fetcher:async()=>{calls++;return send();}});
 assert.equal(t.diagnostic(),'not_attempted');
 const before=calls;
 if(label==='confirmed')assert.deepEqual(await t.api('sendMessage',body),ok);
 else await assert.rejects(t.api('sendMessage',body),e=>e.message==='Isolated send unconfirmed');
 assert.equal(calls,before+1);assert.equal(t.diagnostic(),label);
}
const t=createTrialTransport({...fixture,fetcher:async()=>{calls++;}});
for(const extra of [{chat_id:-1},{message_thread_id:4},{disable_notification:false},{unexpected:1}]){
 await assert.rejects(t.api('sendMessage',{...body,...extra}));
 assert.equal(t.diagnostic(),'guard_denied');
}
assert.equal(calls,7);
console.log('PASS transport receipt, strict scope, timeout, network, API rejection and malformed response diagnostics without retries');
