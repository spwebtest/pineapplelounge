import {createDailyTeaserPlan} from './daily-teaser-plan.mjs';
import {preparePublicGuessContent} from './public-guess-content.mjs';

/** Public daily teaser planning only; no worker, cron, transport or actual approval.
 * Trusted host supplies approved content and a public-only delivery scope.
 * The durable adapter must atomically compare revision and enqueue the due action.
 * Reuse existing UK/DST scheduling logic, not a second time zone implementation. */
export function createPublicDailyTeaser({environment,enabled=false,approved=false,testChatId,topicId,date,teaserId,revision,question,answer,variants=[],hints=[],hintTimes=[],release='07:00',close='20:00',reveal='scheduled'}={}){
 if(environment!=='isolated-test'||typeof enabled!=='boolean'||typeof approved!=='boolean'||!Number.isSafeInteger(testChatId)||testChatId>=0||!Number.isSafeInteger(topicId)||topicId<=0||typeof teaserId!=='string'||!/^[a-z0-9-]{1,32}$/.test(teaserId)||!Number.isSafeInteger(revision)||revision<1||!Array.isArray(hints)||hints.length>10||hints.some(h=>typeof h!=='string'||!h.trim()||h.length>1000))throw Error('Explicit approved test teaser required');
 const c=preparePublicGuessContent({format:'riddle',question,answer,variants});
 const roundId=teaserId+'-'+date;
 const plan=createDailyTeaserPlan({environment,enabled,approved,date,roundId,release,close,reveal,hints:hintTimes,clueCount:1+hints.length});
 const allHints=hints.map(h=>h.trim());
 // Do not persist or return any answer/future hint in the public schedule.
 const schedule=Object.freeze({date,roundId,revision,releaseAt:plan.releaseAt,hintTimes:plan.hintTimes,closeAt:plan.closeAt,revealMode:plan.revealMode,active:enabled&&approved});
 const scope=Object.freeze({testChatId,topicId,roundId,revision});
 const action=(kind,extra={})=>Object.freeze({...scope,id:'public-teaser:'+roundId+':'+revision+':'+kind,kind,...extra});
 function nextDue(now,state){
  if(!Number.isSafeInteger(now)||now<0||!state||!['draft','starting','open','closed','revealed','cancelled'].includes(state.phase)||!Number.isInteger(state.releasedHints)||state.releasedHints<0||state.releasedHints>allHints.length)throw Error('Invalid durable teaser state');
  if(state.roundId!==roundId||state.revision!==revision)throw Error('Stale teaser revision');
  if(!schedule.active||['starting','revealed','cancelled'].includes(state.phase)||now<plan.releaseAt)return null;
  if(state.phase==='draft')return now<plan.closeAt?action('start',{text:c.preview.caption}):null;
  if(state.phase==='closed')return now>=plan.closeAt&&reveal==='scheduled'?action('reveal'):null;
  if(now>=plan.closeAt)return action('close');
  const i=state.releasedHints;
  return i<allHints.length&&now>=plan.hintTimes[i]?action('hint-'+(i+1),{hintNumber:i+1,text:allHints[i]}):null;
 }
 return Object.freeze({schedule,scope,privateRound:c.privateRound,acceptsAt:plan.acceptsAt,nextDue});
}
