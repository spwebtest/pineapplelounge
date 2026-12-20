/** Trusted server-only preparation of a finite calendar of approved Daily Teasers.
 * Reuses UK/DST plan, creates stable date-specific round IDs, never posts or
 * automatically approves content. The future DB materializer must atomically
 * protect the stable ID against an already started/posted/replaced round.
 */
import {createPublicDailyTeaser} from './public-daily-teaser.mjs';
import {createPublicGuessQuestion} from './public-guess-content.mjs';
const validId=s=>typeof s==='string'&&/^[a-z0-9-]{1,32}$/.test(s);
export function prepareDailyTeaserCalendar({environment,enabled=false,testChatId,topicId,excludedChatIds,entries,now=Date.now()}={}){
 if(environment!=='isolated-test'||typeof enabled!=='boolean'||!Number.isSafeInteger(testChatId)||testChatId>=0||topicId!==806||
 !Array.isArray(excludedChatIds)||!excludedChatIds.length||excludedChatIds.some(x=>!Number.isSafeInteger(x)||x>=0)||excludedChatIds.includes(testChatId)||
 !Array.isArray(entries)||entries.length>31||!Number.isSafeInteger(now)||now<0)throw Error('Explicit bounded test calendar required');
 const dates=new Set(),contentIds=new Set(),rows=[],summary=[];
 for(const entry of entries){
  if(!entry||typeof entry!=='object'||(entry.suspense!==undefined&&typeof entry.suspense!=='boolean')||entry.approved!==true||!validId(entry.contentId)||dates.has(entry.date)||contentIds.has(entry.contentId)||!Number.isSafeInteger(entry.revision)||entry.revision<1)throw Error('Unique approved daily content required');
  dates.add(entry.date);contentIds.add(entry.contentId);
  const teaser=createPublicDailyTeaser({environment,enabled,approved:true,testChatId,topicId,date:entry.date,teaserId:'daily',
   revision:entry.revision,question:entry.question,answer:entry.answer,variants:entry.variants??[],hints:entry.hints??[],hintTimes:entry.hintTimes??[],
   release:entry.release??'07:00',close:entry.close??'20:00',reveal:entry.reveal??'scheduled'});
  const {scope,schedule,privateRound}=teaser;
  if(schedule.releaseAt<=now||schedule.releaseAt-now>32*86400000)throw Error('Only future bounded dates may be prepared');
  const message=createPublicGuessQuestion({testChatId,topicId,question:entry.question,format:'riddle'});
  const row={round_id:scope.roundId,revision:scope.revision,chat_id:scope.testChatId,topic_id:scope.topicId,enabled,approved:true,
   starts:schedule.releaseAt,ends:schedule.closeAt,start_body:message.payload.text,answer:privateRound.answer,variants:[...privateRound.variants],hint_times:[...schedule.hintTimes],hints:(entry.hints??[]).map(h=>h.trim()),reveal_mode:schedule.revealMode,suspense:entry.suspense!==false};
  rows.push(Object.freeze({...row,variants:Object.freeze(row.variants),hint_times:Object.freeze(row.hint_times),hints:Object.freeze(row.hints)}));
  summary.push(Object.freeze({contentId:entry.contentId,roundId:scope.roundId,date:entry.date,revision:scope.revision,releaseAt:schedule.releaseAt,closeAt:schedule.closeAt,enabled}));
 }
 rows.sort((a,b)=>a.starts-b.starts);summary.sort((a,b)=>a.releaseAt-b.releaseAt);
 return Object.freeze({privateRows:Object.freeze(rows),scheduleSummary:Object.freeze(summary)});
}
