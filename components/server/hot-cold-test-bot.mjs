// Original bot project only. The Telegram token never crosses to the test DB.
import {deriveTrialRelayProof,verifyTrialRelayProof} from './private-teaser-trial-proof.mjs';
import {createDurableHotColdTopic} from './durable-hot-cold-topic.mjs';
import {createHotColdOutbox} from './hot-cold-outbox.mjs';
import {createTrialTransport} from './calendar-trial-transport.mjs';
import {testScope} from './hot-cold-test-scope.mjs';
const endpoint='https://iiykbpyfgqnzuhapvubp.supabase.co/functions/v1/pineapple-hot-cold-relay-test';
const deny=()=>new Response(null,{status:404});
const report=(payload,status=200)=>Response.json(payload,{status,headers:{'cache-control':'no-store'}});

export function createHotColdTestBot({config,projectUrl,token,aliases=[],now=Date.now,fetcher=fetch,telegramFetch=fetch,openingPhoto}){
 const scope=testScope(config);
 const {ingressNonce,workerNonce,operatorDigest}=config;
 if(projectUrl!=='https://gbmsovbnvokdqxvihyek.supabase.co'||ingressNonce===workerNonce||
    ![ingressNonce,workerNonce].every(v=>/^[a-f0-9]{64}$/.test(v)))throw Error('Invalid isolated bot');
 const known=new Set(aliases);
 const active=()=>now()>=scope.opensAt&&now()<scope.until;
 const transport=()=>createTrialTransport({token,releaseAt:scope.opensAt,closeAt:scope.deadline,
  until:scope.until,now,fetcher:telegramFetch,openingPhoto});
 async function relay(body){
  const proof=await deriveTrialRelayProof(token,body.op==='accept'?ingressNonce:workerNonce,'public-topic');
  if(!active())throw Error('Expired');
  const res=await fetcher(endpoint,{method:'POST',headers:{'Content-Type':'application/json','x-pine-temperature':proof},
   body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(7000)});
  if(!res.ok)throw Error('Relay unavailable');
  const data=await res.json();
  if(data?.ok!==true)throw Error('Operation unavailable');
  return data;
 }
 // The shared webhook verifies Telegram first. Screen out all other topics,
 // bot commands, unrelated chatter and delayed updates before membership lookup.
 async function route(update,{verifiedWebhook=false,member}={}){
  const m=update?.message;
  if(!verifiedWebhook||!active()||now()>=scope.deadline||m?.chat?.id!==scope.testChatId||
     m.message_thread_id!==scope.topicId||typeof m.text!=='string'||m.text.length>140||
     !Number.isSafeInteger(m.date)||m.date*1000<scope.opensAt||m.date*1000>now())return false;
  const text=m.text.normalize('NFKC').trim().replace(/[.!?]+$/u,'').trim().replace(/\s+/gu,' ').toLowerCase();
  if(!known.has(text)||text.startsWith('/'))return false;
  const sender=transport();
  const receive=createDurableHotColdTopic({...scope,hostId:null,now});
  return receive({...update,message:{...m,text}},{verifiedWebhook,relay,
   api:async(method,p)=>{
    if(method==='getChatMember'&&p.chat_id===scope.testChatId)return member(p);
    return sender.api(method,p);
   }});
 }
 // A call may drain only intents created inside the isolated database. A
 // successful transport receipt is required before a guess can be accepted.
 async function clock(req){
  if(req.method!=='POST'||!active()||
     !await verifyTrialRelayProof(req.headers.get('x-pine-temperature-clock'),operatorDigest))return deny();
  if((await req.text()).trim()!=='{}')return deny();
  const sender=transport();
  const invoke=async(op,params)=>(await relay({op,params})).value;
  let messageId=null;
  try{
   if(now()>=scope.deadline)await invoke('deadline',{roundId:scope.roundId});
   const run=createHotColdOutbox({...scope,now,
    store:{claimNext:p=>invoke('claimNext',p),readySend:p=>invoke('readySend',p),finishSend:p=>invoke('finishSend',p)},
    send:async(payload,{canDispatch,kind})=>{
     if(!await canDispatch())throw Error('Expired claim');
     const receipt=await sender.api('sendMessage',payload,{canDispatch,kind});
     messageId=receipt.message_id;
     return receipt;
    }});
   let status='idle';
   for(let n=0;n<4;n++){
    const result=await run();
    if(result==='idle')break;
    status=result;
    if(result!=='sent')break;
   }
   return report({ok:status==='idle'||status==='sent',status,transport:sender.diagnostic(),messageId});
  }catch{return report({ok:false,status:'review',transport:sender.diagnostic()},503);}
 }
 return Object.freeze({route,clock});
}
