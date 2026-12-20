/** Test-only adapter. Real deployment requires a durable game adapter with atomic
 * deduplication/first-winner state and a durable send claim. No live wiring here. */
export function createHotColdTopicBot({testChatId,topicId,hostId,roundId,region,until,game,now=Date.now}={}){
 if(!Number.isSafeInteger(testChatId)||testChatId>=0||!Number.isSafeInteger(topicId)||topicId<=0||!Number.isSafeInteger(hostId)||hostId<=0||typeof roundId!=='string'||typeof region!=='string'||region.length>80||!Number.isSafeInteger(until)||!game)throw Error('Explicit isolated topic required');
 return async (u,{verifiedWebhook=false,api}={})=>{
  const m=u?.message;
  if(verifiedWebhook!==true||now()>=until||typeof api!=='function'||m?.chat?.id!==testChatId||m.chat.type!=='supergroup'||m.message_thread_id!==topicId||!Number.isSafeInteger(m.from?.id)||m.from.id<=0||m.from.is_bot!==false||m.sender_chat||m.forward_origin||!Number.isSafeInteger(u.update_id)||u.update_id<0||typeof m.text!=='string')return false;
  const command=m.text.trim().toLowerCase();
  if(command.startsWith('/')&&!['/pinehotcold','/pinereveal'].includes(command))return false;
  if(command.startsWith('/')&&m.from.id!==hostId)return false;
  const member=await api('getChatMember',{chat_id:testChatId,user_id:m.from.id});
  if(member?.user?.id!==m.from.id||member.user.is_bot!==false||!['member','administrator','creator'].includes(member.status))return false;
  const post=text=>api('sendMessage',{chat_id:testChatId,message_thread_id:topicId,text,disable_notification:true});
  if(command.startsWith('/')){
   if(!['administrator','creator'].includes(member.status))return false;
   if(command==='/pinehotcold'){if(await game.start())await post('🍍 WHERE’S SCOTTY? — HOT OR COLD\n\nSearch area: '+region+'\nGuess a place here in the topic. The closer you get, the hotter it gets!');}
   else{const r=await game.reveal();if(r)await post('🍍 SCOTTY WAS IN: '+r.answer);}
   return true;
  }
  const r=await game.submit({roundId,eventId:'telegram:'+u.update_id,playerId:m.from.id,guess:m.text});
  if(!r)return false;
  await post(r.correct?'🎉 FOUND! Someone has found Scotty in '+r.place+'!':r.place+': '+r.heat+' — '+r.km+' km away.');
  return true;
 };
}
