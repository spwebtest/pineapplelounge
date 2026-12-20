// No network or Telegram calls. Drive the scheduler, bot and real message
// builders with a synthetic relay, Telegram response and clock.
import assert from 'node:assert/strict';
import {voiceLine} from '../bot-game-voice.mjs';
import {createScheduledLockBot} from '../components/server/lock-in-scheduled-bot.mjs';
import {trialRelayDigest} from '../components/server/private-teaser-trial-proof.mjs';

const operator='c'.repeat(64);
const credentials={ingressNonce:'a'.repeat(64),workerNonce:'b'.repeat(64),operatorDigest:await trialRelayDigest(operator)};
const opensAt=Date.parse('2027-06-05T19:30Z'),roundId='lock-fixture';
const chat=-1003721235759,topic=806;
const poll={question:'Which one gets the last seat?',options:['Choice A','Choice B']};
const clue=(n,body='Synthetic hint '+n)=>({seq:n,kind:'clue',clue:n,body});
const first=clue(1,JSON.stringify(poll));

function fixture(kind,tone='cheeky',{game=kind==='lock'?'lock-in-movie':'lock-in-custom',
 minutes=kind==='showdown'?1:5,fault='',override={}}={}){
 const stepMs=minutes*60000,closesAt=opensAt+stepMs*6;
 const active={game,kind,tone,roundId,opensAt,stepMs,closesAt,until:closesAt+300000,...override};
 let t=opensAt+1000,queued=null;
 const calls=[],posts=[],outcomes=[],submissions=[],replies=[],art=[];
 const bot=createScheduledLockBot({credentials,projectUrl:'https://gbmsovbnvokdqxvihyek.supabase.co',
  token:'local-synthetic-bot-no-network',now:()=>t,
  fetcher:async(url,opts)=>{
   const {op,params,roundId:bound}=JSON.parse(opts.body);
   calls.push(op);
   const ok=value=>Response.json({ok:true,value});
   if(op==='discover')return ok(active);
   assert.equal(bound,roundId);
   if(op==='tick')return ok(!!queued);
   if(op==='submit'){submissions.push(params);return ok(params.guess===null?'passed':'locked');}
   if(op==='claimNext')return ok(queued);
   if(op==='readySend'){
    t+=fault==='late'?stepMs:2000;
    return ok(fault!=='inactive');
   }
   assert.equal(op,'finishSend');
   outcomes.push(params.outcome);
   queued=null;
   return ok(true);
  },
  loadCover:async key=>{art.push(key);return null;},
  telegramFetch:async(url,{body,redirect})=>{
   const data=JSON.parse(body),method=url.split('/').at(-1);
   posts.push({data,method,redirect});
   if(fault==='timeout')throw Error('Synthetic failure');
   return Response.json({ok:true,result:{chat:{id:chat},message_thread_id:fault==='topic'?999:topic,
    message_id:42,poll:method!=='sendPoll'||fault==='missing'?undefined:{
     type:'regular',is_anonymous:fault!=='privacy',allows_multiple_answers:false,options:data.options}}});
  }});
 const wake=async(row,elapsed)=>{
  if(row)queued=row;
  if(elapsed!==undefined)t=opensAt+elapsed;
  const response=await bot.clock(new Request('https://fixture.invalid',{method:'POST',
   body:'{}',headers:{'x-pine-lock-clock':operator}}));
  return response.json();
 };
 const send=(text,reply_to_message)=>bot.route({update_id:24,message:{date:Math.floor(t/1000),
  chat:{id:10,type:'private'},from:{id:10,is_bot:false},text,reply_to_message}},
  {verifiedWebhook:true,api:async(action,body)=>{
   if(action==='getChatMember')return {status:'member',user:{id:10,is_bot:false}};
   replies.push(body);
  }});
 return {wake,send,calls,posts,outcomes,submissions,replies,art};
}

for(const stage of ['opening','halfway','last','locked','passed','finalPass','winner','joint','none','missed','reveal','showdown']){
 assert.equal(voiceLine('classic',stage,roundId),'');
 for(const tone of ['friendly','cheeky']){
  const samples=new Set(Array.from({length:40},(_,i)=>voiceLine(tone,stage,String(i))));
  assert.ok(samples.size>1&&!samples.has(''));
  assert.equal(voiceLine(tone,stage,roundId),voiceLine(tone,stage,roundId));
 }
}
for(const override of [{kind:undefined},{tone:undefined},{tone:'custom'},{kind:'other'},{chat_id:1},{game:'lock-in-song'}]){
 const f=fixture('showdown','cheeky',{override});
 assert.equal((await f.wake(first)).status,'unavailable');
 assert.deepEqual(f.calls,['discover']);
 assert.equal(f.posts.length,0);
}
for(const [kind,minutes] of [['showdown',5],['box',1]]){
 assert.equal((await fixture(kind,'friendly',{minutes}).wake(first)).status,'unavailable');
}
const show=fixture('showdown');
assert.equal(await show.send('/lock test'),false);
assert.deepEqual(show.calls,['discover']);
assert.deepEqual(show.replies,[]);
assert.deepEqual(show.submissions,[]);
assert.equal((await show.wake(first)).status,'sent');
assert.equal((await show.wake()).status,'idle');
assert.deepEqual(show.art,[]);
assert.deepEqual(show.outcomes,['sent']);
assert.deepEqual(show.posts,[{method:'sendPoll',redirect:'error',data:{
 chat_id:chat,message_thread_id:topic,disable_notification:true,
 question:['🍍 Showdown Saturday',poll.question,voiceLine('cheeky','showdown',roundId)].join('\n'),
 options:[{text:'Choice A'},{text:'Choice B'}],is_anonymous:true,type:'regular',
 allows_multiple_answers:false,open_period:357
}}]);

