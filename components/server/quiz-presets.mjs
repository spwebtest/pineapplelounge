import { SecretQuizSession } from './quiz-session.mjs';
import { QuizScoring } from './quiz-scoring.mjs';
import { QuizTeamScoring } from './quiz-team-scoring.mjs';

/** Private quiz-format prototype. These are suggested defaults, not live game rules.
 * Content and answers remain server-side; caller must authenticate/authorise and bind roster.
 * No scheduling, persistence, network, publishing or automatic reveal. */
const definitions = Object.freeze({
  classic: Object.freeze({label:'Classic quiz',durationMs:null,attemptLimit:1,suspense:false,allowPass:true,correctPoints:1,speedBonus:0,maxClues:1}),
  'quick-fire': Object.freeze({label:'Quick-fire',durationMs:30000,attemptLimit:1,suspense:false,allowPass:true,correctPoints:1,speedBonus:1,maxClues:1}),
  'clue-lock-in': Object.freeze({label:'Progressive clues / Lock-In',durationMs:null,attemptLimit:1,suspense:true,allowPass:true,correctPoints:1,speedBonus:0,maxClues:20}),
  'all-day': Object.freeze({label:'All-day guessing',durationMs:12*60*60*1000,attemptLimit:1,suspense:true,allowPass:true,correctPoints:1,speedBonus:0,maxClues:1})
});
export function listQuizPresets() {
  return Object.freeze(Object.entries(definitions).map(([id,settings])=>Object.freeze({id,...settings})));
}
const contentKeys=new Set(['id','clues','answer','variants']);
export function createPresetQuiz(presetId,{rounds,roster,doubleRounds=[],teams=null}={}) {
  if(typeof presetId!=='string'||!Object.hasOwn(definitions,presetId)) throw new Error('Unknown quiz preset');
  const {durationMs,attemptLimit,suspense,allowPass,correctPoints,speedBonus,maxClues}=definitions[presetId];
  if(!Array.isArray(rounds)||!rounds.length||rounds.length>100)throw new RangeError('Invalid rounds');
  const prepared=rounds.map(r=>{
    if(!r||typeof r!=='object'||Array.isArray(r)||Object.keys(r).some(k=>!contentKeys.has(k)))throw new TypeError('Only quiz content is accepted; use a named preset for rules');
    if(!Array.isArray(r.clues)||r.clues.length>maxClues)throw new RangeError('Too many clues for preset');
    return {id:r.id,clues:r.clues,answer:r.answer,variants:r.variants,durationMs,attemptLimit,suspense,allowPass};
  });
  const session=new SecretQuizSession({rounds:prepared});
  const knownRounds=new Set(prepared.map(r=>r.id.trim()));
  if(!Array.isArray(doubleRounds)||doubleRounds.some(id=>!knownRounds.has(id)))throw new Error('Unknown double points round');
  const scoring=new QuizScoring(session,{roster,correctPoints,speedBonus,doubleRounds});
  // No team scoring unless a host explicitly supplies a complete team assignment.
  if(teams===null)return Object.freeze({session,scoring});
  const teamScoring=new QuizTeamScoring(session,{roster,teams,correctPoints,speedBonus,doubleRounds});
  return Object.freeze({session,scoring,teamScoring});
}
