/** Original bot/server-side composition. The relay sees only independently
 * authorized operation bodies, never client-chosen destinations or bot tokens.
 * No actual networking unless caller invokes trusted injected relay transport. */
import {createPublicDailyTopicIntake} from './public-daily-topic-intake.mjs';
import {createPublicTeaserQueue} from './public-teaser-queue.mjs';
export function createDailyQueueClient({environment,enabled=false,teaser,excludedChatIds,allMembers=false,allowedIds=[],until,now=Date.now,api,callIngress,callWorker}={}){
 if(environment!=='isolated-test'||typeof enabled!=='boolean'||!teaser?.scope||!teaser?.schedule||!Number.isSafeInteger(until)||typeof api!=='function'||typeof callIngress!=='function'||typeof callWorker!=='function'||typeof now!=='function')throw Error('Explicit test daily client required');
 const key=Object.freeze({...teaser.scope});
 const active=()=>enabled&&now()<until;
 async function invoke(call,op,params){
  if(!active())throw Error('Daily relay inactive');
  const result=await call({op,params});
  if(result?.ok!==true)throw Error('Daily relay rejected');
  return result.value;
 }
 const verifyMember=async player=>{
  if(!active())return false;
  const m=await api('getChatMember',{chat_id:key.testChatId,user_id:player});
  return m?.user?.id===player&&m.user.is_bot===false&&(['member','administrator','creator'].includes(m.status)||(m.status==='restricted'&&m.is_member===true));
 };
 const intake=createPublicDailyTopicIntake({environment,enabled,teaser,excludedChatIds,allMembers,allowedIds,verifyMember,now,
 store:{accept:({eventId,playerId,guess})=>invoke(callIngress,'accept',{eventId,playerId,guess})}});
 const queue=createPublicTeaserQueue({environment,enabled,teaser,scope:key,excludedChatIds,now,
 store:{tickDue:()=>invoke(callWorker,'tickDue',{}),claim:({claim})=>invoke(callWorker,'claim',{claim}),
 ready:({id,claim})=>invoke(callWorker,'ready',{id,claim}),finish:({id,claim,outcome})=>invoke(callWorker,'finish',{id,claim,outcome})},
 send:async(payload,{canDispatch,kind})=>{
  if(!active()||payload.chat_id!==key.testChatId||payload.message_thread_id!==key.topicId||!await canDispatch()||!active())throw Error('Daily dispatch denied');
  return api('sendMessage',payload,{canDispatch,kind});
 }});
 return Object.freeze({async route(update,verification){if(!active())return {handled:false};return intake(update,verification)},
 // A trusted scheduler calls a bounded step, not an unbounded loop.
 async step(){if(!active())return {tick:'inactive',delivery:'inactive'};const tick=await queue.tick();const delivery=await queue.deliver();return {tick,delivery}}});
}
