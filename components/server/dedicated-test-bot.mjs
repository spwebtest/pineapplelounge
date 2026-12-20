/** Dedicated test-bot transport candidate. Server only; no registration, polling or
 * group send capability. Explicit trusted configuration and injected fetch required.
 * Never import into a browser or use an existing shared/workflow bot. */
const positive=x=>Number.isSafeInteger(x)&&x>0;
const negative=x=>typeof x==='string'&&/^-[1-9]\d{0,15}$/.test(x)&&Number.isSafeInteger(Number(x));
const texts=new Set(['Your guess is recorded. Watch for the host’s reveal.','Pass recorded.']);
const failure=()=>({status:'uncertain'});
export function createDedicatedTestBot({environment,token,botId,testGroupId,excludedBotIds,excludedGroupIds,allowedPrivateIds,
 enablePrivateSends=false,fetchImpl,timeoutMs=5000}={}){
 if(environment!=='isolated-test'||!positive(botId)||typeof token!=='string'||!/^\d{1,16}:[A-Za-z0-9_-]{20,100}$/.test(token)||token.split(':')[0]!==String(botId)||
  !negative(testGroupId)||!Array.isArray(excludedBotIds)||!excludedBotIds.length||excludedBotIds.some(x=>!positive(x))||excludedBotIds.includes(botId)||
  !Array.isArray(excludedGroupIds)||!excludedGroupIds.length||excludedGroupIds.some(x=>!negative(x))||excludedGroupIds.includes(testGroupId)||
  !Array.isArray(allowedPrivateIds)||!allowedPrivateIds.length||allowedPrivateIds.length>100||allowedPrivateIds.some(x=>!positive(x)||x===botId||excludedBotIds.includes(x))||
  typeof enablePrivateSends!=='boolean'||typeof fetchImpl!=='function'||!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>10000)throw Error('Dedicated test bot configuration required');
 const recipients=new Set(allowedPrivateIds);
 let ready=false;
 async function request(method,body){
  try{
   // Fixed trusted endpoint; no redirect, no dynamic host, no error/token logging.
   const response=await fetchImpl('https://api.telegram.org/bot'+token+'/'+method,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(timeoutMs)});
   const result=await response.json();
   return {http:response.status,result};
  }catch{return null;}
 }
 const success=r=>r?.http===200&&r.result?.ok===true;
 async function member(id){
  const r=await request('getChatMember',{chat_id:testGroupId,user_id:id});
  if(!success(r)||r.result.result?.user?.id!==id)throw Error('Test membership unavailable');
  return r.result;
 }
 const admin=m=>m.user?.is_bot===true&&['administrator','creator'].includes(m.status);
 async function preflight(){
  ready=false;
  const me=await request('getMe',{});
  if(!success(me)||me.result.result?.id!==botId||me.result.result?.is_bot!==true)return {ready:false,reason:'bot-identity'};
  const hook=await request('getWebhookInfo',{});
  if(!success(hook)||hook.result.result?.url!==''||hook.result.result?.pending_update_count!==0)return {ready:false,reason:'bot-not-clean'};
  const chat=await request('getChat',{chat_id:testGroupId});
  if(!success(chat)||String(chat.result.result?.id)!==testGroupId||!['group','supergroup'].includes(chat.result.result?.type))return {ready:false,reason:'test-group'};
  try{if(!admin((await member(botId)).result))return {ready:false,reason:'test-bot-admin'};}catch{return {ready:false,reason:'membership-unavailable'}}
  ready=true;return {ready:true,privateSendsEnabled:enablePrivateSends};
 }
 async function callBot(method,args){
  if(!ready||method!=='getChatMember'||args?.chat_id!==testGroupId||!(args.user_id===botId||recipients.has(args.user_id)))throw Error('Test lookup not allowed');
  return member(args.user_id);
 }
 async function sendPrivate(intent){
  // Exact fixed acknowledgement; never arbitrary text, topic/thread, or group ID.
  if(!ready||!enablePrivateSends||!intent||Object.keys(intent).sort().join(',')!=='chat_id,method,text'||intent.method!=='sendMessage'||!recipients.has(intent.chat_id)||!texts.has(intent.text))return {status:'rejected-permanent'};
  try{
   if(!admin((await member(botId)).result))return {status:'rejected-permanent'};
   const m=(await member(intent.chat_id)).result;
   if(m.user?.is_bot!==false||!(['member','administrator','creator'].includes(m.status)||(m.status==='restricted'&&m.is_member===true)))return {status:'rejected-permanent'};
  }catch{return {status:'rejected-retry',retryAfterMs:1000};} // No send was attempted.
  const r=await request('sendMessage',{chat_id:intent.chat_id,text:intent.text});
  if(success(r)){
   const m=r.result.result;
   return m?.chat?.type==='private'&&m.chat.id===intent.chat_id&&positive(m.message_id)?{status:'sent'}:failure();
  }
  if(r?.http===429&&r.result?.ok===false&&r.result.error_code===429){
   const seconds=r.result.parameters?.retry_after;
   if(Number.isInteger(seconds)&&seconds>=1&&seconds<=3600)return {status:'rejected-retry',retryAfterMs:seconds*1000};
  }
  if([400,403].includes(r?.http)&&r.result?.ok===false&&r.result.error_code===r.http)return {status:'rejected-permanent'};
  return failure(); // Unconfirmed delivery must not be blindly retried.
 }
 return Object.freeze({preflight,callBot,sendPrivate});
}
