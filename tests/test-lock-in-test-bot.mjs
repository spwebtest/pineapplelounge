// Real game-opening-photo delivery and private routing. Only the three network
// boundaries (cover, relay, Telegram) are replaced by local synthetic data.
import assert from 'node:assert/strict';
import {createLockInTestBot} from '../components/server/lock-in-test-bot.mjs';
import {deriveTrialRelayProof,trialRelayDigest} from '../components/server/private-teaser-trial-proof.mjs';
import {lockGames} from '../bot-lock-in-games.mjs';

const token='fixture-for-lock-in-offline-test',operator='c'.repeat(64);
const ingressNonce='a'.repeat(64),workerNonce='b'.repeat(64);
const ingress=await deriveTrialRelayProof(token,ingressNonce,'public-topic');
const worker=await deriveTrialRelayProof(token,workerNonce,'public-topic');
const projectUrl='https://gbmsovbnvokdqxvihyek.supabase.co',mediaKey='synthetic-cover-access-only';
const opensAt=Date.parse('2026-07-01T12:00:00Z'),stepMs=60000,closesAt=opensAt+6*stepMs,until=closesAt+300000;
const config={environment:'isolated-test',enabled:true,roundId:'lock-test',opensAt,stepMs,closesAt,until,
 ingressNonce,workerNonce,operatorDigest:await trialRelayDigest(operator)};
const chat=-1003721235759,topic=806,player=23456781;
const final='The answer was Example Film. One winner on clue 2.';
function fixture(fault='',game,minutes=1){
 const stepMs=minutes*60000,closesAt=opensAt+stepMs*6;
 const settings={...config,stepMs,closesAt,until:closesAt+300000};
 if(game!==undefined)Object.assign(settings,{game,roundId:'lock-scheduled-'+game});
 let now=opensAt-1000,queued=null,claimed=null,held=false,published=0,art=0;
 const calls=[],publicPosts=[],privatePosts=[],submissions=[],outcomes=[],members=[];
 async function fetcher(url,opts){
  assert.equal(url,'https://iiykbpyfgqnzuhapvubp.supabase.co/functions/v1/pineapple-lock-in-relay-test');
  assert.equal(opts.redirect,'error');
  const request=JSON.parse(opts.body);
  const {op,params}=request;
  assert.deepEqual(request,game===undefined?{op,params}:{op,params,roundId:settings.roundId});
  assert.equal(opts.headers['x-pine-lock-proof'],op==='submit'?ingress:worker);
  calls.push(op);
  const ok=value=>Response.json({ok:true,value});
  if(op==='submit'){
   submissions.push(params);
   return ok(params.guess===null?'passed':'locked');
  }
  if(op==='tick'){
   assert.deepEqual(params,{});
   if(held||queued||published>=7||now<opensAt+published*stepMs)return ok(false);
   const seq=published+1;
   queued=seq===7?{seq,clue:0,kind:'reveal',body:game?'🍍 LOCK IN OR PASS\n'+final:final}:{seq,clue:seq,kind:'clue',body:fault==='long'?'x'.repeat(900):'Fixture '+seq};
   return ok(true);
  }
  if(op==='claimNext'){
   if(!queued||claimed)return ok(null);
   assert.match(params.claim,/^[0-9a-f-]{36}$/);
   claimed=params.claim;
   return ok(queued);
  }
  assert.equal(params.seq,queued.seq);
  assert.equal(params.claim,claimed);
  if(op==='readySend'){
   if(fault==='late')now+=stepMs;
   return ok(fault!=='inactive');
  }
  assert.equal(op,'finishSend');
  outcomes.push(params.outcome);
  if(params.outcome==='uncertain')held=true;
  else published++;
  queued=claimed=null;
  return ok(true);
 }
 async function loadCover(artwork,options){
  assert.equal(artwork,game===undefined?'lock-in-or-pass':lockGames[game].artwork);
  assert.equal(options.projectUrl,projectUrl);
  assert.equal(options.key,mediaKey);
  art++;
  if(fault==='unassigned')return null;
  if(fault==='missing')throw Error('private storage failure');
  return new Blob(['fixture image'],{type:'image/png'});
 }
 async function telegramFetch(url,opts){
  const photo=opts.body instanceof FormData;
  const body=photo?Object.fromEntries(opts.body):JSON.parse(opts.body);
  assert.equal(url,'https://api.telegram.org/bot'+token+(photo?'/sendPhoto':'/sendMessage'));
  assert.equal(opts.method,'POST');assert.equal(opts.redirect,'error');
  assert.equal(String(body.chat_id),String(chat));
  assert.equal(String(body.message_thread_id),String(topic));
  assert.equal(String(body.disable_notification),'true');
  if(photo){
   assert.equal(body.photo.type,'image/png');
   assert.equal(await body.photo.text(),'fixture image');
   assert.equal(body.photo.name,'pineapple-games.png');
  }
  publicPosts.push({photo,text:body.caption??body.text,markup:photo?JSON.parse(body.reply_markup):body.reply_markup});
  if(fault==='lost')throw Error('private network failure');
  return Response.json({ok:true,result:{chat:{id:chat},message_id:publicPosts.length,
   message_thread_id:fault==='wrong-topic'?111:topic,photo:photo&&fault!=='no-photo'?[{}]:undefined}});
 }
 const api=async(method,body)=>{
  if(method==='getChatMember'){
   members.push(body);
   return {user:{id:body.user_id,is_bot:false},status:body.user_id===player?'member':'left'};
  }
  assert.equal(method,'sendMessage');
  privatePosts.push(body);
 };
 const bot=createLockInTestBot({token,config:settings,mediaKey,projectUrl,now:()=>now,fetcher,telegramFetch,loadCover});
 return {
  calls,publicPosts,privatePosts,submissions,outcomes,members,get covers(){return art;},
  at:t=>{now=t;},
  wake:(auth=operator,body='{}')=>bot.clock(new Request('https://fixture.invalid',{method:'POST',
   headers:{'x-pine-lock-clock':auth},body})),
  input:(update_id,text,changes={},verifiedWebhook=true)=>bot.route({update_id,message:{
   date:Math.floor(now/1000),chat:{type:'private',id:player},from:{id:player,is_bot:false},text,...changes}},
   {verifiedWebhook,api})
 };
}

