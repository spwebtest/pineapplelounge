/** Disposable staging-only authenticated probe. No external API, no Telegram
 * transport, no host operation and no credentials returned. Seed and cleanup are
 * explicit operator actions outside this handler. Never deploy on production. */
import {createDailyQueueRelay} from './daily-queue-relay.mjs';
import {createDailyQueueClient} from './daily-queue-client.mjs';
import {createDailyQueueWindow} from './daily-queue-window.mjs';
import {trialRelayDigest,verifyTrialRelayProof} from './private-teaser-trial-proof.mjs';
const response=(status,ok)=>new Response(JSON.stringify({ok}),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');
export function createHostedDailyQueueProbe({getEnv,connect,challenge,roundId,releaseAt,closeAt,now=Date.now}={}){
 if(typeof getEnv!=='function'||typeof connect!=='function'||typeof now!=='function'||!challenge||typeof challenge.digest!=='string'||!/^[a-f0-9]{64}$/.test(challenge.digest)||!Number.isSafeInteger(challenge.until)||typeof roundId!=='string'||!/^fixture-daily-[a-f0-9]{12}$/.test(roundId))throw Error('Bound synthetic probe required');
 const scope=Object.freeze({roundId,revision:1,testChatId:-123,topicId:806}),excludedChatIds=[-456];
 const window=createDailyQueueWindow({environment:'isolated-test',active:true,...scope,releaseAt,closeAt});
 let attempted=false;
 return async req=>{
  try{
   if(req.method!=='POST'||getEnv('SUPABASE_URL')!=='https://iiykbpyfgqnzuhapvubp.supabase.co'||now()>=challenge.until||challenge.until>now()+600000||!await verifyTrialRelayProof(req.headers.get('x-pine-daily-probe'),challenge.digest))return response(404,false);
   if(attempted||!window.acceptsAt(now()))return response(409,false);
   attempted=true;
   const a=random(),b=random();
   const relay=createDailyQueueRelay({environment:'isolated-test',enabled:true,scope,excludedChatIds,until:challenge.until,ingressDigest:await trialRelayDigest(a),workerDigest:await trialRelayDigest(b),now,connect});
   const call=proof=>async body=>await (await relay(new Request('https://fixture.invalid',{method:'POST',headers:{'x-pine-daily-relay-proof':proof},body:JSON.stringify(body)}))).json();
   const sent=[];
   const api=async(method,p)=>{
    if(p.chat_id!==-123)throw Error('Synthetic destination required');
    if(method==='getChatMember')return {user:{id:p.user_id,is_bot:false},status:'member'};
    if(method!=='sendMessage'||p.message_thread_id!==806)throw Error('Synthetic transport required');
    sent.push(p.text);return {chat:{id:-123},message_thread_id:806,message_id:sent.length};
   };
   const client=createDailyQueueClient({environment:'isolated-test',enabled:true,teaser:window,excludedChatIds,allMembers:true,until:challenge.until,now,api,callIngress:call(a),callWorker:call(b)});
   const start=await client.step();if(start.tick!=='queued'||start.delivery!=='sent'||sent.length!==1||sent[0]!=='Synthetic daily probe question')throw Error('Start failed');
   const guess=(id,player,text)=>({update_id:id,message:{chat:{id:-123,type:'supergroup'},message_thread_id:806,from:{id:player,is_bot:false},text}});
   if((await client.route(guess(800000001,101,'clock'),{})).handled!==false)throw Error('Unverified guess handled');
   const verified={verifiedWebhook:true};
   await client.route(guess(800000001,101,'clock'),verified);
   await client.route(guess(800000001,101,'clock'),verified);
   await client.route(guess(800000002,102,'wrong'),verified);
   const notice=await client.step();
   if(notice.tick!=='queued'||notice.delivery!=='sent'||sent.length!==2||!sent[1].includes('Someone has got it right')||sent[1].includes('clock'))throw Error('Notice failed');
   const repeat=await client.step();if(repeat.tick!=='idle'||repeat.delivery!=='idle'||sent.length!==2)throw Error('Duplicate delivery');
   return response(200,true);
  }catch{return response(503,false)}
 };
}
