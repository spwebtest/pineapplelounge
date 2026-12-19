/** Shared-bot game routing candidate; no live bot import or deployment.
 * Invoke only after the existing webhook verifier, before the existing group guard.
 * The caller must preserve all legacy branches and commit accepted guesses before acknowledgement.
 * No sendMessage call or group/topic publishing; reply worker owns private delivery. */
const positive=x=>Number.isSafeInteger(x)&&x>0;
const passThrough=()=>Object.freeze({handled:false});
export function createSharedBotGameRouter({enabled=false,environment,testGroupId,excludedGroupIds,intake,verifyTestMember}={}){
 if(typeof enabled!=='boolean')throw Error('Invalid feature switch');
 const validGroup=id=>typeof id==='string'&&/^-[1-9]\d{0,15}$/.test(id)&&Number.isSafeInteger(Number(id));
 if(enabled&&(environment!=='isolated-test'||!validGroup(testGroupId)||!Array.isArray(excludedGroupIds)||!excludedGroupIds.length||excludedGroupIds.some(x=>!validGroup(x))||excludedGroupIds.includes(testGroupId)||typeof intake!=='function'||typeof verifyTestMember!=='function'))throw Error('Explicit isolated test configuration required');
 return async function route(update,{verifiedTelegramWebhook=false,adminRequest=false}={}){
  if(!enabled||verifiedTelegramWebhook!==true||adminRequest!==false||!update||update.poll_answer||update.callback_query||update.edited_message)return passThrough();
  const m=update.message;
  if(!m||m.chat?.type!=='private'||!positive(m.from?.id)||m.from.is_bot!==false||m.sender_chat||m.chat.id!==m.from.id||typeof m.text!=='string'||!/^\/(guess|pass)(?:\s|$)/u.test(m.text.trim()))return passThrough();
  if(!Number.isSafeInteger(update.update_id)||update.update_id<0||m.text.length>512)return {handled:true,status:200};
  try{
   // Only verified test members enter the game path; no client-provided group ID.
   if(await verifyTestMember({testGroupId,playerId:String(m.from.id)})!==true)return {handled:true,status:200};
   const result=await intake(update,{verifiedWebhook:true});
   if(result&&(result.privateChatId!==m.from.id||!positive(result.privateChatId)))return {handled:true,status:503};
   // Do not return or send acknowledgement contents. The private outbox handles accepted events.
   return {handled:true,status:200};
  }catch{return {handled:true,status:503}}
 };
}
