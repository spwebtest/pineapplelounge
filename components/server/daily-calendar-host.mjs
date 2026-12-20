/** Server-only host boundary, not an HTTP handler. No browser credentials or DB
 * credentials are accepted. Inject a real trusted server authorizer and a private
 * atomic store; this module does not implement authentication or connect to DB.
 */
import {prepareDailyTeaserCalendar} from './daily-teaser-calendar.mjs';
const CHAT=-1003721235759, TOPIC=806;
export function createDailyCalendarHost({environment,authorizeHost,store,excludedChatIds,now=Date.now}={}){
 if(environment!=='isolated-test'||typeof authorizeHost!=='function'||typeof store?.materialize!=='function'||typeof now!=='function'||
 !Array.isArray(excludedChatIds)||!excludedChatIds.length||excludedChatIds.some(x=>!Number.isSafeInteger(x)||x>=0||x===CHAT))throw Error('Explicit isolated host configuration required');
 const exclusions=Object.freeze([...excludedChatIds]);
 const materialize=store.materialize.bind(store);
 return Object.freeze({
  async save({credential,entries,enabled=false}={}){
   // Authorization must independently verify the credential, privilege and scope.
   // An enabled save is a separate operation from saving a disabled plan.
   if(typeof enabled!=='boolean')throw Error('Invalid calendar activation');
   const action=enabled?'enable-daily-calendar':'save-disabled-daily-calendar';
   let allowed=false;
   try{allowed=(await authorizeHost(credential,action,'pineapple-games-test-806'))?.allowed===true;}catch{}
   if(allowed!==true)throw Error('Calendar access denied');
   const plan=prepareDailyTeaserCalendar({environment,enabled,testChatId:CHAT,topicId:TOPIC,excludedChatIds:exclusions,entries,now:now()});
   // The store must implement one atomic transaction, owner/operator only.
   // Errors can contain private SQL details; never forward them to callers.
   let result;
   try{result=await materialize(plan.privateRows,CHAT,TOPIC);}catch{throw Error('Calendar save failed');}
   if(!result||['inserted','revised','unchanged'].some(k=>!Number.isSafeInteger(result[k])||result[k]<0)||
   result.inserted+result.revised+result.unchanged!==plan.privateRows.length)throw Error('Calendar save not confirmed');
   return Object.freeze({inserted:result.inserted,revised:result.revised,unchanged:result.unchanged,schedule:plan.scheduleSummary});
  }
 });
}
