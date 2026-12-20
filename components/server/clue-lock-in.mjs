import {SecretQuizSession} from './quiz-session.mjs';

/** Isolated host-side rehearsal for existing six-clue Lock In games.
 * "Pass" means wait for the next clue, not abandon the round; the host may
 * instead use the existing quiz's terminal pass if that format calls for it.
 * No transport, persistence or authentication; caller supplies verified identities. */
const id=v=>typeof v==='string'&&v.trim()===v&&v.length>=1&&v.length<=128;
export function createClueLockIn({roundId,clues,answer,variants=[],roster}={}){
 if(!id(roundId)||!Array.isArray(clues)||clues.length!==6||!Array.isArray(roster)||!roster.length||roster.length>100||roster.some(x=>!id(x))||new Set(roster).size!==roster.length)throw Error('Six clues and distinct verified players required');
 const allowed=new Set(roster),events=new Map(),locks=new Map(),passes=new Map();
 const session=new SecretQuizSession({rounds:[{id:roundId,clues,answer,variants,attemptLimit:1,allowPass:false,suspense:false}]});
 function submit(event){
  if(!event||!allowed.has(event.playerId)||event.roundId!==roundId||!id(event.eventId))return Object.freeze({status:'rejected'});
  const previous=events.get(event.eventId);
  if(previous)return previous.playerId===event.playerId?previous.response:Object.freeze({status:'event-conflict'});
  const r=session.publicView(event.now).round;
  if(r?.phase!=='open')return Object.freeze({status:'closed'});
  if(locks.has(event.playerId))return Object.freeze({status:'locked'});
  const clue=r.clues.length;
  if(!Number.isInteger(event.clueNumber)||event.clueNumber!==clue)return Object.freeze({status:'stale-clue'});
  let response;
  if(event.pass===true&&event.guess===undefined){
   passes.set(event.playerId,clue);response=Object.freeze({status:'passed-to-next-clue'});
  }else if(event.pass!==undefined&&event.pass!==false)return Object.freeze({status:'invalid'});
  else if(passes.get(event.playerId)===clue)return Object.freeze({status:'waiting-next-clue'});
  else{
   response=session.submit({roundId,playerId:event.playerId,eventId:event.eventId,guess:event.guess,now:event.now});
   if(response.status==='recorded')locks.set(event.playerId,clue);
  }
  if(['recorded','passed-to-next-clue'].includes(response.status))events.set(event.eventId,{playerId:event.playerId,response});
  return response;
 }
 function results(now){
  if(session.publicView(now).round?.phase!=='revealed')throw Error('Reveal first');
  const rows=session.revealedResults()[0].results.filter(x=>x.correct).map(x=>({playerId:x.playerId,clue:locks.get(x.playerId)}));
  const best=rows.reduce((n,r)=>Math.min(n,r.clue),Infinity);
  return Object.freeze({correctPlayers:rows.length,winnerClue:Number.isFinite(best)?best:null,winners:Object.freeze(rows.filter(r=>r.clue===best).map(r=>r.playerId)),rows:Object.freeze(rows.map(Object.freeze))});
 }
 return Object.freeze({start:now=>session.start(now),nextClue:now=>session.nextClue(roundId,now),submit,close:now=>session.close(roundId,now),reveal:now=>session.reveal(roundId,now),publicView:now=>session.publicView(now),results});
}
