// Offline only. Both the schedule relay and Telegram are synthetic responses.
import assert from 'node:assert/strict';
import {defaultLines, validBanter, voiceLine} from '../bot-game-voice.mjs';
import {lockGames} from '../bot-lock-in-games.mjs';
import {createScheduledLockBot} from '../components/server/lock-in-scheduled-bot.mjs';
import {trialRelayDigest} from '../components/server/private-teaser-trial-proof.mjs';

const key='c'.repeat(64);
const credentials={ingressNonce:'a'.repeat(64),workerNonce:'b'.repeat(64),operatorDigest:await trialRelayDigest(key)};
const minute=60000,step=120*minute,roundId='lock-fixture';
const winter=Date.parse('2026-12-21T08:00Z'),summer=Date.parse('2027-07-16T07:00Z');
const stages=['opening','halfway','last','locked','passed','finalPass','reveal','winner','joint','none','missed','showdown'];
const banter=Object.fromEntries(stages.map(s=>[s,['Test line for '+s]]));
banter.reveal=['Keep $& literal.'];
for (const stage of stages){
 assert.equal(voiceLine('friendly',stage,'example',banter),banter[stage][0]);
 assert.equal(voiceLine('classic',stage,'example',banter),'');
 const original=defaultLines('cheeky',stage);
 const copy=defaultLines('cheeky',stage);
 copy.length=0;
 assert.deepEqual(defaultLines('cheeky',stage),original);
 assert.ok(original.includes(voiceLine('cheeky',stage,'example',{})));
}
assert.deepEqual(defaultLines('classic','opening'),[]);
assert.ok(validBanter('friendly',{opening:['🍍'.repeat(100)]}));
assert.ok(validBanter('cheeky',{opening:['1','2','3','4','5']}));
assert.equal(validBanter('classic',{opening:['Never']}),false);
const invalid=[null,'string',[],{opening:[]},{opening:['a','a']},{opening:['ok',' ok']},{opening:['1','2','3','4','5','6']},
 {chat_id:['123']},{opening:[null]},{opening:['  ']},{opening:['a\ninvalid']},{opening:['a\u2028invalid']},
 {opening:['a\ud800']},{opening:['🍍'.repeat(101)]},{constructor:['no']}];
for(const bad of invalid) assert.equal(validBanter('cheeky',bad),false);

function windowAt(opensAt,stepMs=step,meta={}){
 const closesAt=opensAt+6*stepMs;
 return {opensAt,stepMs,closesAt,until:closesAt+300000,game:'lock-in-song',roundId,...meta};
}
const styled={kind:'lock',tone:'cheeky',banter};
const first=windowAt(winter,step,styled);
let active,queued,t,requestId=0;
const sent=[],replies=[],submissions=[],ops=[];
const client=createScheduledLockBot({
 credentials,projectUrl:'https://gbmsovbnvokdqxvihyek.supabase.co',token:'offline-host-rehearsal-dummy-token',
 now:()=>t,loadCover:async()=>null,
 fetcher:async(url,{body})=>{
  const {op,params,roundId:bound}=JSON.parse(body);
  const ok=value=>Response.json({ok:true,value});
  ops.push(op);
  if(op==='discover')return ok(active);
  assert.equal(bound,roundId);
  if(op==='submit'){submissions.push(params);return ok(params.guess===null?'passed':'locked');}
  if(op==='claimNext')return ok(queued);
  if(op==='finishSend'){assert.equal(params.outcome,'sent');queued=null;}
  return ok(true);
 },
 telegramFetch:async(url,{body})=>{
  const msg=JSON.parse(body);
  assert.equal(msg.chat_id,-1003721235759);assert.equal(msg.message_thread_id,806);
  sent.push(msg);
  const poll=url.endsWith('/sendPoll')?{type:'regular',is_anonymous:true,allows_multiple_answers:false,options:msg.options}:undefined;
  return Response.json({ok:true,result:{message_id:sent.length,chat:{id:msg.chat_id},message_thread_id:806,poll}});
 }
});
async function wake(config,clue,status='sent',body='Synthetic hint'){
 active=config;
 t=config.opensAt+(clue?clue-1:6)*config.stepMs+3000;
 queued={seq:clue||7,kind:clue?'clue':'reveal',clue,body};
 const count=sent.length;
 const result=await client.clock(new Request('https://fixture.invalid',{method:'POST',headers:{'x-pine-lock-clock':key},body:'{}'}));
 assert.equal((await result.json()).status,status);
 assert.equal(sent.length,count+(status==='sent'?1:0));
 return sent.at(-1);
}
function send(text,reply_to_message){
 return client.route({update_id:++requestId,message:{text,reply_to_message,date:Math.floor(t/1000),from:{id:91,is_bot:false},chat:{type:'private',id:91}}},
  {verifiedWebhook:true,api:async(method,body)=>{
   if(method==='getChatMember')return {status:'member',user:{id:91,is_bot:false}};
   assert.equal(body.chat_id,91);replies.push(body);
  }});
}
for(const bad of invalid)await wake({...first,banter:bad},1,'unavailable');
for(const bad of [{tone:'classic'},{kind:'showdown'},{tagStart:winter},{tagStart:'oops',published:1,publishedAt:winter},
 {published:1,publishedAt:winter},{tagStart:winter,published:1,publishedAt:null},{tagStart:winter,published:7,publishedAt:1},
 {chat_id:1},{workerNonce:'f'.repeat(64)}])await wake({...first,...bad},1,'unavailable');
