import test from 'node:test';
import assert from 'node:assert/strict';
import {routeCommand,commandScope,memberCommands,listCommands,commandStore,allowTestMenu} from './bot-custom-commands.mjs';
import {reserved,builtins,identifyCommandFile} from './bot-command-kit.mjs';

test('Test menus follow the release switch without intercepting unrelated chat, FAQ or games',async()=>{
 const calls=[];
 const store=enabled=>()=>({rpc:async(op,args)=>{calls.push([op,args]);return {enabled};}});
 for(const cmd of ['Hello','/close','/lock','/faq','/pass','/other','/themetest','/topicid']){
   assert.equal(await allowTestMenu(cmd,store(false)),true);
 }
 assert.equal(calls.length,0);
 for(const cmd of ['/start','/menu','/events','/commands','/topics','/rules','/links','/help','/schedule','/nextweekend','club:x','page:1','list:0','detail:2']){
   assert.equal(await allowTestMenu(cmd,store(true)),true);
   assert.equal(await allowTestMenu(cmd,store(false)),false);
   assert.equal(await allowTestMenu(cmd,store('true')),false);
   assert.equal(await allowTestMenu(cmd,()=>{throw Error('offline');}),false);
 }
 assert.ok(calls.length>0);
 for(const call of calls)assert.deepEqual(call,['menu',{}]);
});

const rooms={test:{chat:-100,topics:{main:51,games:55}},live:{chat:-200,topics:{main:1}}};
const message={text:'/helLo_1@PineappleLoungeBot',chat:{id:-100,type:'supergroup'},
 message_thread_id:51,from:{id:78,is_bot:false},date:Math.floor(Date.now()/1000),message_id:111};
const entry={name:'hello_1',description:'My greeting',text:'Welcome <friend>!',url:'https://example.org/join',
 enabled:true,environment:'test',topics:['main'],id:'fixture',revision:2,media:'',access:'members'};
async function simulate({m={},item={},role='member',claim=true,verified=true,rows=[],media,who=78}={}){
 const calls=[],sent=[],files=[];
 const store=()=>({rpc:async(op,p)=>{
   calls.push([op,p]);return op==='read'?{ok:true,item:{...entry,...item}}:op==='list'?{ok:true,rows}:{ok:claim};
 },media:async()=>media});
 const handled=await routeCommand({update_id:27,message:{...message,...m}},{verified,rooms,store,token:'fake',
  api:async(method,body)=>{
    if(method==='getChatMember')return {user:{id:who},status:role};
    sent.push({method,body});
  },fetcher:async(url,{body})=>{files.push({url,body});return Response.json({ok:true})}});
 return {handled,calls,sent,files};
}

test('Standard commands, ordinary messages and other bots never enter the custom dispatcher',async()=>{
 assert.ok(builtins.every(([k])=>reserved.includes(k)));
 for(const text of [...reserved.map(name=>'/'+name),'no command','/hello_1@OtherBot','/hello_1 answer','/hello_1\nnext']){
   assert.equal((await simulate({m:{text}})).handled,false,text);
 }
 for(const m of [{chat:{type:'private',id:7}},{chat:{type:'supergroup',id:-900}},{from:{id:7,is_bot:true}},
   {sender_chat:{}},{forward_origin:{}},{forward_date:12},{via_bot:{}},{date:10}]){
   assert.equal((await simulate({m})).calls.length,0);
 }
 assert.equal((await simulate({verified:false})).calls.length,0);
});
test('Plain text plus optional website button, fixed topic and revision checks',async()=>{
 const r=await simulate();assert.equal(r.sent.length,1);
 const {method,body}=r.sent[0];assert.equal(method,'sendMessage');
 assert.equal(body.chat_id,-100);assert.equal(body.message_thread_id,51);
 assert.equal(body.reply_parameters.message_id,111);assert.equal(body.text,entry.text);
 assert.equal(body.parse_mode,undefined);assert.equal(body.reply_markup.inline_keyboard[0][0].url,entry.url);
 assert.deepEqual(r.calls[1],['claim',{name:entry.name,environment:'test',topic:'main',event:27,id:entry.id,revision:2,admin:false}]);
 for(const options of [{claim:false},{item:{enabled:false}},{item:{environment:'live'}},{item:{url:'javascript:void(0)'}},
    {item:{topics:['games']}},{item:{media:'../../another.jpg'}},{item:{access:'unknown'}}]){
   assert.equal((await simulate(options)).sent.length,0);
 }
 assert.equal((await simulate({m:{message_thread_id:433},item:{topics:['any']}})).sent[0].body.message_thread_id,433);
});
test('Telegram membership controls admin-only triggers even if the user name looks like an admin',async()=>{
 const item={access:'admins'};
 for(const role of ['member','restricted','left'])assert.equal((await simulate({role,item})).sent.length,0);
 for(const role of ['creator','administrator'])assert.equal((await simulate({role,item})).sent.length,1);
 assert.equal((await simulate({role:'creator',item,who:1})).sent.length,0);
});
test('Live accepts only separately enabled Main Chat entries and omits the General topic id',async()=>{
 const m={chat:{type:'supergroup',id:-200},message_thread_id:undefined};
 assert.equal((await simulate({m})).sent.length,0);
 const item={environment:'live'};
 assert.equal((await simulate({m:{...m,message_thread_id:51},item})).calls.length,0);
 assert.equal(commandScope({...m,is_topic_message:true},rooms),undefined);
 const r=await simulate({m,item});assert.equal(r.sent[0].body.chat_id,-200);
 assert.ok(!Object.hasOwn(r.sent[0].body,'message_thread_id'));
 assert.equal((await simulate({m:{...m,text:'/commands'}})).sent.length,0);
 assert.match((await simulate({m:{...m,text:'/commands'},rows:[entry]})).sent[0].body.text,/\/hello_1 — My greeting/);
 assert.equal(await listCommands(message,rooms,()=>({rpc:async(op,p)=>({ok:p.topic==='main',rows:[entry]})})),memberCommands([entry]));
 assert.equal(memberCommands([{name:'rules',description:'Override'}]),'');
});
test('Private artwork and video use multipart delivery with caption and button, no storage URL',async()=>{
 for(const [ext,type,bytes,method] of [['png','image/png',[137,80,78,71,13,10,26,10],'sendPhoto'],
   ['jpg','image/jpeg',[255,216,255],'sendPhoto'],['mp4','video/mp4',[0,0,0,24,102,116,121,112,105,115,111,109],'sendVideo']]){
   const data=new Uint8Array(bytes);assert.equal(identifyCommandFile(data),ext);
   const path='00000000-1111-2222-3333-444444444444.'+ext;
   const store=commandStore(k=>k==='SUPABASE_URL'?'https://gbmsovbnvokdqxvihyek.supabase.co':'fake',
    async url=>{assert.ok(url.endsWith('/object/authenticated/command-media/'+path));return new Response(data,{headers:{'Content-Type':type}});});
   const media=await store.media(path);
   const r=await simulate({item:{media:path},media});
   assert.equal(r.sent.length,0);assert.ok(r.files[0].url.endsWith('/'+method));
   const form=r.files[0].body;assert.equal(form.get('caption'),entry.text);
   assert.equal(form.get('message_thread_id'),'51');assert.ok(form.get('reply_markup').includes(entry.url));
   assert.equal(form.get(ext==='mp4'?'video':'photo').type,type);
   await assert.rejects(store.media('../private.png'));
 }
});
