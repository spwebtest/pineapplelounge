/** Daily teaser scheduling planner. No timer, cron, database or message transport.
 * Trusted server selects approved content and binds one quiz session. Never accept this
 * plan from an untrusted player. Use the public quiz projection, not private answers. */
const dateRegex=/^\d{4}-\d{2}-\d{2}$/;
const timeRegex=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
const idRegex=/^[a-zA-Z0-9_-]{1,64}$/;
const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function localParts(ms){
 const p=Object.fromEntries(fmt.formatToParts(ms).map(x=>[x.type,x.value]));
 return [p.year+'-'+p.month+'-'+p.day,p.hour+':'+p.minute];
}
function instant(date,local){
 if(typeof date!=='string'||!dateRegex.test(date)||typeof local!=='string'||!timeRegex.test(local))throw Error('Invalid local date/time');
 const base=Date.parse(date+'T'+local+':00Z');
 if(!Number.isFinite(base)||new Date(base).toISOString().slice(0,10)!==date)throw Error('Invalid date');
 const matches=[];
 // Current UK timezone offsets are UTC and UTC+1. Check wider range and reject ambiguous/nonexistent times.
 for(let offset=-120;offset<=120;offset+=30){
  const candidate=base+offset*60000;
  const [d,t]=localParts(candidate);if(d===date&&t===local)matches.push(candidate);
 }
 if(matches.length!==1)throw Error('Ambiguous or nonexistent local time');
 return matches[0];
}
export function createDailyTeaserPlan({environment,enabled=false,approved=false,date,roundId,clueCount=1,
 release='07:00',hints=[],close='20:00',reveal='host'}={}){
 if(environment!=='isolated-test'||typeof enabled!=='boolean'||typeof approved!=='boolean'||typeof roundId!=='string'||!idRegex.test(roundId)||
  !Number.isInteger(clueCount)||clueCount<1||clueCount>20||!Array.isArray(hints)||hints.length!==clueCount-1||
  !['host','scheduled'].includes(reveal))throw Error('Invalid isolated daily teaser plan');
 const times=[release,...hints,close].map(t=>instant(date,t));
 if(times.some((t,i)=>i>0&&t<=times[i-1]))throw Error('Teaser times must increase');
 const starts=times[0],ends=times.at(-1);
 const active=enabled&&approved;
 const key='daily-teaser:'+date+':'+roundId;
 const hintTimes=times.slice(1,-1);
 const action=(name,suffix)=>Object.freeze({id:key+':'+suffix,command:Object.freeze({action:name,...(name==='start'?{}:{roundId})})});
 function now(t){if(!Number.isSafeInteger(t)||t<0)throw Error('Invalid server time');return t}
 return Object.freeze({date,roundId,releaseAt:starts,closeAt:ends,hintTimes:Object.freeze(hintTimes),revealMode:reveal,
  // Enforce the fixed window even if a scheduled worker is late; no late guesses.
  acceptsAt(t){t=now(t);return active&&t>=starts&&t<ends;},
  nextDue(t,view){
   t=now(t);
   if(!active||t<starts)return null;
   if(!view||!['ready','active','complete'].includes(view.phase)||view.totalRounds!==1)throw Error('Expected one bound quiz');
   if(view.phase==='complete')return null;
   if(view.phase==='ready')return t<ends?action('start','start'):null; // Never start an expired teaser.
   const r=view.round;
   if(r?.roundId!==roundId||!Array.isArray(r.clues)||r.clues.length<1||r.clues.length>clueCount)throw Error('Wrong teaser session');
   if(r.phase==='revealed')return null;
   if(r.phase==='closed')return t>=ends&&reveal==='scheduled'?action('reveal','reveal'):null;
   if(r.phase!=='open')throw Error('Unexpected round phase');
   if(t>=ends)return action('close','close');
   const next=r.clues.length-1;
   return next<hintTimes.length&&t>=hintTimes[next]?action('next-clue','hint-'+(next+1)):null;
  }
 });
}
