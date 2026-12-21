import {deriveTrialRelayProof,verifyTrialRelayProof} from './private-teaser-trial-proof.mjs';
import {createLockInPrivate,lockInVariant} from './lock-in-private.mjs';
import {loadGameCover,deliverGamePost,deliverShowdownPoll} from './game-opening-photo.mjs';
import {voiceLine} from '../../bot-game-voice.mjs';
const endpoint='https://iiykbpyfgqnzuhapvubp.supabase.co/functions/v1/pineapple-lock-in-relay-test';
const denied=()=>new Response(null,{status:404});
const reply=(body,status=200)=>Response.json(body,{status,headers:{'cache-control':'no-store'}});
export function createLockInTestBot({config,token,projectUrl,mediaKey,now=Date.now,fetcher=fetch,telegramFetch=fetch,loadCover=loadGameCover}){
 const {roundId,opensAt,stepMs,closesAt,until,ingressNonce,workerNonce,operatorDigest}=config;
 const privateRoute=createLockInPrivate({config,now});
 const game=lockInVariant(config);
 const scheduled=config.game!==undefined;
 if(projectUrl!=='https://gbmsovbnvokdqxvihyek.supabase.co'||config.enabled!==true||
    closesAt!==opensAt+stepMs*6||until!==closesAt+300000||(stepMs>3600000&&stepMs!==7200000)||
    !/^[a-f0-9]{64}$/.test(ingressNonce)||typeof token!=='string'||token.length<25)throw Error('Invalid game settings');
 const remote=async(op,params={})=>{
  const nonce=op==='submit'?ingressNonce:workerNonce;
  const proof=await deriveTrialRelayProof(token,nonce,'public-topic');
  if(now()>=until)throw Error('Expired');
  const r=await fetcher(endpoint,{method:'POST',headers:{'Content-Type':'application/json','x-pine-lock-proof':proof},
   body:JSON.stringify(scheduled?{op,params,roundId}:{op,params}),redirect:'error',signal:AbortSignal.timeout(6500)});
  if(!r.ok)throw Error('Unavailable');
  const data=await r.json();
  if(data?.ok!==true)throw Error('Declined');
  return data.value;
 };
 const route=(u,{verifiedWebhook,api})=>privateRoute(u,{verifiedWebhook,api,submit:p=>remote('submit',p)});
 const poll=config.kind==='showdown';
 const title='🍍 '+game.title+(poll||/lock[ -]in/i.test(game.title)?'':' · Lock In or Pass');
 const line=stage=>voiceLine(config.tone,stage,roundId,config.banter);
 const ukClock=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 function caption(row){
  const n=row.clue;
  const clue='Clue '+n+' of 6\n'+row.body;
  const how='Tap below and reply privately with just the '+game.answerLabel+'. You can also send /lock followed by your answer, or /pass to skip. No clue number needed.';
  const rules=n===1?'One answer for the whole game. The earliest correct clue wins. Ties share the win.':'';
  const next=n===6?'Last chance! ':'Next clue at '+ukClock.format(opensAt+n*stepMs)+'. ';
  const banter=n===1?line('opening'):n===4?line('halfway'):n===6?line('last'):'';
  return [title,banter,clue,how,rules,next+'Answer at '+ukClock.format(closesAt)+' UK time.'].filter(Boolean).join('\n\n');
 }
 function reveal(body){
  if(!scheduled)return body;
  // The database alone decides the outcome. Preserve its answer, winning
  // clue and counts, and add a celebration only for an actual winner.
  const result=body.split('\n')[2];
  const stage=result==='No answers were locked in.'?'none':result==='No correct locks this time.'?'missed':
   /^🏆 1 winner on clue [1-6]!$/.test(result)?'winner':/^🏆 \d+ joint winners on clue [1-6]!$/.test(result)?'joint':null;
  const header=[title,line('reveal')].filter(Boolean).join('\n');
  const text=body.replace(/^🍍 LOCK IN OR PASS\n/,()=>header+'\n');
  return [text,stage&&line(stage)].filter(Boolean).join('\n');
 }
 async function showdown(row,canDispatch){
  if(row.kind!=='clue'||row.clue!==1)throw Error('Invalid poll slot');
  const data=JSON.parse(row.body);
  if(Object.keys(data).sort().join(',')!=='options,question'||typeof data.question!=='string'||
     !data.question.trim()||data.question.length>120||/[\r\n\0]/.test(data.question))throw Error('Invalid poll');
  const base=title+'\n'+data.question;
  const withLine=[base,line('showdown')].filter(Boolean).join('\n');
  // A long emoji-heavy aside must never truncate or prevent the vote.
  const question=withLine.length<=300?withLine:base;
  return deliverShowdownPoll({token,question,choices:data.options,closesAt,now,canDispatch,telegramFetch});
 }
 async function clock(req){
  if(!workerNonce||!operatorDigest||req.method!=='POST'||now()>=until||
    !await verifyTrialRelayProof(req.headers.get('x-pine-lock-clock'),operatorDigest)||
    (await req.text()).trim()!=='{}')return denied();
  try{
   const cover=async()=>{
    if(!game.artwork)return null;
    try{return await loadCover(game.artwork,{key:mediaKey,projectUrl,fetcher});}
    catch{return null;}
   };
   if(now()<opensAt){
    const preflight=await remote('tick');
    const art=await cover();
    return reply({ok:preflight===false,status:'ready',withPhoto:!!art});
   }
   await remote('tick');
   const claim=crypto.randomUUID();
   const row=await remote('claimNext',{claim});
   if(row===null)return reply({ok:true,status:'idle'});
   const {seq,kind,clue,body}=row;
   if(!Number.isSafeInteger(seq)||seq<1||!Number.isInteger(clue)||
      !(kind==='clue'&&clue>=1&&clue<=6||kind==='reveal'&&clue===0)||
      typeof body!=='string'||!body.trim()||body.length>1000)throw Error('Bad intent');
   const valid=()=>{
    const t=now();
    return clue===0?t>=closesAt&&t<until:t>=opensAt+(clue-1)*stepMs&&t<opensAt+clue*stepMs;
   };
   const canDispatch=async()=>valid()&&await remote('readySend',{seq,claim})===true&&valid();
   let messageId=null;
   const text=poll?'':clue?caption(row):reveal(body);
   const art=!poll&&clue===1&&text.length<=1024?await cover():null;
   try{
    const msg=poll?await showdown(row,canDispatch):
     await deliverGamePost({token,text,cover:art,clue,roundTag:game.roundTag,canDispatch,telegramFetch});
    messageId=msg.message_id;
   }catch{/* Never repeat an ambiguous send. */}
   const done=await remote('finishSend',{seq,claim,outcome:messageId?'sent':'uncertain'});
   const ok=done===true&&messageId!==null;
   return reply({ok,status:ok?'sent':'review',clue,messageId,withPhoto:!!art&&ok});
  }catch{return reply({ok:false,status:'unavailable'},503);}
 }
 return Object.freeze({clock,route});
}
