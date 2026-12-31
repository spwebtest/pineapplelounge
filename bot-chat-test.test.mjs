import {test} from 'node:test';
import assert from 'node:assert/strict';
import {routeTestChat,memberGuide,chatRpc} from './bot-chat-test.mjs';
const room={chat:-101,thread:34,locked:false};
const tag='@PineappleLoungeBot';
const now=Date.now(),botId=12,chat={id:room.chat,type:'supergroup'};
const message={message_id:44,chat,message_thread_id:34,from:{id:47,is_bot:false},
  date:Math.floor(now/1000),text:tag+' hi',entities:[{type:'mention',offset:0,length:tag.length}]};
const parent={message_id:36,from:{id:botId,is_bot:true},chat};
const reply={text:'Hello',entities:[],reply_to_message:parent};
const settings={voice:'cheeky',enabled:true,jokes:true,level:7,match:true,useLibrary:true,revision:2};
const custom={cheeky:{hello:['Welcome along!'],bold:['Cheek!']}};
async function trial(m={},services={},read={},claim=true){
 const sent=[],calls=[];
 const used=await routeTestChat({update_id:39,message:{...message,...m}},
   {verified:true,room,botId,secret:'example',now,store:()=>async(op,p)=>{
      calls.push({op,p});
      return op==='read'?{ok:true,chat:settings,custom,...read}:{ok:claim};
    },api:(method,body)=>sent.push({method,body}),...services});
 return {used,sent,calls,text:sent[0]?.body.text};
}
test('Only direct mentions or replies to this particular bot in Test Main Chat',async()=>{
 for(const m of [{chat:{...chat,id:-102}},{chat:{...chat,type:'private'}},{message_thread_id:432},
   {text:'Morning everyone',entities:[]},{text:'Hello @someone'},{entities:[]},
   {...reply,reply_to_message:{...parent,from:{is_bot:true,id:78}}},
   {...reply,reply_to_message:{...parent,forum_topic_created:{}}},
   {forward_origin:{}},{sender_chat:{}},{via_bot:{}},{from:{id:47,is_bot:true}},
   {date:message.date-120},{...reply,text:'/help'},{...reply,text:'Stop replying'},
   {...reply,text:'Enough now'},{...reply,text:'No more jokes'},{text:tag+' /menu'}]){
   const r=await trial(m);assert.deepEqual(r.sent,[]);assert.deepEqual(r.calls,[]);
 }
 for(const s of [{verified:false},{room:{...room,locked:true}},{botId:undefined},{secret:null}]){
   const result=await trial({},s);assert.deepEqual(result.calls,[]);
 }
});
test('Addressed chat uses saved library, fixed destination, one quiet threaded reply and no message content in storage',async()=>{
 for(const m of [{},reply,{text:'👋 '+tag.toLowerCase()+' hi',entities:[{...message.entities[0],offset:3}]}]){
  const r=await trial(m);
  assert.equal(r.used,true);
  assert.deepEqual(r.sent,[{method:'sendMessage',body:{chat_id:room.chat,message_thread_id:34,
    reply_parameters:{message_id:44,allow_sending_without_reply:false},text:'Welcome along!',
    disable_notification:true,link_preview_options:{is_disabled:true}}}]);
  assert.deepEqual(r.calls.map(c=>c.op),['read','claim']);
  assert.match(r.calls[0].p.actor,/^[a-f0-9]{64}$/);
  assert.deepEqual(Object.keys(r.calls[0].p).sort(),['actor','daily','event']);
  assert.deepEqual(r.calls[1].p,{actor:r.calls[0].p.actor,revision:2,event:39,mood:'other'});
 }
});
test('Preferences, callback and guard paths',async()=>{
 const dig={...reply,text:'You cheeky pineapple 😂'};
 assert.equal((await trial(dig)).text,'Cheek!');
 for(const patch of [{match:false},{useLibrary:false},{level:1}]){
   assert.notEqual((await trial(dig,{},{chat:{...settings,...patch}})).text,'Cheek!');
 }
 assert.match((await trial({...reply,text:'Can I have the crown?'})).text,/crown/);
 assert.equal((await trial({...reply,text:'How’s your day?'})).text,'Welcome along!');
 assert.match((await trial({...reply,text:'Go on'},{},{previous:'scott'})).text,/crown/i);
 assert.match((await trial({...reply,text:'What are the rules?'})).text,/\/commands/);
 assert.equal((await trial({...reply,text:'you idiot'},{},{previous:'boundary'})).sent.length,0);
 assert.equal((await trial({}, {},{ok:false})).sent.length,0);
 assert.equal((await trial({}, {},{chat:{...settings,enabled:false}})).sent.length,0);
 assert.equal((await trial({}, {},{},false)).sent.length,0);
});
test('Member guide keeps private game commands separate and shows actual chat and FAQ status',()=>{
 const on={enabled:true,faqEnabled:true},off={enabled:false,faqEnabled:false};
 assert.equal(memberGuide('/help',on),memberGuide('/commands',on));
 for(const command of ['rules','menu','start','heypineapple','links','events','forms','schedule','topics','commands','faq','weekend','nextweekend','clubs','clubwebsites']){
   assert.ok(memberGuide('/commands',on).includes('/'+command),command);
 }
 const topics=memberGuide('/topics',on);
 assert.match(topics,/Game polls — Standalone/);
 assert.match(topics,/Pineapple Games — .*Showdown/);
 assert.match(topics,/Main Chat/);
 assert.match(topics,/Daily Themes/);
 assert.match(memberGuide('/commands',on),/privately.*\/lock.*\/pass/);
 assert.doesNotMatch(memberGuide('/help',on),/pintest|topicid|themetest|admin/);
 assert.match(memberGuide('/topics',off),/replies are off/);
 assert.doesNotMatch(memberGuide('/topics',off),/Tag @|\/faq/);
 assert.throws(()=>chatRpc(()=>null));
});
