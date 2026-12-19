/** Narrow trial-only remote bridge, no Telegram token or broad DB credentials.
 * Exact approved recipient and date. All responses exclude answer, guess, correctness and raw DB data.
 * Caller enforces TLS/JWT, digest-bound relay key and expiry before invoking this handler. */
import {createDailyTeaserRunner} from './daily-teaser-runner.mjs';
import {createDailyTeaserBotRoute} from './daily-teaser-bot-route.mjs';
const pos=n=>Number.isSafeInteger(n)&&n>0;
const event=e=>typeof e==='string'&&/^telegram:[0-9]{1,16}$/.test(e);
const claim=c=>typeof c==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(c);
const keys=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(v=>k.includes(v));
export function createPrivateTeaserTrialRelay({store,date,recipient,trialId,testGroupId,excludedGroupId,expiresAt,now=Date.now,makeClaim=()=>crypto.randomUUID()}={}){
 if(!store||!pos(recipient)||!/^\d{4}-\d{2}-\d{2}$/.test(date)||typeof trialId!=='string'||!/^[a-z][a-z0-9-]{1,30}$/.test(trialId)||!Number.isSafeInteger(expiresAt)||typeof now!=='function')throw Error('Explicit private trial scope required');
 const principal='private-trial',roundId=trialId+'-'+date;
 const config={environment:'isolated-test',store,workerPrincipal:principal,date,roster:[{playerId:String(recipient),alias:'Test player'}],testGroupId,mainGroupId:excludedGroupId,
 serverNow:now,verifyHost:()=>false,verifyTestMember:({testGroupId:g,playerId})=>g===testGroupId&&playerId===String(recipient)};
 const runner=createDailyTeaserRunner(config),route=createDailyTeaserBotRoute({enabled:true,runnerConfig:config});
 const off=()=>({ok:false});
 return async body=>{
  if(now()>=expiresAt||!keys(body,['op','update','eventId','claim','outcome']))return off();
  try{
   const snap=await store.loadRuntime(principal,date);
   if(snap?.prepared?.id!==trialId)return off();
   if(body.op==='intake'&&keys(body,['op','update'])){
    const u=body.update,m=u?.message;
    if(!keys(u,['update_id','message'])||!Number.isSafeInteger(u.update_id)||u.update_id<0||
       !keys(m,['chat','from','text'])||m.chat?.id!==recipient||m.chat?.type!=='private'||m.from?.id!==recipient||m.from?.is_bot!==false||
       typeof m.text!=='string'||m.text.length>512||!((m.text.startsWith('/guess '+roundId+' ')&&m.text.slice(('/guess '+roundId+' ').length).trim().length>0)||m.text==='/pass '+roundId))return off();
    await runner.tick();
    const result=await route(u,{verifiedTelegramWebhook:true});
    if(!result.handled||result.status!==200)return off();
    const c=makeClaim();if(!claim(c))return off();
    const intent=await store.claimReply(principal,date,now(),c);
    if(!intent)return {ok:true,reply:null};
    if(intent.recipient!==recipient||!event(intent.eventId)||!['recorded','passed'].includes(intent.kind))return off();
    return {ok:true,reply:{eventId:intent.eventId,claim:c,kind:intent.kind}};
   }
   if(body.op==='ready'&&keys(body,['op','eventId','claim'])&&event(body.eventId)&&claim(body.claim)){
    // Claim and exact event are checked in the durable private DB.
    return {ok:true,ready:await store.readyReply(principal,date,body.eventId,body.claim,now())===true};
   }
   if(body.op==='finish'&&keys(body,['op','eventId','claim','outcome'])&&event(body.eventId)&&claim(body.claim)&&['sent','failed','uncertain'].includes(body.outcome)){
    const state=await store.finishReply(principal,date,body.eventId,body.claim,now(),body.outcome);
    return {ok:true,state};
   }
   return off();
  }catch{return off();}
 };
}
