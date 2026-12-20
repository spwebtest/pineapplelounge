/** Stage-only relay. Independent expiring proof digests separate verified webhook
 * guess intake from scheduler claims. Neither capability can request host reveal. */
import {verifyTrialRelayProof} from './private-teaser-trial-proof.mjs';
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(s);
const reply=(status,value)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
const keys=(v,names)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===names;
export function createDailyQueueRelay({environment,enabled=false,scope,excludedChatIds,until,ingressDigest,workerDigest,connect,now=Date.now}={}){
 if(environment!=='isolated-test'||typeof enabled!=='boolean'||!scope||typeof scope.roundId!=='string'||!/^[a-z0-9-]{1,64}$/.test(scope.roundId)||!Number.isSafeInteger(scope.testChatId)||scope.testChatId>=0||!Number.isSafeInteger(scope.topicId)||scope.topicId<=0||!Number.isInteger(scope.revision)||scope.revision<1||
 !Array.isArray(excludedChatIds)||!excludedChatIds.length||excludedChatIds.some(i=>!Number.isSafeInteger(i)||i>=0)||excludedChatIds.includes(scope.testChatId)||!Number.isSafeInteger(until)||!hex(ingressDigest)||!hex(workerDigest)||ingressDigest===workerDigest||typeof connect!=='function'||typeof now!=='function')throw Error('Explicit isolated relay required');
 const key=Object.freeze({...scope}),prefix='public-teaser:'+key.roundId+':'+key.revision+':';
 const intent=s=>typeof s==='string'&&s.startsWith(prefix)&&/^(start|notice|hint-(?:[1-9]|10)|reveal)$/.test(s.slice(prefix.length));
 return async req=>{
  let conn;
  try{
   if(!enabled||now()>=until||req.method!=='POST')return reply(404,{ok:false});
   const proof=req.headers.get('x-pine-daily-relay-proof');
   const [ingress,worker]=await Promise.all([verifyTrialRelayProof(proof,ingressDigest),verifyTrialRelayProof(proof,workerDigest)]);
   if(!ingress&&!worker)return reply(404,{ok:false});
   const raw=await req.text();if(raw.length>4096)return reply(400,{ok:false});
   const body=JSON.parse(raw);if(!keys(body,'op,params'))return reply(400,{ok:false});
   const {op,params:p}=body;
   if(ingress){
    if(op!=='accept'||!keys(p,'eventId,guess,playerId')||typeof p.eventId!=='string'||!/^telegram:[0-9]{1,16}$/.test(p.eventId)||!Number.isSafeInteger(p.playerId)||p.playerId<=0||typeof p.guess!=='string'||!p.guess.trim()||p.guess.length>256)return reply(403,{ok:false});
   }else if(op==='tickDue'){if(!keys(p,''))return reply(400,{ok:false});}
   else if(op==='claim'){if(!keys(p,'claim')||!uuid(p.claim))return reply(400,{ok:false});}
   else if(op==='ready'){if(!keys(p,'claim,id')||!uuid(p.claim)||!intent(p.id))return reply(400,{ok:false});}
   else if(op==='finish'){if(!keys(p,'claim,id,outcome')||!uuid(p.claim)||!intent(p.id)||!['sent','uncertain'].includes(p.outcome))return reply(400,{ok:false});}
   else return reply(403,{ok:false});
   if(now()>=until)return reply(404,{ok:false});
   conn=await connect(key);
   if(now()>=until)return reply(404,{ok:false});
   const result=await conn.store[op]({...key,...p});
   if(op==='claim'){
    if(result!==null&&(!keys(result,'body,id,kind')||!intent(result.id)||result.id!==prefix+result.kind||typeof result.body!=='string'||!result.body.trim()||result.body.length>4096))return reply(503,{ok:false});
    return reply(200,{ok:true,value:result});
   }
   return reply(200,{ok:true,value:result===true});
  }catch{return reply(503,{ok:false});}
  finally{try{if(conn)await conn.close()}catch{/* no diagnostics or secrets */}}
 };
}
