// Shared by the weekday editor, the planner and pineapple-daily-theme-post.
// Work in UK calendar dates. One step means the next matching weekday, even
// when an override wins, a post is skipped or the UK clocks change.
const DAY=86400000;
const uk=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit'});
const count=x=>Number.isInteger(x)&&x>=1&&x<=52;
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]+$/.test(x);
function midnight(date){
  if(typeof date!=='string'||!/^\d{4}-\d\d-\d\d$/.test(date))return NaN;
  const ms=Date.parse(date+'T00:00:00Z');
  return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===date?ms:NaN;
}
const weekday=ms=>new Date(ms).getUTCDay()||7;
export function nextWeekday(wanted,now=Date.now()){
  const parts=Object.fromEntries(uk.formatToParts(now).map(p=>[p.type,p.value]));
  const ms=midnight(parts.year+'-'+parts.month+'-'+parts.day);
  return new Date(ms+((wanted-weekday(ms)+7)%7)*DAY).toISOString().slice(0,10);
}
export function validCycle(rule){
  if(!rule||!Number.isInteger(rule.weekday)||rule.weekday<1||rule.weekday>7)return false;
  const start=midnight(rule.cycle_start),ids=rule.alternative_theme_ids,weeks=rule.cycle_alternative_weeks;
  return Number.isFinite(start)&&weekday(start)===rule.weekday&&count(rule.cycle_weeks)&&
    id(rule.regular_theme_id)&&Array.isArray(ids)&&ids.length>0&&ids.every(id)&&
    new Set([rule.regular_theme_id,...ids]).size===ids.length+1&&
    Array.isArray(weeks)&&weeks.length===ids.length&&weeks.every(count)&&
    ['sequence','random'].includes(rule.cycle_order)&&typeof rule.cycle_repeat==='boolean'&&
    (rule.cycle_pattern===undefined||['return','continuous'].includes(rule.cycle_pattern));
}
// One reproducible shuffle per pass through the alternatives. The order is
// independent of preview time, so a multi-week alternative stays together.
function orderFor(rule,pass){
  const order=rule.alternative_theme_ids.map((_,i)=>i);
  if(rule.cycle_order!=='random')return order;
  let state=2166136261;
  for(const ch of rule.cycle_start+'|'+rule.regular_theme_id+'|'+pass)
    state=Math.imul(state^ch.charCodeAt(0),16777619);
  for(let i=order.length-1;i>0;i--){
    state=(state+0x6D2B79F5)|0;
    let n=Math.imul(state^(state>>>15),1|state);
    n^=n+Math.imul(n^(n>>>7),61|n);
    const j=Math.floor(((n^(n>>>14))>>>0)/4294967296*(i+1));
    [order[i],order[j]]=[order[j],order[i]];
  }
  return order;
}
export function cyclePick(rule,date){
  const target=midnight(date);
  if(!validCycle(rule)||!Number.isFinite(target)||weekday(target)!==rule.weekday)return null;
  const week=(target-midnight(rule.cycle_start))/(7*DAY);
  const main=rule.regular_theme_id,run=rule.cycle_weeks,lengths=rule.cycle_alternative_weeks;
  if(week<run)return main;
  // Continuous runs the main theme once, then every alternative in turn.
  // A missing pattern is an older saved rule: keep the existing return behaviour.
  if(rule.cycle_pattern==='continuous'){
    const span=lengths.reduce((total,n)=>total+n,run);
    const pass=Math.floor(week/span);
    if(!rule.cycle_repeat&&pass>0)return main;
    let remaining=week%span;
    if(remaining<run)return main;
    remaining-=run;
    for(const index of orderFor(rule,pass)){
      if(remaining<lengths[index])return rule.alternative_theme_ids[index];
      remaining-=lengths[index];
    }
    return null;
  }
  const span=lengths.reduce((total,n)=>total+run+n,0);
  const pass=Math.floor(week/span);
  if(!rule.cycle_repeat&&pass>0)return main;
  let remaining=week%span;
  for(const index of orderFor(rule,pass)){
    if(remaining<run)return main;
    remaining-=run;
    if(remaining<lengths[index])return rule.alternative_theme_ids[index];
    if(!rule.cycle_repeat)return main;
    remaining-=lengths[index];
  }
  return null;
}