for(const fault of ['late','inactive','timeout','missing','topic','privacy']){
 const f=fixture('showdown','friendly',{fault});
 assert.equal((await f.wake(first)).status,'review');
 assert.deepEqual(f.outcomes,['uncertain']);
 assert.equal((await f.wake()).status,'idle');
 assert.equal(f.posts.length,['inactive','late'].includes(fault)?0:1);
}
for(const bad of [clue(2,first.body),{seq:2,kind:'reveal',clue:0,body:first.body},clue(1,'{}'),
 clue(1,JSON.stringify({...poll,options:['A','a']})),clue(1,JSON.stringify({...poll,chat_id:42})),
 clue(1,JSON.stringify({...poll,options:['A','B','C']})),clue(1,JSON.stringify({...poll,question:''}))]){
 const f=fixture('showdown');
 assert.equal((await f.wake(bad)).status,'review');
 assert.deepEqual(f.outcomes,['uncertain']);
 assert.equal(f.posts.length,0);
}
console.log('PASS test-only Showdown poll, single dispatch, anonymous options, clock drift, invalid metadata and uncertain delivery');

for(const [kind,game,minutes,tone,title,label] of [
 ['box','lock-in-custom',5,'cheeky','Mystery Box','hidden object'],
 ['lock','lock-in-custom',2,'friendly','Custom Lock In','answer'],
 ['lock','lock-in-movie',5,'classic','Guess the Movie','film title']
]){
 const f=fixture(kind,tone,{game,minutes});
 for(const n of [1,2,3,4,5,6]){
  const dt=(n-1)*minutes*60000;
  assert.equal((await f.wake(clue(n),dt)).status,'sent');
  const {method,data}=f.posts.at(-1);
  assert.equal(method,'sendMessage');
  assert.ok(data.text.includes(title)&&data.text.includes(label)&&data.text.includes('Synthetic hint '+n));
  assert.ok(data.text.includes(voiceLine(tone,({1:'opening',4:'halfway',6:'last'})[n],roundId)));
  assert.equal(data.reply_markup.inline_keyboard[0][0].url,
   'https://t.me/PineappleLoungeBot?start=pine_lock_'+n+'_'+opensAt.toString(36));
  if(n===1||n===6){
   await f.send('/pass');
   assert.ok(f.replies.at(-1).text.includes(voiceLine(tone,n===1?'passed':'finalPass',roundId+'/'+n)));
  }
  if(n===2){
   await f.send('/start pine_lock_2_'+opensAt.toString(36));
   const prompt=f.replies.at(-1);
   assert.ok(prompt.text.includes(title)&&prompt.text.includes(label)&&prompt.reply_markup.force_reply);
   await f.send('Synthetic Answer',{chat:{id:10,type:'private'},date:(opensAt+dt)/1000,
    from:{is_bot:true,username:'PineappleLoungeBot'},text:prompt.text});
   assert.equal(f.submissions.at(-1).guess,'synthetic answer');
   assert.match(f.replies.at(-1).text,/Answer locked on clue 2/);
   assert.ok(f.replies.at(-1).text.includes(voiceLine(tone,'locked',roundId+'/2')));
   assert.doesNotMatch(f.replies.at(-1).text,/synthetic|correct|incorrect|wrong/i);
  }
 }
 assert.deepEqual(f.art,kind==='box'?[]:[game==='lock-in-custom'?'lock-in-custom':'lock-in-or-pass']);
}
for(const [stage,outcome] of [['winner','🏆 1 winner on clue 3!\nCorrect answers · 2'],
 ['joint','🏆 2 joint winners on clue 2!\nCorrect answers · 4'],
 ['none','No answers were locked in.'],['missed','No correct locks this time.']]){
 const body='🍍 LOCK IN OR PASS\nThe answer was Fixture.\n'+outcome;
 const f=fixture('box');
 const result=await f.wake({seq:7,kind:'reveal',clue:0,body},1800000);
 assert.equal(result.status,'sent');
 assert.equal(f.posts[0].data.text,['🍍 Mystery Box · Lock In or Pass',voiceLine('cheeky','reveal',roundId),
  'The answer was Fixture.',outcome,voiceLine('cheeky',stage,roundId)].join('\n'));
 assert.equal(f.posts[0].data.reply_markup,undefined);
}
console.log('PASS selectable voices, Mystery Box, standalone custom timing, spoiler-free private guesses and all four reveal outcomes');
