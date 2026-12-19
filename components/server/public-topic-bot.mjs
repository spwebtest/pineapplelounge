import {createPublicTopicGame,createPublicTopicNoticeWorker} from './public-topic-game.mjs';
/** Authenticated original webhook adapter. Group/topic and allowed test members
 * are fixed by the trusted operator, not embedded in a request. */
export function createPublicTopicBot({testChatId,topicId,roundId,allowedIds,allMembers=false,hostId,question,until,now=Date.now,onDiagnostic=()=>{}}={}){
 if(typeof allMembers!=='boolean'||!Array.isArray(allowedIds)||!allowedIds.length||!allowedIds.includes(hostId)||typeof question!=='string'||!question.trim()||question.length>1000)throw Error('Explicit roster required');
 const report=p=>{try{onDiagnostic(p);}catch{}};
 return async (u,{api,relay}={})=>{
  if(typeof api!=='function'||typeof relay!=='function')return false;
  const member=async player=>{const m=await api('getChatMember',{chat_id:testChatId,user_id:player});return m?.user?.id===player&&m.user.is_bot===false&&['member','administrator','creator'].includes(m.status);};
  const invoke=async(op,params)=>{const r=await relay({op,params});if(r?.ok!==true)throw Error('Relay rejected');return r.value;};
  const call=async(op,params)=>await invoke(op,params)===true;
  const m=u?.message,command=typeof m?.text==='string'?m.text.trim().toLowerCase():'';
  if(command==='/pinegame'||command==='/pinereveal'){
   if(now()>=until||m.chat?.id!==testChatId||m.chat?.type!=='supergroup'||m.message_thread_id!==topicId||m.from?.id!==hostId||m.from.is_bot!==false||m.sender_chat||m.forward_origin)return false;
   try{
    const h=await api('getChatMember',{chat_id:testChatId,user_id:hostId});
    if(h?.user?.id!==hostId||h.user.is_bot!==false||!['administrator','creator'].includes(h.status))return true;
    if(command==='/pinegame'){
     if(!await call('startRound',{roundId}))return true;
     try{const sent=await api('sendMessage',{chat_id:testChatId,message_thread_id:topicId,text:'🍍 PINEAPPLE GAMES — PUBLIC GUESS TEST\n\n'+question+'\n\nType your guesses right here in this topic. You can guess more than once. No private messages or commands needed!',disable_notification:true});
      if(sent?.chat?.id!==testChatId||sent.message_thread_id!==topicId||!Number.isSafeInteger(sent.message_id))throw Error('Question send unconfirmed');
      report('question-sent');
     }catch{await call('abortStart',{roundId});report('question-unconfirmed');}
    }else{
     const result=await invoke('revealRound',{roundId});
     if(result&&typeof result.answer==='string'&&result.answer.length<=256&&Number.isSafeInteger(result.winnerCount)&&result.winnerCount>=0){
      try{const sent=await api('sendMessage',{chat_id:testChatId,message_thread_id:topicId,text:'🍍 ANSWER REVEAL\n\n'+result.answer.toUpperCase()+'\n\n'+(result.winnerCount===0?'No correct guesses this time!':'Well done to everyone who guessed correctly!'),disable_notification:true});
      report(sent?.chat?.id===testChatId&&sent.message_thread_id===topicId?'reveal-sent':'reveal-unconfirmed');
      }catch{report('reveal-unconfirmed');}
     }
    }
   }catch{report('host-operation-failed');}
   return true;
  }
  const store={accept:p=>call('accept',p),claimNotice:p=>call('claimNotice',p),readyNotice:p=>call('readyNotice',p),finishNotice:p=>call('finishNotice',p)};
  const config={environment:'isolated-test',enabled:true,testChatId,topicId,roundId,allowedIds,allMembers,until,now,store};
  const route=createPublicTopicGame({...config,verifyMember:member});
  const result=await route(u,{verifiedWebhook:true});
  if(!result.handled)return false;
  report('guess-checked');
  // Never use the relay to supply a Telegram destination or arbitrary notice text.
  const worker=createPublicTopicNoticeWorker({...config,send:async (m,{canDispatch})=>{
   if(!await member(u.message.from.id))throw Error('Membership changed');
   if(!await canDispatch())throw Error('Notice not ready');
   return await api('sendMessage',m);
  }});
  try{report(await worker());}catch{report('notice-unconfirmed');}
  return true;
 };
}
