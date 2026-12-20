import {createHotColdOutbox} from './hot-cold-outbox.mjs';

/** Trusted authenticated webhook composition; no registration or network credentials.
 * The relay must enforce the configured staging scope and fixed operation set. */
export function createDurableHotColdTopic({environment,testChatId,topicId,hostId,roundId,until,now=Date.now,onDiagnostic=()=>{}}={}){
 // A null host explicitly disables chat commands for scheduler-owned games.
 if(environment!=='isolated-test'||!Number.isSafeInteger(testChatId)||testChatId>=0||!Number.isSafeInteger(topicId)||topicId<=0||(hostId!==null&&(!Number.isSafeInteger(hostId)||hostId<=0))||typeof roundId!=='string'||!Number.isSafeInteger(until))throw Error('Explicit test topic required');
 return async(u,{verifiedWebhook=false,api,relay}={})=>{
  const m=u?.message;
  if(verifiedWebhook!==true||now()>=until||typeof api!=='function'||typeof relay!=='function'||m?.chat?.id!==testChatId||m.chat.type!=='supergroup'||m.message_thread_id!==topicId||!Number.isSafeInteger(m.from?.id)||m.from.id<=0||m.from.is_bot!==false||m.sender_chat||m.forward_origin||!Number.isSafeInteger(u.update_id)||u.update_id<0||typeof m.text!=='string')return false;
  const text=m.text.normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase();
  if(!text||text.length>120)return false;
  const isCommand=text.startsWith('/');
  if(isCommand&&(!['/pinehotcold','/pinereveal'].includes(text)||m.from.id!==hostId))return false;
  const member=async()=>{const h=await api('getChatMember',{chat_id:testChatId,user_id:m.from.id});return h?.user?.id===m.from.id&&h.user.is_bot===false&&['member','administrator','creator'].includes(h.status)&&(!isCommand||['administrator','creator'].includes(h.status));};
  const invoke=async(op,params)=>{const r=await relay({op,params});if(r?.ok!==true)throw Error('Relay rejected');return r.value;};
  try{
   if(!await member())return false;
   const accepted=isCommand?await invoke(text==='/pinehotcold'?'startRound':'revealRound',{roundId}):await invoke('accept',{roundId,eventId:'telegram:'+u.update_id,playerId:m.from.id,guess:text});
   if(accepted!==true)return false;
   const store={claimNext:p=>invoke('claimNext',p),readySend:p=>invoke('readySend',p),finishSend:p=>invoke('finishSend',p)};
   const worker=createHotColdOutbox({environment,testChatId,topicId,roundId,until,now,store,send:async(payload,{canDispatch})=>{
    if(!await member()||!await canDispatch())throw Error('Dispatch not authorised');
    return api('sendMessage',payload);
   }});
   for(let i=0;i<4;i++){const status=await worker();onDiagnostic(status);if(status!=='sent')break;}
   return true;
  }catch{try{onDiagnostic('operation-failed')}catch{}return true;}
 };
}
