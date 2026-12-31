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