await wake(windowAt(summer+60*minute),1,'unavailable');
await wake(windowAt(winter,90*minute),1,'unavailable');
assert.ok(ops.every(x=>x==='discover'));
for(const opening of [winter,summer]){
 for(const game of Object.keys(lockGames)){
  const post=await wake(windowAt(opening,step,{game}),1);
  assert.match(post.text,/Next clue at 10:00. Answer at 20:00 UK time/);
  assert.ok(!post.text.includes('Test line'));
 }
 const box=windowAt(opening,step,{...styled,game:'lock-in-custom',kind:'box'});
 for(let i=1;i<=6;i++){
  const post=await wake(box,i);
  assert.ok(post.text.includes('Mystery Box')&&post.text.includes('Clue '+i+' of 6'));
  assert.ok(post.text.includes('Answer at 20:00 UK time.'));
  if(i<6)assert.ok(post.text.includes('Next clue at '+(8+2*i)+':00.'));
  const stage=({1:'opening',4:'halfway',6:'last'})[i];
  if(stage)assert.ok(post.text.includes(banter[stage][0]));
  if(i===1||i===6){
   await send('/pass');
   assert.ok(replies.at(-1).text.includes(banter[i===1?'passed':'finalPass'][0]));
  }
 }
 const final=await wake(box,0,'sent','🍍 LOCK IN OR PASS\nThe answer was Fixture.\n🏆 1 winner on clue 1!');
 assert.ok(final.text.includes('Keep $& literal.')&&final.text.endsWith('Test line for winner'));
}
console.log('PASS twelve-hour UK schedules in GMT and BST, hidden object, all game formats, override validation and private voice');

const poll=windowAt(summer,minute,{...styled,kind:'showdown',game:'lock-in-custom'});
const pollData=JSON.stringify({question:'Pick one',options:['First','Second']});
const sample=await wake(poll,1,'sent',pollData);
assert.match(sample.question,/Test line for showdown/);
const long=await wake({...poll,banter:{showdown:['🍍'.repeat(100)]}},1,'sent',
 JSON.stringify({question:'?'.repeat(120),options:['First','Second']}));
assert.ok(long.question.endsWith('?'.repeat(120))&&long.question.length<=300);

const tag=winter.toString(36);
const button=clue=>'/start pine_lock_'+clue+'_'+tag;
const promptFor=()=>({text:replies.at(-1).text,date:Math.floor(t/1000),from:{is_bot:true,username:'PineappleLoungeBot'},chat:{id:91,type:'private'}});
await wake(first,1);
await send(button(1));
const originalPrompt=promptFor();
const before=submissions.length;
active=null;
assert.equal(await send('/lock Paused'),false);
assert.equal(submissions.length,before);
// Move the next clue back 20 minutes. Existing private prompts and the
// original group button must continue to refer to this first clue.
active=windowAt(winter+20*minute,step,{...styled,tagStart:winter,published:1,publishedAt:winter+2500});
t=active.opensAt+minute;
await send(button(1));
assert.ok(replies.at(-1).reply_markup.force_reply);
await send('Example',originalPrompt);
assert.equal(submissions.at(-1).guess,'example');
assert.ok(replies.at(-1).text.endsWith('Test line for locked'));
await send('/start pine_lock_1_'+active.opensAt.toString(36));
assert.match(replies.at(-1).text,/isn’t open/);
// Bringing clue two forward must not allow the previous button or typed
// answer to be spent on the new clue.
const changed=windowAt(winter-90*minute,step,{...styled,tagStart:winter,published:1,publishedAt:winter+2500});
const newPost=await wake(changed,2);
assert.ok(newPost.reply_markup.inline_keyboard[0][0].url.endsWith('pine_lock_2_'+tag));
await send(button(2));
assert.match(replies.at(-1).text,/isn’t open/);
active={...changed,published:2,publishedAt:t};
await send(button(1));
assert.match(replies.at(-1).text,/isn’t open/);
await send('/lock Example',originalPrompt);
await send('Example',originalPrompt);
assert.equal(submissions.length,before+1);
await send(button(2));
assert.ok(replies.at(-1).reply_markup.force_reply);
await send('New answer',promptFor());
assert.equal(submissions.at(-1).clue,2);
assert.equal(submissions.at(-1).guess,'new answer');
console.log('PASS custom poll voice, original private links after pause, advanced clue timing, stale buttons and prior reply protection');
