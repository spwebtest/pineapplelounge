import {createStagingHotColdPostgres} from './staging-hot-cold-postgres.mjs';
import {verifyTrialRelayProof} from './private-teaser-trial-proof.mjs';
import {testScope} from './hot-cold-test-scope.mjs';

// Only a verified guess or an authenticated outbox operation can cross projects.
// No HTTP start, manual reveal, arbitrary SQL, chat or topic selection.
export function createHotColdTestRelay({config,db,projectUrl,now=Date.now}){
 const scope=testScope(config);
 const {ingressDigest,workerDigest}=config;
 if(projectUrl!=='https://iiykbpyfgqnzuhapvubp.supabase.co'||ingressDigest===workerDigest||
    ![ingressDigest,workerDigest].every(x=>/^[0-9a-f]{64}$/.test(x)))throw Error('Invalid isolated relay');
 const deny=()=>new Response(null,{status:404});
 const active=()=>now()>=scope.opensAt&&now()<scope.until;
 return async req=>{
  if(req.method!=='POST'||!active())return deny();
  let conn;
  try{
   const proof=req.headers.get('x-pine-temperature');
   const ingress=await verifyTrialRelayProof(proof,ingressDigest);
   if(!ingress&&!await verifyTrialRelayProof(proof,workerDigest))return deny();
   const raw=await req.text();
   if(raw.length>2048)return deny();
   const body=JSON.parse(raw);
   const {op,params}=body;
   if(Object.keys(body).sort().join(',')!=='op,params'||params?.roundId!==scope.roundId||
      typeof op!=='string'||!active())return deny();
   if(ingress){
    if(op!=='accept'||now()>=scope.deadline)return deny();
   }else if(!['claimNext','readySend','finishSend','deadline'].includes(op)||
            (op==='deadline'&&now()<scope.deadline))return deny();
   conn=createStagingHotColdPostgres({...db,environment:scope.environment,
    roundId:scope.roundId,chatId:scope.testChatId,topicId:scope.topicId});
   const value=await conn.store[op](params);
   return Response.json({ok:true,value},{headers:{'Cache-Control':'no-store'}});
  }catch{return new Response(null,{status:503});}
  finally{try{await conn?.close();}catch{}}
 };
}
