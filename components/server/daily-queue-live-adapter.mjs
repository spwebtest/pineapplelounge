/** Server-only candidate for a bounded real-topic rehearsal. Default off.
 * The original webhook must authenticate Telegram before calling routeVerified.
 * The independent runner authenticates an operator/scheduler before each step.
 * No production schedule, user-selected destination or Telegram token crosses relay.
 */
import {createDailyQueueClient} from './daily-queue-client.mjs';
import {createDailyQueueWindow} from './daily-queue-window.mjs';
import {trialRelayDigest,verifyTrialRelayProof} from './private-teaser-trial-proof.mjs';
const stage='https://iiykbpyfgqnzuhapvubp.supabase.co/functions/v1/pineapple-daily-queue-relay-test';
const original='https://gbmsovbnvokdqxvihyek.supabase.co';
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const enc=new TextEncoder();
const response=(status,value)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
export async function deriveDailyRelayProofs(token,nonce){
 if(typeof token!=='string'||token.length<25||!hex(nonce))throw Error('Invalid daily relay capability');
 const key=await crypto.subtle.importKey('raw',enc.encode(token),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const sign=async role=>Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode('pineapple-daily-'+role+'-v1:'+nonce))),b=>b.toString(16).padStart(2,'0')).join('');
 const ingress=await sign('ingress'),worker=await sign('worker');
 return Object.freeze({ingress,worker,ingressDigest:await trialRelayDigest(ingress),workerDigest:await trialRelayDigest(worker)});
}
export async function createDailyQueueLiveAdapter({environment,enabled=false,projectUrl,token,nonce,scope,excludedChatIds,releaseAt,closeAt,until,operatorDigest,api,fetcher=fetch,now=Date.now}={}){
 if(environment!=='isolated-test'||projectUrl!==original||typeof enabled!=='boolean'||typeof api!=='function'||typeof fetcher!=='function'||typeof now!=='function'||!hex(operatorDigest)||
 !Number.isSafeInteger(until)||until<=closeAt||until-closeAt>3600000||until-releaseAt>86400000||!scope||Object.keys(scope).sort().join(',')!=='revision,roundId,testChatId,topicId'||scope.topicId!==806)throw Error('Explicit isolated daily deployment required');
 const approved=createDailyQueueWindow({environment,active:enabled,...scope,releaseAt,closeAt});
 const proofs=await deriveDailyRelayProofs(token,nonce);
 const active=()=>enabled&&now()<until&&now()>=releaseAt;
 const call=proof=>async body=>{
  if(!active())throw Error('Daily relay inactive');
  const r=await fetcher(stage,{method:'POST',headers:{'Content-Type':'application/json','x-pine-daily-relay-proof':proof},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(8000)});
  if(r.status!==200)throw Error('Daily relay unavailable');
  return r.json();
 };
 const client=createDailyQueueClient({environment,enabled,teaser:approved,excludedChatIds,allMembers:true,until,now,api,callIngress:call(proofs.ingress),callWorker:call(proofs.worker)});
 return Object.freeze({
  async routeVerified(update,verification){
   if(!active()||verification?.verifiedWebhook!==true)return {handled:false};
   return client.route(update,verification);
  },
  async run(req){
   try{
    if(!active()||req.method!=='POST'||!await verifyTrialRelayProof(req.headers.get('x-pine-daily-operator-proof'),operatorDigest))return response(404,{ok:false});
    // No request parameters: the sealed configuration is the sole scope.
    if((await req.text()).trim()!=='{}')return response(400,{ok:false});
    if(!active())return response(404,{ok:false});
    const {tick,delivery}=await client.step();
    return response(200,{ok:true,tick,delivery});
   }catch{return response(503,{ok:false})}
  }
 });
}
