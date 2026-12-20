/** Temporary, explicit opt-in for a private test acknowledgement.
 * Call only after the original authenticated non-admin webhook gate.
 * Never send to a group; the existing bot token stays in the existing entrypoint.
 */
const group=-1003721235759,topic=806;
const positive=n=>Number.isSafeInteger(n)&&n>0;
export function createPineGamesPrivateOptIn({api,expiresAt,now=Date.now}={}){
 if((api!==undefined&&typeof api!=='function')||typeof now!=='function'||!Number.isSafeInteger(expiresAt))throw Error('Trusted opt-in configuration required');
 const seen=new Set();
 return async (update,requestApi=api)=>{
  const m=update?.message;
  if(typeof m?.text!=='string'||m.text.trim().toLowerCase()!=='/pinegametest')return false;
  if(now()>=expiresAt||m.chat?.id!==group||m.chat?.type!=='supergroup'||m.message_thread_id!==topic||
    !positive(m.from?.id)||m.from.is_bot!==false||m.sender_chat||m.forward_origin||!Number.isSafeInteger(update.update_id)||update.update_id<0)return true;
  if(typeof requestApi!=='function'||seen.has(update.update_id)||seen.size>=100)return true;
  seen.add(update.update_id);
  try{
   const member=await requestApi('getChatMember',{chat_id:group,user_id:m.from.id});
   if(!['administrator','creator'].includes(member?.status))return true;
   await requestApi('sendMessage',{chat_id:m.from.id,disable_notification:true,text:'🍍 Pineapple Games — private test successful.\n\nYour private test player ID is '+m.from.id+'. If you want to continue testing the guessing game, share this number with Scott’s development chat. No live game is running.'});
  }catch{/* Never log credentials, user data or retry an ambiguous private send. */}
  return true;
 };
}