const f=fixture();
assert.equal((await f.wake(ingress)).status,404);
assert.equal((await f.wake(worker)).status,404);
assert.equal((await f.wake(operator,'{"op":"reveal"}')).status,404);
assert.equal(await f.input(1,'/lock 1 Secret'),false);
assert.deepEqual(f.calls,[]);
assert.deepEqual(await (await f.wake()).json(),{ok:true,status:'ready',withPhoto:true});
assert.equal(f.covers,1);assert.deepEqual(f.calls,['tick']);assert.equal(f.publicPosts.length,0);
for(let i=1;i<=6;i++){
 f.at(opensAt+(i-1)*stepMs);
 const result=await (await f.wake()).json();
 assert.deepEqual(result,{ok:true,status:'sent',clue:i,messageId:i,withPhoto:i===1});
 const post=f.publicPosts[i-1];
 assert.equal(post.photo,i===1);
 assert.ok(post.text.includes('Clue '+i+' of 6'));
 assert.ok(post.text.includes('Fixture '+i));
 assert.ok(post.text.includes('/lock followed by your answer')&&post.text.includes('/pass to skip'));
 assert.match(post.text,/No clue number needed/);
 assert.ok(post.text.includes('13:06 UK time'));
 assert.equal(post.markup.inline_keyboard[0][0].url,'https://t.me/PineappleLoungeBot?start=pine_lock_'+i);
 assert.equal((await (await f.wake()).json()).status,'idle');
 assert.equal(f.publicPosts.length,i);
 if(i===1){
  assert.equal(await f.input(1,'/lock 1 Secret',{chat:{type:'supergroup',id:chat},message_thread_id:topic}),false);
  assert.equal(await f.input(2,'/lock 1 Secret',{},false),false);
  assert.equal(await f.input(3,'/lock 1 Secret',{forward_origin:{}}),false);
  assert.equal(f.members.length,0);
  await f.input(4,'/lock 1 Secret',{chat:{type:'private',id:42},from:{id:42,is_bot:false}});
  assert.equal(f.privatePosts.length,0);
  await f.input(5,'/start pine_lock_1');
  assert.equal(f.submissions.length,0);
  await f.input(6,'/pass');
  assert.match(f.privatePosts.at(-1).text,/passed clue 1/);
  assert.deepEqual(f.submissions[0],{eventId:'telegram:6',playerId:player,clue:1,sentAt:opensAt,guess:null});
 }
 if(i===2){
  await f.input(7,'/lock home alone');
  assert.deepEqual(f.submissions[1],{eventId:'telegram:7',playerId:player,clue:2,sentAt:opensAt+stepMs,guess:'home alone'});
  assert.match(f.privatePosts.at(-1).text,/locked on clue 2/);
 }
}
assert.equal(f.covers,2);
assert.ok(f.privatePosts.every(p=>p.chat_id===player&&p.disable_notification===true));
assert.ok(f.members.every(p=>p.chat_id===chat));
assert.doesNotMatch(JSON.stringify(f.privatePosts),/home alone|example film|correct/i);
assert.doesNotMatch(JSON.stringify(f.publicPosts),/home alone|example film|23456781|synthetic-cover-access/i);
f.at(closesAt);
assert.equal(await f.input(8,'/lock 6 Secret'),false);
assert.deepEqual(await (await f.wake()).json(),{ok:true,status:'sent',clue:0,messageId:7,withPhoto:false});
assert.deepEqual(f.publicPosts[6],{text:final,photo:false,markup:undefined});
assert.equal((await (await f.wake()).json()).status,'idle');
assert.deepEqual(f.outcomes,Array(7).fill('sent'));
f.at(until);assert.equal((await f.wake()).status,404);
console.log('PASS Lock In preflight, photo, six private links, private locking and passing, text reveal, duplicates and expiry');

