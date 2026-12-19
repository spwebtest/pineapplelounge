import {SecretQuizSession} from './quiz-session.mjs';
import {createDailyTeaserPlan} from './daily-teaser-plan.mjs';

const validId=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,40}$/.test(v);
const exact=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).every(k=>keys.includes(k));
/** Trusted-server preparation only. Never expose private definitions to browsers.
 * Approval is a separate fixture-store operation; this validates structure, not facts. */
export function prepareTeaserRevision(value){
 if(!exact(value,['id','revision','clues','answer','variants','release','hints','close','reveal'])||
    !validId(value.id)||!Number.isSafeInteger(value.revision)||value.revision<1)
  throw Error('Invalid teaser revision');
 const {id,revision}=value;
 const round={id,clues:value.clues,answer:value.answer,variants:value.variants??[]};
 new SecretQuizSession({rounds:[round]});
 const schedule={release:value.release??'07:00',hints:value.hints??[],close:value.close??'20:00',reveal:value.reveal??'host'};
 // Validate format and sequence on an ordinary day. Revalidate the actual selected date for DST.
 createDailyTeaserPlan({environment:'isolated-test',date:'2026-02-01',roundId:id,clueCount:round.clues.length,...schedule});
 return structuredClone({id,revision,round,schedule});
}
export function bindTeaserDate(prepared,date,{active=false}={}){
 if(typeof active!=='boolean')throw Error('Invalid active flag');
 // Date-specific code prevents yesterday's guess matching today's repeat of the same teaser.
 const roundId=prepared.id+'-'+date;
 const plan=createDailyTeaserPlan({environment:'isolated-test',enabled:active,approved:active,date,roundId,
  clueCount:prepared.round.clues.length,...prepared.schedule});
 return {round:{...structuredClone(prepared.round),id:roundId},plan};
}
/** Safe scheduling summary. No clues, answer, variants, or publication action. */
export function teaserScheduleSummary(prepared,date,{active=false}={}){
 const {plan}=bindTeaserDate(prepared,date,{active});
 return Object.freeze({date,teaserId:prepared.id,revision:prepared.revision,roundId:plan.roundId,active,
  releaseAt:plan.releaseAt,closeAt:plan.closeAt,hintTimes:plan.hintTimes,revealMode:plan.revealMode});
}
