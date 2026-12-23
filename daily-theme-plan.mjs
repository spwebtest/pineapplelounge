// The bot makes the final automatic choice. Only explicit dates reviewed in
// the hub become approved calendar entries. A shuffle never writes anything.
import {checkTestWeek,weekAt} from './bot-theme-week.mjs?v=2';

import {cyclePick} from './daily-theme-cycle.mjs?v=1';

const weekdays=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const day=date=>new Date(date+'T12:00Z').getUTCDay();
const modes={manual:'Manual',fixed:'Fixed',cycle:'Repeat & Rotate',random:'Random',rotate:'Rotation',weighted:'Weighted',off:'Off'};
export function matchesDate(theme,date){
  if(theme.register!=='Seasonal')return theme.day===weekdays[day(date)];
  const md=date.slice(5),start=theme.season_start,end=theme.season_end;
  if(start===end)return md===start;
  return theme.day===weekdays[day(date)] && (start<end?md>=start&&md<=end:md>=start||md<=end);
}
export function choicesFor(theme,date){
  const all=[
    ...window.PineThemeSeasons.activeArt(theme,date),
    ...(theme.artwork||[]).map((ref,i)=>({ref,name:'Original '+(i+1)})),
    ...(theme.variations||[]).flatMap(v=>(v.art||[]).map((ref,i)=>({ref,name:v.name+' '+(i+1)})))
  ];
  const prefix='media:'+theme.owner_id+'/',seen=new Set();
  return all.filter(({ref})=>typeof ref==='string'&&ref.startsWith(prefix)&&
    !ref.split('/').some(x=>!x||x==='.'||x==='..')&&!seen.has(ref)&&seen.add(ref));
}
export function eligible(theme,date,owner,mode='Regular',season='both'){
  if(!theme?.id||theme.owner_id!==owner||!theme.name?.trim()||theme.type==='Social / mixed format'||
    window.PineThemeArt.stage(theme)!=='ready'||theme.telegram_caption.length>1024)return false;
  if(theme.register==='Seasonal'){
    if(mode==='Adults-only'||season==='regular')return false;
  }else if(!['Regular','Adults-only'].includes(theme.register)||season==='seasonal'||
    (mode!=='Mixed'&&theme.register!==mode))return false;
  return matchesDate(theme,date)&&choicesFor(theme,date).length>0;
}
export function choose(pool,previous){
  const others=pool.filter(t=>t.id!==previous?.id);
  return others.length?others[Math.floor(Math.random()*others.length)]:pool[0];
}
export async function readPlan(request,owner,start,now=Date.now()){
  const [week,rules,library]=await Promise.all([
    checkTestWeek(request,now,start),
    request('/rest/v1/daily_theme_post_rules?select=*&order=weekday'),
    request('/rest/v1/daily_themes?select=*&order=name')
  ]);
  if(!Array.isArray(library)||!Array.isArray(rules)||rules.length!==7)throw Error('unavailable');
  const themes=library.filter(t=>t.owner_id===owner);
  for(const row of week.rows){
    const rule=rules.find(r=>r.weekday===(day(row.date)||7));
    if(!rule||!Object.hasOwn(modes,rule.mode))throw Error('unavailable');
    row.mode=rule.mode;
    row.rule=modes[rule.mode];
    if(row.kind==='posted'){
      row.title=themes.find(t=>t.id===row.themeId)?.name||'Posted';
    }
    const occasion=themes.some(t=>t.register==='Seasonal'&&t.is_ready&&
      t.season_start===row.date.slice(5)&&t.season_end===t.season_start);
    const cycle=rule.mode==='cycle'&&!occasion;
    if(row.kind==='later'){
      if(rule.mode==='off')Object.assign(row,{kind:'off',title:'Day switched off'});
      else if(rule.mode==='manual'&&!occasion)Object.assign(row,{kind:'gap',title:'No approved theme'});
      else row.title=occasion?'Fixed-date occasion':row.rule+' weekday rule';
      row.note='Bot preview available within seven days.';
      if(cycle){
        const pick=cyclePick(rule,row.date);
        const theme=themes.find(t=>t.id===pick);
        if(eligible(theme,row.date,owner,'Mixed')){
          row.title=theme.name;
          row.note='Repeat & Rotate · estimated until the seven-day bot preview';
        }else Object.assign(row,{kind:'review',title:'Check Repeat & Rotate',note:'The expected theme is unavailable for this date.'});
      }
    }
    if(row.kind==='planned'&&row.source==='rule')row.note=occasion?'Fixed-date occasion':row.rule+' weekday rule';
    if(row.kind==='gap'&&(rule.mode!=='manual'||occasion||row.eventId)){
      Object.assign(row,{kind:'review',title:'Schedule changed',note:'Refresh the plan to check this date.'});
    }
    if(row.kind==='gap')row.note='Manual · choose a Ready photo theme';
    row.canPick=!row.recorded&&['gap','planned','later','calendar'].includes(row.kind);
    // A conflicting pair of fixed-date occasions can be resolved by an
    // explicit choice, never by the random filler.
    if(row.kind==='review'&&!row.recorded&&!row.eventId&&row.title==='Two or more occasions')row.canPick=true;
  }
  return {...week,themes};
}
export function draftFor(row,theme){
  return {date:row.date,theme,art:choicesFor(theme,row.date)[0].ref};
}
export function eventFor(draft,current,owner){
  const {date,theme,art}=draft;
  if(!eligible(current,date,owner,'Mixed')||current.id!==theme.id||current.register!==theme.register||
     current.name!==theme.name||current.telegram_caption!==theme.telegram_caption||
     current.description!==theme.description||!choicesFor(current,date).some(x=>x.ref===art))
    throw Error('theme-changed');
  return {category:'Daily Themes',club:'Pineapple',title:current.name,event_date:date,event_time:'All day',
    notes:current.telegram_caption,theme_id:current.id,schedule_artwork:art,approval_status:'Approved'};
}
export function prepare(plan,fresh,drafts,owner,now=Date.now()){
  const {time,dates}=weekAt(now);
  if(plan.active!==fresh.active||!drafts.length||new Set(drafts.map(d=>d.date)).size!==drafts.length)
    throw Error('schedule-changed');
  return drafts.map(draft=>{
    const a=plan.rows.find(r=>r.date===draft.date),b=fresh.rows.find(r=>r.date===draft.date);
    if(!a?.canPick||!b?.canPick||b.date<dates[0]||(b.date===dates[0]&&time>=b.time)||
       ['eventId','updated','source','kind','mode','time','title'].some(key=>a[key]!==b[key]))throw Error('schedule-changed');
    const current=fresh.themes.find(t=>t.id===draft.theme.id);
    return {event:eventFor(draft,current,owner),prior:b.eventId,updated:b.updated};
  });
}
export function verified(events,reply){
  return Array.isArray(reply)&&events.length===reply.length&&events.every(event=>
    reply.some(record=>record?.id&&Object.entries(event).every(([field,value])=>record[field]===value)));
}
