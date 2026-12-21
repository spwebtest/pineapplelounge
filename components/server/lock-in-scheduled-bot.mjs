// One server-selected test round at a time. The browser cannot call the
// delivery path or supply a destination, game, round, clue or answer here.
import {lockGames} from '../../bot-lock-in-games.mjs';
import {createLockInTestBot} from './lock-in-test-bot.mjs';
import {deriveTrialRelayProof,verifyTrialRelayProof} from './private-teaser-trial-proof.mjs';
const endpoint='https://iiykbpyfgqnzuhapvubp.supabase.co/functions/v1/pineapple-lock-in-relay-test';
const reject=()=>new Response(null,{status:404});
const result=(data,status=200)=>Response.json(data,{status,headers:{'cache-control':'no-store'}});
export function createScheduledLockBot(options){
 const {token,projectUrl,credentials,fetcher=fetch,now=Date.now}=options;
 if(projectUrl!=='https://gbmsovbnvokdqxvihyek.supabase.co'||typeof token!=='string'||token.length<25||
   !/^[a-f0-9]{64}$/.test(credentials?.ingressNonce))throw Error('Invalid test transport');
 const discover=async nonce=>{
  const proof=await deriveTrialRelayProof(token,nonce,'public-topic');
  const response=await fetcher(endpoint,{method:'POST',headers:{'Content-Type':'application/json','x-pine-lock-proof':proof},
    body:JSON.stringify({op:'discover',params:{}}),redirect:'error',signal:AbortSignal.timeout(6500)});
  if(!response.ok)throw Error('Lookup failed');
  const body=await response.json(),r=body.value;
  if(body.ok!==true)throw Error('Declined');
  if(r===null)return null;
  // New optional fields are independently validated by lockInVariant.
  // Keep the allowlist tight before merging the window with credentials.
  const optional=['banter','tagStart','published','publishedAt'];
  const fields=Object.keys(r).filter(k=>!optional.includes(k)).sort().join(',');
  if(!['closesAt,game,opensAt,roundId,stepMs,until','closesAt,game,kind,opensAt,roundId,stepMs,tone,until'].includes(fields)||
   !Object.hasOwn(lockGames,r.game)||
   ![r.opensAt,r.stepMs,r.closesAt,r.until].every(Number.isSafeInteger)||r.opensAt%60000!==0||
   ![1,2,5,10,15,30,60,120].includes(r.stepMs/60000)||r.closesAt!==r.opensAt+6*r.stepMs||
   r.until!==r.closesAt+300000||now()<r.opensAt||now()>=r.until)throw Error('Invalid window');
  return createLockInTestBot({...options,config:{...credentials,...r,enabled:true,environment:'isolated-test'}});
 };
 const clock=async req=>{
  if(req.method!=='POST'||!credentials.workerNonce||credentials.workerNonce===credentials.ingressNonce||
    !await verifyTrialRelayProof(req.headers.get('x-pine-lock-clock'),credentials.operatorDigest)||
    (await req.clone().text()).trim()!=='{}')return reject();
  try{
   const active=await discover(credentials.workerNonce);
   return active?await active.clock(req):result({ok:true,status:'idle'});
  }catch{return result({ok:false,status:'unavailable'},503);}
 };
 const route=async(update,services)=>{
  const m=update?.message;
  if(services?.verifiedWebhook!==true||m?.chat?.type!=='private'||typeof m.text!=='string'||
    (!/^\s*\/(?:lock(?:\s|$)|pass(?:\s|$)|start\s+pine_lock_)/i.test(m.text)&&
     !(m.reply_to_message?.from?.is_bot===true&&/^🍍 [^\n]+ · Clue [1-6] of 6\n/.test(m.reply_to_message?.text))))return false;
  try{
   const active=await discover(credentials.ingressNonce);
   return active?await active.route(update,services):false;
  }catch{return false;}
 };
 return Object.freeze({clock,route});
}
