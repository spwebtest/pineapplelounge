import {deriveTrialRelayProof,verifyTrialRelayProof} from './private-teaser-trial-proof.mjs';
import {createLockInPrivate} from './lock-in-private.mjs';
import {loadGameCover,deliverGamePost} from './game-opening-photo.mjs';
const endpoint='https://iiykbpyfgqnzuhapvubp.supabase.co/functions/v1/pineapple-lock-in-relay-test';
const denied=()=>new Response(null,{status:404});
const reply=(body,status=200)=>Response.json(body,{status,headers:{'cache-control':'no-store'}});
export function createLockInTestBot({config,token,projectUrl,mediaKey,now=Date.now,fetcher=fetch,telegramFetch=fetch,loadCover=loadGameCover}){
 const {opensAt,stepMs,closesAt,until,ingressNonce,workerNonce,operatorDigest}=config;
 const privateRoute=createLockInPrivate({config,now});
 if(projectUrl!=='https://gbmsovbnvokdqxvihyek.supabase.co'||config.enabled!==true||
    closesAt!==opensAt+stepMs*6||until!==closesAt+300000||until-opensAt>7200000||
    !/^[a-f0-9]{64}$/.test(ingressNonce)||typeof token!=='string'||token.length<25)throw Error('Invalid game settings');
 const remote=async(op,params={})=>{
  const nonce=op==='submit'?ingressNonce:workerNonce;
  const proof=await deriveTrialRelayProof(token,nonce,'public-topic');
  if(now()>=until)throw Error('Expired');
  const r=await fetcher(endpoint,{method:'POST',headers:{'Content-Type':'application/json','x-pine-lock-proof':proof},
   body:JSON.stringify({op,params}),redirect:'error',signal:AbortSignal.timeout(6500)});
  if(!r.ok)throw Error('Unavailable');
  const data=await r.json();
  if(data?.ok!==true)throw Error('Declined');
  return data.value;
 };
 const route=(u,{verifiedWebhook,api})=>privateRoute(u,{verifiedWebhook,api,submit:p=>remote('submit',p)});
 function caption(row){
  const n=row.clue;
  const title='🍍 LOCK IN OR PASS · GUESS THE MOVIE';
  const clue='🎬 Clue '+n+' of 6\n'+row.body;
  const how='Tap below and reply to the private prompt with just the film title. You can also send /lock followed by the title, or /pass to skip. No clue number needed.';
  const end=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(closesAt);
  const rules=n===1?'One answer for the whole game. Fewest clues wins, with ties shared. New clue every '+(stepMs===60000?'minute':stepMs/60000+' minutes')+'.':'';
  return [title,clue,how,rules,(n===6?'Last chance! ':'')+'Answer at '+end+' UK time. Keep guesses out of the group.'].filter(Boolean).join('\n\n');
 }
 async function clock(req){
  if(!workerNonce||!operatorDigest||req.method!=='POST'||now()>=until||
    !await verifyTrialRelayProof(req.headers.get('x-pine-lock-clock'),operatorDigest)||
    (await req.text()).trim()!=='{}')return denied();
  try{
   const cover=async()=>{
    try{return await loadCover('lock-in-or-pass',{key:mediaKey,projectUrl,fetcher});}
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
   const text=clue?caption(row):body;
   const art=clue===1&&text.length<=1024?await cover():null;
   try{
    const msg=await deliverGamePost({token,text,cover:art,clue,canDispatch,telegramFetch});
    messageId=msg.message_id;
   }catch{/* Never repeat an ambiguous send. */}
   const done=await remote('finishSend',{seq,claim,outcome:messageId?'sent':'uncertain'});
   const ok=done===true&&messageId!==null;
   return reply({ok,status:ok?'sent':'review',clue,messageId,withPhoto:!!art&&ok});
  }catch{return reply({ok:false,status:'unavailable'},503);}
 }
 return Object.freeze({clock,route});
}
