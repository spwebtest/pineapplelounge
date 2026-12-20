/** Test-only public teaser scheduler/outbox orchestration. Store owns atomic state
 * and database clock checks; send is a trusted transport with mandatory dispatch guard.
 * Never expose this module or private content to the public site. */
import {randomUUID} from 'node:crypto';
export function createPublicTeaserQueue({environment,enabled=false,teaser,scope,excludedChatIds,store,send,now=Date.now,makeClaim=randomUUID}={}){
 if(environment!=='isolated-test'||typeof enabled!=='boolean'||!teaser?.schedule||!scope||!Number.isSafeInteger(scope.testChatId)||scope.testChatId>=0||!Number.isSafeInteger(scope.topicId)||scope.topicId<=0||
 !Array.isArray(excludedChatIds)||!excludedChatIds.length||excludedChatIds.some(i=>!Number.isSafeInteger(i)||i>=0)||excludedChatIds.includes(scope.testChatId)||
 ['testChatId','topicId','roundId','revision'].some(k=>scope[k]!==teaser.scope[k])||!store||['claim','ready','finish'].some(k=>typeof store[k]!=='function')||(typeof store.tickDue!=='function'&&['load','enqueue'].some(k=>typeof store[k]!=='function'))||typeof send!=='function')throw Error('Explicit isolated teaser queue required');
 const key=Object.freeze({...scope});
 const clock=()=>{const t=now();if(!Number.isSafeInteger(t)||t<0)throw Error('Invalid clock');return t};
 async function tick(){
  if(!enabled||!teaser.schedule.active)return 'inactive';
  if(typeof store.tickDue==='function')return await store.tickDue(key)===true?'queued':'idle'; // DB derives the action and checks its own clock.
  const state=await store.load(key);
  if(!state||state.active!==true||state.pending||state.held)return 'idle';
  const due=teaser.nextDue(clock(),state);
  if(!due)return 'idle';
  // No reveal body is passed from this planner; the trusted store composes it
  // from private results only after close. Store compares the whole expected state.
  return await store.enqueue(key,state.version,due)===true?'queued':'idle';
 }
 async function deliver(){
  if(!enabled||!teaser.schedule.active)return 'inactive';
  const claim=makeClaim(),row=await store.claim({...key,claim});
  if(!row)return 'idle';
  if(typeof row.id!=='string'||!row.id.startsWith('public-teaser:'+key.roundId+':'+key.revision+':')||
   !/^(start|hint-(?:[1-9]|10)|notice|reveal)$/.test(row.kind)||typeof row.body!=='string'||!row.body.trim()||row.body.length>4096)throw Error('Invalid queue row');
  const request={...key,id:row.id,claim};
  const canDispatch=async()=>await store.ready(request)===true;
  if(!await canDispatch())return 'held';
  let outcome='uncertain';
  try{
   const r=await send({chat_id:key.testChatId,message_thread_id:key.topicId,text:row.body,disable_notification:true},{canDispatch,kind:row.kind});
   if(r?.chat?.id===key.testChatId&&r.message_thread_id===key.topicId&&Number.isSafeInteger(r.message_id)&&r.message_id>0)outcome='sent';
  }catch{}
  return await store.finish({...request,outcome})===true?outcome:'held';
 }
 return Object.freeze({tick,deliver});
}
