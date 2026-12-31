import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openingId,finalShowdown,closeArgs} from './bot-showdown-receipts.mjs';

const id='9223372036854775807';
const poll={id,is_closed:true,is_anonymous:false,allows_multiple_answers:false,
 type:'regular',question:'🍍 Showdown Saturday\nExample',options:[{text:'This',voter_count:2},{text:'That',voter_count:1}]};
const update={update_id:12,poll};
test('the clock only associates a confirmed poll ID with a poll send',()=>{
 assert.deepEqual(openingId('sendPoll',poll),{pollId:id});
 for(const value of [undefined,{}, {id:345}, {id:' '}, {id:'a'.repeat(129)}])assert.deepEqual(openingId('sendPoll',value),{});
 assert.deepEqual(openingId('sendPhoto',poll),{});
});
test('only verified, final, named, two-choice weekly polls can forward their ID',()=>{
 const body=finalShowdown(update,true);
 assert.deepEqual(body,{op:'closedShowdown',params:{pollId:id}});
 assert.equal(finalShowdown(update,false),null);
 assert.equal(finalShowdown({...update,poll_answer:{}},true),null);
 assert.equal(finalShowdown({...update,update_id:-1},true),null);
 for(const change of [{is_closed:false},{is_anonymous:true},{type:'quiz'},{allows_multiple_answers:true},
     {question:'Attendance'},{question:'Showdown Saturday'},{options:[]},{id:123},{id:''}]){
   assert.equal(finalShowdown({...update,poll:{...poll,...change}},true),null);
 }
});
test('only scheduled webhook intake can confirm closure and only the poll ID is accepted',()=>{
 const body=finalShowdown(update,true);
 assert.deepEqual(closeArgs(body,true,true),[id]);
 assert.equal(closeArgs(body,false,true),null);
 assert.equal(closeArgs(body,true,false),null);
 for(const b of [{...body,roundId:'any'},{...body,op:'submit'},{...body,params:{pollId:id,options:[]}},
   {...body,params:{pollId:1}},{...body,params:null},null])assert.equal(closeArgs(b,true,true),null);
});

import {confirmOverdueShowdown} from './bot-showdown-receipts.mjs';
test('only an overdue server-selected Test poll and a matching final state can confirm closure',async()=>{
 const target={pollId:id,messageId:101};
 async function check(body,status,claim=target){
  const calls=[];
  const result=await confirmOverdueShowdown({
   rpc:async params=>{calls.push(params);return calls.length===1?claim:true;},
   stop:async mid=>{assert.equal(mid,target.messageId);return Response.json(body,{status});}
  });
  return {calls,result};
 }
 const ok=await check({ok:true,result:poll},200);
 assert.deepEqual(ok.calls,[{},{pollId:id,result:'stopped'}]);
 const closed=await check({ok:false,error_code:400,description:'Bad Request: poll has already been closed'},400);
 assert.deepEqual(closed.calls,[{},{pollId:id,result:'already_closed'}]);
 for(const value of [{...poll,id:'other'},{...poll,is_closed:false},{...poll,is_anonymous:true}]){
  const r=await check({ok:true,result:value},200);
  assert.equal(r.result.ok,false);assert.equal(r.calls.length,1);
 }
 const missing=await check({ok:false,error_code:400,description:'Bad Request: message not found'},400);
 assert.equal(missing.result.ok,false);assert.equal(missing.calls.length,1);
 assert.equal((await check({},200,null)).result.status,'idle');
 await assert.rejects(()=>check({},200,{...target,chat_id:2}));
 await assert.rejects(()=>check({},200,{...target,messageId:0}));
});

test('menu check confirms the original poll, restores its controls, and never guesses on a mismatched poll',async()=>{
 const target={pollId:id,messageId:222,inspect:true};
 const check=async (original,failed=false)=>{
   const calls=[],edits=[];
   const response=await confirmOverdueShowdown({
    rpc:async p=>{calls.push(p);return calls.length===1?target:true;},
    stop:async()=>assert.fail('unwanted stop'),
    menu:async(mid,adding)=>{
     edits.push([mid,adding]);
     if(failed&&adding)throw Error('Unconfirmed edit');
     return {message_id:mid,poll:original};
    }
   });
   assert.deepEqual(edits,[[222,true],[222,false]]);
   return {response,calls};
 };
 for(const failed of [true,false]){
  const r=await check(poll,failed);
  assert.deepEqual(r.calls,[{},{pollId:id,result:'telegram_message'}]);
  assert.equal(r.response.restored,true);
 }
 for(const item of [{...poll,id:'other'},{...poll,is_closed:false},null]){
  const r=await check(item);
  assert.equal(r.response.ok,false);assert.equal(r.calls.length,1);
 }
});
