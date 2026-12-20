// Server-side deployment metadata only. Never read the week from an HTTP body.
// Keep each day's delivery window separate from the lifetime of the timer.
const hour=3600000;
const uk=new Intl.DateTimeFormat('en-GB',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Europe/London'});
const date=t=>uk.format(t).split('/').reverse().join('-');
const invalid=()=>{throw Error('Invalid test week');};

export function prepareTrialWeek(week){
 if(!Array.isArray(week)||week.length<1||week.length>7)invalid();
 const days=[];
 for(const row of week){
  if(!row||Object.keys(row).sort().join(',')!=='closeAt,enabled,releaseAt,revision,roundId')invalid();
  const {roundId,revision,enabled,releaseAt,closeAt}=row;
  if(enabled!==true||!Number.isInteger(revision)||revision<1||revision>2147483647||
    !Number.isSafeInteger(releaseAt)||releaseAt<0||!Number.isSafeInteger(closeAt)||
    closeAt<=releaseAt||closeAt-releaseAt>23*hour||date(releaseAt)!==date(closeAt)||
    roundId!=='daily-'+date(releaseAt))invalid();
  const last=days.at(-1);
  if(last&&(releaseAt<last.until||roundId===last.scope.roundId))invalid();
  const scope=Object.freeze({roundId,revision,testChatId:-1003721235759,topicId:806});
  days.push(Object.freeze({scope,releaseAt,closeAt,until:closeAt+hour}));
 }
 const until=days.at(-1).until;
 if(until-days[0].releaseAt>7*24*hour+hour)invalid();
 return Object.freeze({
  until,
  // Ahead of a release the worker can prime the timer, never deliver.
  next:t=>days.find(day=>t<day.until),
  acceptsWake(key){
   return Number.isSafeInteger(key?.dueAt)&&days.some(d=>
    Object.keys(d.scope).every(k=>key[k]===d.scope[k])&&
    key.dueAt>=d.releaseAt&&key.dueAt<d.until);
  },
  forGuess(message,t){
   const day=days.find(d=>d.releaseAt<=t&&t<d.closeAt);
   if(!day||message?.chat?.id!==day.scope.testChatId||message.message_thread_id!==day.scope.topicId||
      typeof message.text!=='string'||message.text.trim().startsWith('/')||!Number.isSafeInteger(message.date)||
      message.date*1000<day.releaseAt||message.date*1000>t)return null;
   return day;
  }
 });
}