for(const fault of ['missing','unassigned','long']){
 const b=fixture(fault);
 if(fault!=='long')assert.deepEqual(await (await b.wake()).json(),{ok:true,status:'ready',withPhoto:false});
 b.at(opensAt);
 assert.deepEqual(await (await b.wake()).json(),{ok:true,status:'sent',clue:1,messageId:1,withPhoto:false});
 assert.deepEqual(b.outcomes,['sent']);
 assert.equal(b.publicPosts.length,1);
 assert.equal(b.publicPosts[0].photo,false);
 assert.match(b.publicPosts[0].markup.inline_keyboard[0][0].url,/pine_lock_1$/);
 if(fault==='long')assert.equal(b.covers,0);
}
for(const fault of ['lost','no-photo','wrong-topic','inactive','late']){
 const b=fixture(fault);b.at(opensAt);
 assert.deepEqual(await (await b.wake()).json(),{ok:false,status:'review',clue:1,messageId:null,withPhoto:false});
 assert.equal((await (await b.wake()).json()).status,'idle');
 assert.deepEqual(b.outcomes,['uncertain']);
 assert.equal(b.publicPosts.length,['lost','no-photo','wrong-topic'].includes(fault)?1:0);
}
console.log('PASS missing art or long caption uses text, uncertain Telegram uploads never trigger a duplicate send');

const variants=['lock-in-movie','lock-in-scotty','lock-in-celebrity','lock-in-mystery-monday','lock-in-mystery-member','lock-in-song','lock-in-custom'];
assert.deepEqual(Object.keys(lockGames).sort(),[...variants].sort());
assert.throws(()=>fixture('','lock-in-unknown'),/Unsupported/);
assert.throws(()=>fixture('',variants[0],61),/Invalid game settings/);
for(const [index,slug] of variants.entries()){
 const minutes=[1,2,5,10,15,30,60][index],step=minutes*60000;
 const game=lockGames[slug],b=fixture('',slug,minutes);
 const tag=opensAt.toString(36);
 const showClock=n=>new Date(opensAt+n*step+3600000).toISOString().slice(11,16); // July BST
 for(let n=1;n<=6;n++){
  b.at(opensAt+(n-1)*step);
  assert.deepEqual(await (await b.wake()).json(),{ok:true,status:'sent',clue:n,messageId:n,withPhoto:n===1});
  const post=b.publicPosts[n-1];
  assert.ok(post.text.includes(game.title)&&post.text.includes(game.answerLabel));
  assert.ok(post.text.includes('Clue '+n+' of 6'));
  assert.ok(post.text.includes('Answer at '+showClock(6)+' UK time'));
  assert.ok(post.text.includes(n===6?'Last chance!':'Next clue at '+showClock(n)));
  assert.doesNotMatch(post.text,/Example Film|fixture guess/i);
  if(slug!=='lock-in-movie')assert.doesNotMatch(post.text,/film title|guess the movie/i);
  const payload='pine_lock_'+n+'_'+tag;
  assert.equal(post.markup.inline_keyboard[0][0].url,'https://t.me/PineappleLoungeBot?start='+payload);
  if(n===1){
   await b.input(201,'/start '+payload);
   assert.ok(b.privatePosts.at(-1).text.includes(game.title));
   assert.equal(b.privatePosts.at(-1).reply_markup.force_reply,true);
   await b.input(202,'/pass');
   assert.equal(b.submissions.at(-1).guess,null);
  }
  if(n===2){
   await b.input(203,'/lock Fixture  GUESS');
   assert.deepEqual(b.submissions.at(-1),{eventId:'telegram:203',playerId:player,clue:n,sentAt:opensAt+step,guess:'fixture guess'});
   assert.match(b.privatePosts.at(-1).text,/locked on clue 2/);
   assert.doesNotMatch(b.privatePosts.at(-1).text,/fixture guess|correct|wrong/i);
  }
 }
 b.at(opensAt+6*step);
 assert.equal(await b.input(204,'/lock too late'),false);
 assert.deepEqual(await (await b.wake()).json(),{ok:true,status:'sent',clue:0,messageId:7,withPhoto:false});
 const reveal=b.publicPosts.at(-1);
 assert.ok(reveal.text.includes(game.title)&&reveal.text.endsWith(final));
 assert.equal(reveal.markup,undefined);
 assert.equal(b.submissions.length,2);
 assert.equal(b.covers,1);
 assert.deepEqual(b.outcomes,Array(7).fill('sent'));
}
console.log('PASS all seven games, artwork selection, round-bound relay payloads and private buttons, one minute to one hour per clue, UK timing and anonymous reveals');
