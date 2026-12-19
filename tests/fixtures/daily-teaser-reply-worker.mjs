/** Synthetic private reply transport only. No network, credentials, or group destinations. */
import {randomUUID} from 'node:crypto';
const texts=Object.freeze({recorded:'Your guess is recorded. Watch for the host’s reveal.',passed:'Pass recorded.'});
export function createTeaserReplyWorker({environment,store,workerPrincipal,date,now,verifyRecipient,simulateSend}={}){
 if(environment!=='isolated-test'||!store||['claimReply','readyReply','finishReply'].some(k=>typeof store[k]!=='function')||
  [now,verifyRecipient,simulateSend].some(f=>typeof f!=='function'))throw Error('Isolated private reply worker only');
 let last=0;
 function clock(){const t=now();if(!Number.isSafeInteger(t)||t<0)throw Error('Invalid reply clock');return last=Math.max(last,t);}
 return Object.freeze({async runOne(){
  const claim=randomUUID(),r=await store.claimReply(workerPrincipal,date,clock(),claim);
  if(!r)return 'idle';
  if(!Number.isSafeInteger(r.recipient)||r.recipient<=0||!Object.hasOwn(texts,r.kind)||!Number.isInteger(r.attempts)||r.attempts<1||r.attempts>3)throw Error('Unsafe reply intent');
  let outcome='uncertain',delay=0,eligible=false;
  try{eligible=await verifyRecipient(r.recipient)===true;if(!eligible)outcome='failed';}
  catch{outcome='retry';delay=1000;} // no send attempted
  if(eligible){
   if(!await store.readyReply(workerPrincipal,date,r.eventId,claim,clock()))
    return store.finishReply(workerPrincipal,date,r.eventId,claim,clock(),'failed');
   try{
    const sent=await simulateSend(Object.freeze({method:'sendMessage',chat_id:r.recipient,text:texts[r.kind]}),
     {canDispatch:()=>store.readyReply(workerPrincipal,date,r.eventId,claim,clock())});
    if(sent?.status==='sent')outcome='sent';
    else if(sent?.status==='rejected-permanent')outcome='failed';
    else if(sent?.status==='rejected-retry'&&Number.isSafeInteger(sent.retryAfterMs)&&sent.retryAfterMs>=1000&&sent.retryAfterMs<=3600000){outcome='retry';delay=sent.retryAfterMs;}
   }catch{outcome='uncertain';}
  }
  return store.finishReply(workerPrincipal,date,r.eventId,claim,clock(),outcome,delay);
 }});
}
