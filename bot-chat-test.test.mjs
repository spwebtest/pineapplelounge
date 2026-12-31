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
  assert.deepEqual(r.calls[1].p,{actor:r.calls[0].p.actor,revision:2,event:39,mood:'other',topic:'hello',line:0,wantAI:false});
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

function conversation({ai=0,reserve=true,confirm=true,fail=false}={}){
 const prompts=[],sent=[],calls=[],states=new Map();
 const env=name=>({PINEAPPLE_CHAT_AI:'enabled',PINEAPPLE_CHAT_TESTERS:'47,48',
   PINEAPPLE_CHAT_OPENAI_KEY:'fixture'})[name];
 let seq=202;
 async function send(text,patch={},id=47){
   const message={...reply,text,...patch};
   const result=await trial({...message,from:{id,is_bot:false}},{
     env,store:()=>async(op,p)=>{
       const {actor}=p;
       calls.push({op,p});
       if(op==='read')return {ok:true,chat:{...settings,ai_remaining:ai},...states.get(actor)};
       if(op==='claim'){
         states.set(actor,{previous:p.topic||p.mood,line:p.line});
         return {ok:true,ai:reserve&&p.wantAI};
       }
       if(op==='confirm'){states.get(actor).tag=p.tag;return {ok:confirm};}
       throw Error('Unknown operation');
     },
     fetcher:async(url,init)=>{
       prompts.push(JSON.parse(init.body).input);
       if(fail)throw Error('Unavailable');
       return {ok:true,json:async()=>({status:'completed',output:[
         {type:'message',role:'assistant',content:[{type:'output_text',text:'The fruit bowl is on holiday '+(++seq)+'.'}]}]})};
     },
     api:(method,body)=>sent.push(body.text)
   });
   return result.used;
 }
 return {send,prompts,sent,calls};
}
test('Jokes, explanations, reactions and new topics follow the right sender, no text sent to storage',async()=>{
 const {send,sent,prompts,calls}=conversation();
 await send('Got any decent jokes for us?');
 await send('I didnae get it');
 await send('Another one please 😂');
 await send('Why?',{},48);
 await send('Just finished my shift');
 await send('Just a quiet one');
 assert.match(sent[0],/ceilidh/);assert.match(sent[1],/expected a song/);
 assert.notEqual(sent[0],sent[2]);assert.match(sent[2],/duvet/);
 assert.match(sent[3],/story|thread/);
 assert.match(sent[4],/off the clock|Feet up/);assert.match(sent[5],/telly|menu/);
 assert.equal(prompts.length,0);
 assert.doesNotMatch(JSON.stringify(calls),/shift|decent|expected a song|jokes for us|finished|ceilidh|quiet one/);
});
test('Model calls require a reserved turn and stop at admin, safety, identity and scope boundaries',async()=>{
 const {send,prompts,sent}=conversation({ai:4});
 for(const text of ['Stop','Please help','I feel unsafe','You’re an idiot','My phone number is 12345678','That wasn’t funny','Sorry'])await send(text);
 await send('Hello',{quote:{text:'something'}});
 await send('Hello',{entities:[{type:'text_mention'}]});
 await send('Hello',{reply_to_message:null});
 await send('Hello',{message_thread_id:10});
 await send('Hi',{},49);
 assert.equal(prompts.length,0);
 const root=conversation({ai:3});
 await root.send(tag+' hello',{entities:message.entities,reply_to_message:{message_id:room.thread,forum_topic_created:{}}});
 assert.deepEqual(root.prompts[0],[{role:'user',content:'hello'}]);
 const a=conversation({ai:3,reserve:false});
 await a.send('Any jokes?');assert.equal(a.prompts.length,0);assert.equal(a.sent.length,1);
 const b=conversation({ai:3,confirm:false});
 await b.send('Any jokes?');assert.equal(b.prompts.length,1);assert.equal(b.sent.length,0);
 const c=conversation({ai:3,fail:true});
 await c.send('Any jokes?');assert.equal(c.prompts.length,1);assert.match(c.sent[0],/ceilidh/);
});
test('Model sees only the addressed words and its own verified reply for that member',async()=>{
 const {send,prompts,sent,calls}=conversation({ai:6});
 await send('What is it like up there?');
 await send('Any spare seats?',{reply_to_message:{...parent,text:sent[0]}});
 await send('Any spare seats?',{reply_to_message:{...parent,text:sent[1]}},48);
 await send('Still there?',{reply_to_message:{...parent,text:'Unexpected content'}});
 assert.deepEqual(prompts[0],[{role:'user',content:'What is it like up there?'}]);
 assert.deepEqual(prompts[1],[{role:'assistant',content:sent[0]},{role:'user',content:'Any spare seats?'}]);
 assert.equal(prompts[2].length,1);assert.equal(prompts[3].length,1);
 assert.doesNotMatch(JSON.stringify(calls),/spare seats|on holiday|Unexpected content/);
});
