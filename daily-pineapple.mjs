import {lockGames} from './bot-lock-in-games.mjs';

const names = {teaser:'Morning Glory', hot:'Hot & Cold', box:'Mystery Box', showdown:'Showdown Saturday'};
const london = options => new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',...options});
const date = london({weekday:'long',day:'numeric',month:'long',year:'numeric'});
const time = london({hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const stamp = london({weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const day = 86400000;
export const issueDate = t => date.format(t);
export const when = t => stamp.format(t);
const title = r => names[r.kind] || lockGames[r.game]?.title || 'Lock In or Pass';
const states = {open:'Live',paused:'Paused',held:'Needs review',closed:'Awaiting reveal',starting:'Starting',draft:'Scheduled',revealed:'Finished'};

export function digest(rounds, now) {
  const recent = [], today = [], later = [], activity = [];
  let live = 0, attention = 0;
  for (const r of [...rounds].sort((a,b)=>a.opensAt-b.opensAt)) {
    if (!Object.hasOwn(states,r.phase)) continue;
    const name = title(r);
    const {opensAt:start,closesAt:end,phase} = r;
    if (phase === 'revealed') {
      // The dashboard exposes the scheduled close, not a reveal timestamp.
      if (end <= now-day || end > now) continue;
      const score = r.kind === 'showdown' ? 'poll closed' :
        r.players === 0 ? 'no players' : r.players+' player'+(r.players===1?'':'s')+' · '+r.correct+' correct';
      recent.push({end,text:name+' — '+score});
    } else if (phase === 'draft' && start > now) {
      if (start > now+7*day) continue;
      if (issueDate(start) === issueDate(now)) today.push(time.format(start)+' · '+name);
      else later.push(when(start)+' · '+name);
    } else if (phase === 'open' && end > now && start <= now) {
      live++;
      today.push('Live · '+name+' until '+time.format(end)+(issueDate(end)!==issueDate(now)?' '+london({weekday:'short'}).format(end):''));
    } else attention++;
    const check = (phase==='draft' && start<=now) || (phase==='open' && end<=now);
    activity.push([name,check?'Check status':states[phase],when(phase==='revealed'?end:start)]);
  }
  return {
    stats:[['Live',live],['Due today',today.length-live],['Finished in 24h',recent.length],['Check status',attention]],
    activity,
    fields:[
      ['📣 Announcements','', 'Add a welcome or a reminder'],
      ['📸 Photo theme','', 'What’s today’s theme?'],
      ['🎮 Today’s games',today.join('\n'),'Add a game or challenge'],
      ['📰 Last 24 hours',recent.sort((a,b)=>b.end-a.end).map(x=>x.text).join('\n'),'Add a highlight from the past day'],
      ['📅 Socials & polls','','Add a meet-up or voting deadline'],
      ['🔜 Coming up',later.slice(0,5).join('\n'),'Add an upcoming event'],
      ['😂 Daily dose','','Add a dad joke or mini teaser']
    ]
  };
}
export function edition(now,fields) {
  const lines = fields.filter(f=>f.enabled && f.text.trim()).map(f=>f.heading+'\n'+f.text.trim());
  return lines.length ? ['🍍 THE DAILY PINEAPPLE\n'+issueDate(now),...lines].join('\n\n') : '';
}
