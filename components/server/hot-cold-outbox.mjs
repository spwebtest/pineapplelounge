/** Durable feedback worker. The trusted adapter owns scope and atomic claims.
 * A failed/ambiguous external send is held, never blind-retried. */
export function createHotColdOutbox({environment,testChatId,topicId,roundId,until,now=Date.now,store,send,makeClaim=()=>crypto.randomUUID()}={}){
 if(environment!=='isolated-test'||!Number.isSafeInteger(testChatId)||testChatId>=0||!Number.isSafeInteger(topicId)||topicId<=0||typeof roundId!=='string'||!Number.isSafeInteger(until)||typeof now!=='function'||typeof send!=='function'||!store||['claimNext','readySend','finishSend'].some(k=>typeof store[k]!=='function'))throw Error('Explicit test-only outbox required');
 return async()=>{
  if(now()>=until)return 'idle';
  const claim=makeClaim(),row=await store.claimNext({roundId,claim});
  if(!row)return 'idle';
  if(!Number.isSafeInteger(row.seq)||row.seq<=0||!['start','feedback','reveal'].includes(row.kind)||typeof row.body!=='string'||!row.body.trim()||row.body.length>1000)throw Error('Invalid durable intent');
  const key={roundId,claim,seq:row.seq};
  const canDispatch=async()=>now()<until&&await store.readySend(key)===true;
  if(!await canDispatch())return 'held';
  let outcome='uncertain';
  try{
   const result=await send({chat_id:testChatId,message_thread_id:topicId,text:row.body,disable_notification:true},{canDispatch,kind:row.kind});
   if(result?.chat?.id===testChatId&&result.message_thread_id===topicId&&Number.isSafeInteger(result.message_id)&&result.message_id>0)outcome='sent';
  }catch{}
  if(await store.finishSend({...key,outcome})!==true)return 'held';
  return outcome;
 };
}
