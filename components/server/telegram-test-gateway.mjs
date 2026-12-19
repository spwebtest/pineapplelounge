/** Isolated Telegram test adapters. No bot token, network client, registration or posting.
 * All config and callbacks are server-owned. The only output is a private reply intent. */
import {createHash,timingSafeEqual} from 'node:crypto';
const positive=id=>Number.isSafeInteger(id)&&id>0;
const group=id=>typeof id==='string'&&/^-[1-9]\d{0,15}$/.test(id)&&Number.isSafeInteger(Number(id));
const digest=s=>createHash('sha256').update(s).digest();
const secretFormat=/^[A-Za-z0-9_-]{32,256}$/;
const acceptedStatus=m=>m.status==='member'||m.status==='administrator'||m.status==='creator'||(m.status==='restricted'&&m.is_member===true);
export function createTestTelegramMembership({environment,testGroupId,forbiddenGroupIds,botId,callBot}={}){
 if(environment!=='isolated-test'||!group(testGroupId)||!Array.isArray(forbiddenGroupIds)||!forbiddenGroupIds.length||
   forbiddenGroupIds.some(id=>!group(id))||forbiddenGroupIds.includes(testGroupId)||!positive(botId)||typeof callBot!=='function')throw Error('Explicit isolated test group, exclusions and bot required');
 // Only the configured test group may be queried; no caller-chosen destination.
 async function lookup(userId){
  const data=await callBot('getChatMember',{chat_id:testGroupId,user_id:userId});
  if(data?.ok!==true||data.result?.user?.id!==userId)throw Error('Test membership verification unavailable');
  return data.result;
 }
 return async function verifyTestMember({testGroupId:requested,playerId}={}){
  if(requested!==testGroupId||typeof playerId!=='string'||!/^\d+$/.test(playerId)||!positive(Number(playerId))||String(Number(playerId))!==playerId||Number(playerId)===botId)return false;
  const bot=await lookup(botId);
  // Telegram only guarantees other-user membership lookups for chat administrators.
  if(bot.user.is_bot!==true||!['administrator','creator'].includes(bot.status))throw Error('Test bot administrator required');
  const member=await lookup(Number(playerId));
  return member.user.is_bot===false&&acceptedStatus(member);
 };
}
export function createTestTelegramWebhook({environment,secret,intake}={}){
 if(environment!=='isolated-test'||typeof secret!=='string'||!secretFormat.test(secret)||typeof intake!=='function')throw Error('Explicit test webhook configuration required');
 const expected=digest(secret);
 return async function handle({method,secretHeader,body,contentType}={}){
  if(method!=='POST')return {status:405};
  // Authenticate before parsing or looking up membership. Hashes have equal lengths.
  if(typeof secretHeader!=='string'||!secretFormat.test(secretHeader)||!timingSafeEqual(expected,digest(secretHeader)))return {status:403};
  if(typeof contentType!=='string'||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(contentType))return {status:415};
  if(typeof body!=='string'||Buffer.byteLength(body)>16384)return {status:413};
  let update;try{update=JSON.parse(body)}catch{return {status:400}}
  if(!update||typeof update!=='object'||Array.isArray(update)||!Number.isSafeInteger(update.update_id)||update.update_id<0)return {status:400};
  const m=update.message;
  if(!m||m.chat?.type!=='private'||!positive(m.from?.id)||m.from.is_bot!==false||m.sender_chat||m.chat.id!==m.from.id||typeof m.text!=='string')return {status:200};
  try{
   const reply=await intake(update,{verifiedWebhook:true});
   if(!reply)return {status:200};
   // Defence in depth: only an acknowledgement to the initiating exact private user.
   if(reply.privateChatId!==m.from.id||!positive(reply.privateChatId)||typeof reply.text!=='string'||!reply.text||reply.text.length>300)throw Error('Unsafe private reply');
   return {status:200,replyIntent:Object.freeze({method:'sendMessage',chat_id:m.from.id,text:reply.text})};
  }catch{return {status:503};} // Retryable failure, no user content or credentials in errors.
 };
}
