// Isolated Test clock checks. Fake tickets, destinations and Telegram responses only.
import {dispatchMixed} from './mixed-game-clock.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const id='8cc0717b-6979-4292-8a2e-622e02ab40d2';
const claim='ee9a6daf-358f-4ee1-9ee8-28d269b4f59b';
const room={chat:-12345,topic:23};
const open={type:'open',seconds:60,question:'An example?',answer:'Private answer',options:[]};
const poll={type:'poll',seconds:120,question:'One or two?',options:['One','Two'],answer:'Two'};
const truth={type:'true-false',seconds:15,question:'The first item is a test.',options:['True','False'],answer:'True'};
function mock(item,op='open',flags={}){
 const sent=[],calls=[];
 const job={item,op,claim,title:'Sample game',round:2,count:3,horizon:300,
  message:op==='open'?null:18,poll:op==='open'||item.type==='open'?null:'poll-key'};
 const rpc=async(action,p)=>{
  calls.push([action,p]);
  if(action==='claim')return p.ticket===id&&calls.length===1?job:{};
  assert.equal(p.claim,claim);return {ok:action!=='ready'||!flags.stopped};
 };
 const api=async(method,body)=>{
  sent.push({method,body});
  if(flags.lost)throw Error();
  if(method==='stopPoll')return {id:'poll-key',is_closed:true};
  return {chat:{id:room.chat},message_thread_id:room.topic,message_id:19,date:1830200300,
   ...(method==='sendPoll'?{poll:{id:'poll-key',is_anonymous:false,type:'regular',allows_multiple_answers:false,options:body.options}}:{})};
 };
 return {sent,calls,run:(ticket=id)=>dispatchMixed(ticket,{room,rpc,api,free:async()=>!flags.block})};
}
test('open questions hide answers, named polls use the configured choices and seconds',async()=>{
 for(const item of [open,poll,truth,{...poll,answer:'',seconds:600}]){
  const m=mock(item);assert.ok(await m.run());assert.equal(await m.run(),false);
  assert.equal(m.sent.length,1);
  const {method,body}=m.sent[0];
  assert.equal(body.chat_id,room.chat);assert.equal(body.message_thread_id,room.topic);
  assert.equal(m.calls[2][0],'opened');
  if(item.type==='open'){
   assert.equal(method,'sendMessage');assert.ok(!body.text.includes(item.answer));
  }else{
   assert.equal(method,'sendPoll');assert.equal(body.is_anonymous,false);assert.equal(body.open_period,item.seconds);
   assert.deepEqual(body.options,item.options.map(text=>({text})));
   assert.equal(body.correct_option_id,undefined);
  }
 }
});
test('the Test clock reveals the saved answer or announces that an opinion poll has closed',async()=>{
 for(const item of [open,poll,truth,{...poll,answer:''}]){
  const m=mock(item,'reveal');await m.run();
  assert.equal(m.sent[0].method,'sendMessage');
  assert.ok(m.sent[0].body.text.includes(item.answer||'Voting has closed'));
  assert.equal(m.sent[0].body.reply_parameters.message_id,18);
  assert.equal(m.calls.at(-1)[0],'revealed');
 }
 const m=mock(poll,'close',{block:true});await m.run();
 assert.deepEqual(m.sent,[{method:'stopPoll',body:{chat_id:room.chat,message_id:18}}]);
 assert.equal(m.calls.at(-1)[0],'closed');
});
test('blocked, cancelled, bad ticket and invalid options cannot start a round',async()=>{
 for(const flags of [{block:true},{stopped:true}]){
  const m=mock(open,'open',flags);await m.run();assert.equal(m.sent.length,0);
 }
 const no=mock(poll);assert.equal(await no.run('bad'),false);assert.equal(no.calls.length,0);
 const bad=mock({...poll,options:['One','One']});await assert.rejects(bad.run());assert.equal(bad.sent.length,0);
});
test('an uncertain send is never replayed',async()=>{
 const m=mock(open,'open',{lost:true});await assert.rejects(m.run());
 assert.equal(m.calls.at(-1)[0],'failed');assert.equal(await m.run(),false);assert.equal(m.sent.length,1);
});
