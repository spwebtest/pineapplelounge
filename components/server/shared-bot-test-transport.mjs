/** Restricted test transport for the existing shared bot. No registration, polling,
 * group/topic sends, or token creation. Never import into the public site.
 * A trusted server supplies the existing token and explicit test-only allowlist.
 * No network call unless a trusted caller invokes preflight/lookup/send; injected fetch only. */
const positive=x=>Number.isSafeInteger(x)&&x>0;
const negative=x=>typeof x==='string'&&/^-[1-9]\d{0,15}$/.test(x)&&Number.isSafeInteger(Number(x));
const texts=new Set(['Your guess is recorded. Watch for the host’s reveal.','Pass recorded.']);
const member=m=>m?.user?.is_bot===false&&(['member','administrator','creator'].includes(m.status)||(m.status==='restricted'&&m.is_member===true));
const admin=m=>m?.user?.is_bot===true&&['administrator','creator'].includes(m.status);
const denied=()=>({status:'rejected-permanent'});
const retry=()=>({status:'rejected-retry',retryAfterMs:1000});
const uncertain=()=>({status:'uncertain'});
export function createSharedBotTestTransport({environment,botId,token,testGroupId,excludedGroupIds,allowedPrivateIds,
 expectedWebhookUrl,enablePrivateSends=false,fetchImpl,timeoutMs=5000}={}){
 if(environment!=='isolated-test'||!positive(botId)||typeof token!=='string'||!/^\d{1,16}:[A-Za-z0-9_-]{20,100}$/.test(token)||token.split(':')[0]!==String(botId)||
  !negative(testGroupId)||!Array.isArray(excludedGroupIds)||!excludedGroupIds.length||excludedGroupIds.some(x=>!negative(x))||excludedGroupIds.includes(testGroupId)||
  !Array.isArray(allowedPrivateIds)||!allowedPrivateIds.length||allowedPrivateIds.length>10||new Set(allowedPrivateIds).size!==allowedPrivateIds.length||
  allowedPrivateIds.some(x=>!positive(x)||x===botId)||typeof enablePrivateSends!=='boolean'||typeof fetchImpl!=='function'||
  !Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>10000)throw Error('Explicit shared-bot test configuration required');
 let expected;
 try{expected=new URL(expectedWebhookUrl);if(expected.protocol!=='https:'||expected.username||expected.password||expected.search||expected.hash)throw Error();}
 catch{throw Error('Expected verified existing webhook URL required');}
 const recipients=new Set(allowedPrivateIds);
 let ready=false;
 async function request(method,body){
  try{
   const r=await fetchImpl('https://api.telegram.org/bot'+token+'/'+method,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(body),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(timeoutMs)});
   return {http:r.status,data:await r.json()};
  }catch{return null;} // Never log token, Telegram payload, or raw errors.
 }
 const ok=r=>r?.http===200&&r.data?.ok===true;
 async function lookup(id){
  const r=await request('getChatMember',{chat_id:testGroupId,user_id:id});
  if(!ok(r)||r.data.result?.user?.id!==id)throw Error('Test membership unavailable');
  return r.data.result;
 }
 async function preflight(){
  ready=false;
  const me=await request('getMe',{});
  if(!ok(me)||me.data.result?.id!==botId||me.data.result?.is_bot!==true)return {ready:false,reason:'bot-identity'};
  const hook=await request('getWebhookInfo',{});
  if(!ok(hook)||hook.data.result?.url!==expected.href)return {ready:false,reason:'existing-webhook-mismatch'};
  const chat=await request('getChat',{chat_id:testGroupId});
  if(!ok(chat)||String(chat.data.result?.id)!==testGroupId||!['group','supergroup'].includes(chat.data.result?.type))return {ready:false,reason:'test-group'};
  try{
   if(!admin(await lookup(botId)))return {ready:false,reason:'bot-not-admin'};
   for(const id of recipients)if(!member(await lookup(id)))return {ready:false,reason:'test-recipient-not-member'};
  }catch{return {ready:false,reason:'membership-unavailable'};}
  ready=true;return {ready:true,privateSendsEnabled:enablePrivateSends};
 }
 async function verifyTestMember({testGroupId:group,playerId}={}){
  if(!ready||group!==testGroupId||typeof playerId!=='string'||!/^\d{1,16}$/.test(playerId)||!recipients.has(Number(playerId))||String(Number(playerId))!==playerId)return false;
  // Fail closed if lookup is unavailable; router treats transient failure as retryable.
  return member(await lookup(Number(playerId)));
 }
 async function sendPrivate(intent,{canDispatch}={}){
  if(!ready||!enablePrivateSends||typeof canDispatch!=='function'||!intent||Object.keys(intent).sort().join(',')!=='chat_id,method,text'||
    intent.method!=='sendMessage'||!recipients.has(intent.chat_id)||!texts.has(intent.text))return denied();
  try{if(!admin(await lookup(botId))||!member(await lookup(intent.chat_id)))return denied();}
  catch{return retry();} // No send was attempted.
  // Membership calls can consume a lease. Recheck the durable claim after them
  // immediately before beginning the external request.
  try{if(await canDispatch()!==true)return denied();}catch{return retry();}
  const r=await request('sendMessage',{chat_id:intent.chat_id,text:intent.text});
  if(ok(r)){
   const m=r.data.result;
   return m?.chat?.type==='private'&&m.chat.id===intent.chat_id&&positive(m.message_id)?{status:'sent'}:uncertain();
  }
  if(r?.http===429&&r.data?.ok===false&&r.data.error_code===429){
   const n=r.data.parameters?.retry_after;
   if(Number.isInteger(n)&&n>=1&&n<=3600)return {status:'rejected-retry',retryAfterMs:n*1000};
  }
  if([400,403].includes(r?.http)&&r.data?.ok===false&&r.data.error_code===r.http)return denied();
  return uncertain(); // Cannot tell whether Telegram accepted it; never blindly retry.
 }
 return Object.freeze({preflight,verifyTestMember,sendPrivate});
}
