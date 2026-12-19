/** A verified, expiring cross-project relay may call only these fixed public-topic operations.
 * The staging adapter independently checks round, player and SQL scope.
 */
const operations=['startRound','abortStart','revealRound','accept','claimNotice','readyNotice','finishNotice'];
export function createPublicTopicRelay({store,roundId,allowedIds,allMembers=false,until,now=Date.now}={}){
 if(!store||typeof allMembers!=='boolean'||!Array.isArray(allowedIds)||(!allMembers&&!allowedIds.length)||allowedIds.some(id=>!Number.isSafeInteger(id)||id<=0)||typeof roundId!=='string'||!Number.isSafeInteger(until))throw Error('Explicit public relay scope required');
 return async body=>{
  if(now()>=until||!body||Object.keys(body).sort().join(',')!=='op,params'||!operations.includes(body.op)||!body.params||body.params.roundId!==roundId)return {ok:false};
  const p=body.params;
  if(['startRound','abortStart','revealRound'].includes(body.op)&&Object.keys(p).sort().join(',')!=='roundId')return {ok:false};
  if(body.op==='accept'&&(Object.keys(p).sort().join(',')!=='eventId,guess,playerId,roundId'||!Number.isSafeInteger(p.playerId)||p.playerId<=0||(!allMembers&&!allowedIds.includes(p.playerId))))return {ok:false};
  if(['claimNotice','readyNotice'].includes(body.op)&&Object.keys(p).sort().join(',')!=='claim,roundId')return {ok:false};
  if(body.op==='finishNotice'&&Object.keys(p).sort().join(',')!=='claim,outcome,roundId')return {ok:false};
  try{const value=await store[body.op](p);return {ok:true,value:body.op==='revealRound'?value:value===true};}catch{return {ok:false};}
 };
}
