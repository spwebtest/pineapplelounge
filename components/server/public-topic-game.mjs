/** Public-topic play is deliberately separate from private lock-in gameplay.
 * Ordinary guesses in the approved test topic; no per-guess message or raw guess retention.
 * Persistent adapter must atomically accept/deduplicate events and queue first-correct notice.
 */
const goodId=n=>Number.isSafeInteger(n)&&n>0;
const norm=s=>s.normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase();
const NOTICE='👀 Someone has got it right! Keep guessing — the answer will be revealed when the round closes.';
export function createPublicTopicGame({environment,enabled=false,testChatId,topicId,roundId,allowedIds,allMembers=false,until,now=Date.now,verifyMember,store}={}){
 if(environment!=='isolated-test'||typeof enabled!=='boolean'||!Number.isSafeInteger(testChatId)||testChatId>=0||!goodId(topicId)||
    typeof roundId!=='string'||!/^[a-z0-9-]{1,64}$/.test(roundId)||typeof allMembers!=='boolean'||!Array.isArray(allowedIds)||(!allMembers&&!allowedIds.length)||allowedIds.some(x=>!goodId(x))||
    !Number.isSafeInteger(until)||typeof now!=='function'||typeof verifyMember!=='function'||!store||typeof store.accept!=='function')throw Error('Explicit public test topic scope required');
 const playerIds=new Set(allowedIds);
 return async (u,{verifiedWebhook=false}={})=>{
  if(!enabled||verifiedWebhook!==true||now()>=until)return {handled:false};
  const m=u?.message;
  if(!m||m.chat?.id!==testChatId||m.chat?.type!=='supergroup'||m.message_thread_id!==topicId||!goodId(m.from?.id)||(!allMembers&&!playerIds.has(m.from.id))||m.from.is_bot!==false||m.sender_chat||m.forward_origin||!Number.isSafeInteger(u.update_id)||u.update_id<0||typeof m.text!=='string')return {handled:false};
  const guess=norm(m.text);
  if(!guess||guess.length>256||guess.startsWith('/'))return {handled:false};
  try{
   if(!await verifyMember(m.from.id))return {handled:false};
   await store.accept({roundId,eventId:'telegram:'+u.update_id,playerId:m.from.id,guess});
   return {handled:true}; // no correctness, answer or receipt returned to player
  }catch{return {handled:true};} // no raw errors or guesses logged
 };
}
export function createPublicTopicNoticeWorker({environment,enabled=false,testChatId,topicId,roundId,until,now=Date.now,store,send,makeClaim=()=>crypto.randomUUID()}={}){
 if(environment!=='isolated-test'||typeof enabled!=='boolean'||!Number.isSafeInteger(testChatId)||testChatId>=0||!goodId(topicId)||!Number.isSafeInteger(until)||typeof roundId!=='string'||typeof send!=='function'||!store||['claimNotice','readyNotice','finishNotice'].some(k=>typeof store[k]!=='function'))throw Error('Explicit public test notice scope required');
 return async()=>{
  if(!enabled||now()>=until)return 'idle';
  const claim=makeClaim();const claimed=await store.claimNotice({roundId,claim});
  if(claimed!==true)return 'idle';
  if(now()>=until||!await store.readyNotice({roundId,claim}))return 'held';
  let outcome='uncertain';
  try{const m=await send({chat_id:testChatId,message_thread_id:topicId,text:NOTICE,disable_notification:true},{canDispatch:()=>now()<until?store.readyNotice({roundId,claim}):false});
   if(m?.chat?.id===testChatId&&m.message_thread_id===topicId&&goodId(m.message_id))outcome='sent';
  }catch{/* Ambiguous send is held, not retried. */}
  await store.finishNotice({roundId,claim,outcome});return outcome;
 };
}
