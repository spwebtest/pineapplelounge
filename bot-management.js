import {lockRequest,hubRequest as requestHub,themeWeekRequest} from './bot-calendar-session.js?v=hub6';
import {lockGames} from './bot-lock-in-games.mjs';
import {pick,suggestion} from './quickie.mjs?v=3';
import {createPaperEditor} from './daily-editor.js?v=mainchat1';
import {digest,when} from './daily-pineapple.mjs?v=morning1';
import {renderOverview,themeRoute} from './bot-overview.js?v=9';
const hubRequest=(target,payload)=>requestHub(target,payload,{includeThemeSettings:true});
const $ = id => document.getElementById(id);
let now=0, version=0;
const editor=createPaperEditor(paperAction);
function node(tag,text,cls) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (cls) el.className = cls;
  return el;
}
function render(rounds) {
  for(const key of ['edition','activity','stats']) $(key).hidden=false;
  const data = digest(rounds,now);
  $('stats').replaceChildren(...data.stats.map(([label,n])=>{
    const card = node('div');
    card.append(node('strong',String(n)),label);
    return card;
  }));
  $('list').replaceChildren(...data.activity.map(([name,state,at])=>{
    const row = node('div','','item');
    row.append(node('strong',name),node('span',state),node('small',at));
    return row;
  }));
  if (!data.activity.length) $('list').textContent = 'No games in this window.';
  $('desk').hidden = false;
}
function clear() {
  resetPanel();
  $('communityState').textContent='';
  version++;
  $('desk').hidden = true;
  for (const id of ['sections','list','stats','preview','window','notice']) $(id).replaceChildren();
  editor.clear();
  now = 0;
  $('refresh').disabled = false;
  $('status').textContent = 'Sign in through Admin Hub as the owner, then refresh.';
}
let openedSection='';
function scrollToRequestedSection(){
  const id=location.hash.slice(1);
  if(!['overview','automation','themeWeek','community','quickie','edition','activity','tools','postingHistory'].includes(id)||id===openedSection)return;
  const section=$(id);
  if(section&&!section.hidden&&(!$('desk').hidden||id==='tools')){
    if(id==='postingHistory')section.open=true;
    openedSection=id;
    section.scrollIntoView({block:'start'});
  }
}
window.addEventListener('hashchange',()=>{openedSection='';scrollToRequestedSection()});
// Keep checks independent of schedule mutations. Drop stale results on logout,
 // settings changes or a page refresh, even when a response is already in flight.
let checkingWeek=null;
function clearWeek(){
  checkingWeek?.abort();
  checkingWeek=null;
  $('weekCheck').textContent='Check week';
  $('weekRows').replaceChildren();
  $('weekStatus').textContent='';
}
const ukDay=new Intl.DateTimeFormat('en-GB',{weekday:'short',day:'numeric',month:'short',timeZone:'Europe/London'});
$('weekCheck').onclick=async()=>{
  if(working||checkingWeek||!sources[0]?.jobs||$('desk').hidden)return;
  clearWeek();
  const check=new AbortController();
  checkingWeek=check;
  const timeout=setTimeout(()=>check.abort(),45000);
  $('weekCheck').disabled=true;
  $('weekStatus').textContent='Checking the test schedule…';
  try{
    const {rows,active,mainTime}=await themeWeekRequest(check.signal);
    if(checkingWeek!==check||check.signal.aborted)return;
    const states={planned:active?'Planned':'Paused',gap:'Needs a theme',off:'Skipped',review:'Check',posted:'Posted'};
    const count=k=>rows.filter(r=>r.kind===k).length;
    const summary=active?count('planned')+' planned':'Posting paused · preview only';
    $('weekStatus').textContent=[summary,count('gap')+' without a theme',count('review')+' to check'].join(' · ');
    $('weekRows').replaceChildren(...rows.map(r=>{
      const item=node('li'),date=node('time',ukDay.format(new Date(r.date+'T12:00:00Z')));
      date.dateTime=r.date;
      date.append(node('small',r.time+' UK'+(r.time!==mainTime?' · override':'')));
      const info=node('div');
      info.append(node('strong',r.title),node('small',r.note));
      const badge=node(r.kind==='gap'?'a':'span',states[r.kind],'weekState');
      if(r.kind==='gap'){
        badge.href='daily-theme-picker.html?plan=week&date='+encodeURIComponent(r.date);
        badge.textContent='Choose theme →';
        badge.setAttribute('aria-label','Choose theme for '+date.firstChild.textContent);
      }
      item.dataset.kind=!active&&r.kind==='planned'?'paused':r.kind;
      item.append(date,info,badge);
      return item;
    }));
  }catch(error){
    if(checkingWeek!==check)return;
    if(error.message==='not-test'&&sources[0]){
      sources[0].themeSettings=null;
      controls();
    }
    $('weekStatus').textContent=error.message==='not-test'?
      'Test destination not confirmed. Check the posting settings.':
      'Week unavailable. Refresh the Hub and try again. Nothing was sent.';
  }finally{
    clearTimeout(timeout);
    if(checkingWeek===check){
      checkingWeek=null;
      $('weekCheck').disabled=working||!sources[0]?.jobs;
      $('weekCheck').textContent='Check again';
    }
  }
};
async function refresh() {
  clearWeek();
  timingMessage='';
  const id = ++version;
  working=true;
  controls();
  $('status').textContent = 'Checking games…';
  try {
    const result = await lockRequest({op:'dashboard'});
    if (id!==version) return;
    if (result?.ok!==true || !Array.isArray(result.rounds)) throw Error();
    now=Date.now();
    render(result.rounds);
    await loadPanel(result.rounds,id);
    if(id!==version)return;
    editor.load(sources[0]?.paper,rounds,now);
    scrollToRequestedSection();
    $('status').textContent = 'Owner · Updated '+when(now);
  } catch(e) {
    if (id!==version) return;
    if (['signin','denied'].includes(e.message)) return clear();
    await loadPanel([],id);
    if(id!==version)return;
    if(sources.some(Boolean)){
      $('desk').hidden=false;
      for(const key of ['edition','activity','stats']) $(key).hidden=true;
      $('suggest').textContent='Check for live games manually before playing.';
      $('status').textContent='Game dashboard offline. Schedule controls are still available. Refresh to retry.';
      scrollToRequestedSection();
    }else{
      $('status').textContent='Couldn’t load games or schedules. Refresh to retry.';
    }
  } finally { if (id===version){ working=false; controls(); } }
}
async function paperAction(action,settings,revision){
  if(working)return null;
  const id=version;
  working=true;controls();
  try{
    const [response]=await hubRequest('main',{action,feature:'daily',settings,revision});
    if(id!==version || !response?.paper)return null;
    sources[0]=response;
    return response.paper;
  }catch{return null;}
  finally{if(id===version){working=false;controls();}}
}
$('refresh').onclick = refresh;
window.addEventListener('storage',e=>{
  if ((!e.key || e.key==='pineapple.community.auth.v1') && !e.newValue) clear();
});
window.addEventListener('pagehide',clear);
window.addEventListener('pageshow',e=>{if(e.persisted) refresh();});

const original='bot-openers/scotts-quickie/original.webp';
const jobKeys=['daily','quickie','themes','polls','teasers','games'];
const labels = {chat:'Main Chat replies',welcome:'Welcome & FAQ',daily:'Daily Pineapple',quickie:'Scotty’s Quickie',themes:'Photo themes',polls:'Game polls',teasers:'Morning Glory',games:'Scheduled games'};
const defaults = {quick:'First correct answer in the chat wins. You’ve got 60 seconds!',
  ...Object.fromEntries(Object.entries(lockGames).map(([key,g])=>[key,'Guess the '+g.answerLabel+' from up to six clues. Lock in your answer or pass.'])),
  teaser:'Post your guess in the test topic. Watch for hints!',hot:'Guess the location and follow the hot and cold clues.',
  showdown:'Choose your favourite in the poll.',box:'Use the clues to guess what’s in the mystery box.'};
const names = {quick:'Scotty’s Quickie',teaser:'Morning Glory',hot:'Hot & Cold',box:'Mystery Box',showdown:'Showdown Saturday'};
for (const key of Object.keys(defaults)) $('introGame').add(new Option(names[key]||lockGames[key].title,key));
let cards=[],sources=[],rounds=[],prefs={},rev=null,dirty=false,working=false,card=-1,timer,until=0,page=0,artVersion=0;
let statusTimer,timingBase=null,timingMessage='';
function readTiming(){
  return {start:$('quickStart').value,end:$('quickEnd').value,frequency:$('quickFrequency').value};
}
function timingChanged(saved,fields){
  return !!saved && (saved.start!==fields.start || saved.end!==fields.end || saved.frequency!==fields.frequency);
}
function timingError({start,end,frequency}){
  if(!['surprise','daily'].includes(frequency))return 'Choose how often to play.';
  if(![start,end].every(t=>/^([01]\d|2[0-3]):[0-5]\d$/.test(t) && t>='10:05' && t<='23:55'))
    return 'Choose both times between 10:05 and 23:55 UK.';
  return start>=end?'Latest must be after earliest.':'';
}
function loadTiming(saved){
  timingBase=saved;
  timingMessage='';
  $('quickStart').value=saved?.start||'';
  $('quickEnd').value=saved?.end||'';
  $('quickFrequency').value=saved?.frequency||'';
}
function timingControls(){
  const q=sources[0]?.quickie,saved=q?.window;
  const available=Number.isSafeInteger(saved?.revision) && !timingError(saved) &&
    sources[0].jobs?.quickie===(q.mode==='auto'||q.mode==='once');
  const edited=timingChanged(timingBase,readTiming());
  if(available && !edited && saved.revision!==timingBase?.revision)loadTiming(saved);
  const stale=available && saved.revision!==timingBase?.revision;
  const error=timingError(readTiming());
  for(const id of ['quickStart','quickEnd','quickFrequency'])$(id).disabled=working || !available || stale;
  $('saveQuickWindow').disabled=working || !available || stale || !edited || !!error;
  $('resetQuickWindow').disabled=working || !available || !edited;
  $('auto').disabled=working || !available || !!edited || dirty;
  $('quickWindowNote').textContent=!available?'Timing unavailable. Refresh status to check the saved settings.':
    stale?'Timing changed elsewhere. Reset edits to load the latest settings.':
    error || (edited?'Unsaved timing. Save or reset your edits.':timingMessage ||
      (q.mode==='auto'?'Changes apply to future surprises.':'Saving timing leaves surprises off. Enable them separately.'));
}
for(const id of ['quickStart','quickEnd','quickFrequency'])$(id).oninput=()=>{
  timingMessage='';
  timingControls();
};
$('resetQuickWindow').onclick=()=>{
  loadTiming(sources[0].quickie.window);
  timingControls();
};
$('saveQuickWindow').onclick=async()=>{
  if(working || $('saveQuickWindow').disabled)return;
  const settings=readTiming(),revision=timingBase.revision,id=version,q=sources[0].quickie;
  if(q.mode==='auto' && q.phase==='scheduled' && !confirm('Change the timing for Scotty’s Quickie? The next surprise may move.'))return;
  working=true;
  controls();
  $('autoNote').textContent='';
  $('quickWindowNote').textContent='Saving timing…';
  let result;
  try{[result]=await hubRequest('main',{action:'quick_window',feature:'quickie',settings,revision});}catch{}
  if(id!==version)return;
  const saved=result?.quickie?.window;
  sources[0]=result;
  if(!result?.windowConflict && saved?.revision===revision+1 && !timingChanged(saved,settings)){
    loadTiming(saved);
    timingMessage=result.windowRescheduled?'Timing saved. Next surprise rescheduled.':
      result.quickie.mode==='auto'?'Timing saved for future surprises.':'Timing saved. Surprises are still off.';
  }else if(!result?.windowConflict){
    $('autoNote').textContent='Couldn’t confirm the new timing. Refresh status before trying again.';
  }
  working=false;
  controls();
};
function resetPanel(){
  $('overview').replaceChildren();
  clearWeek();
  loadTiming(null);
  $('quickWindowNote').textContent='';
  clearTimeout(statusTimer);
  clearInterval(timer);
  cards=[];sources=[]; rounds=[];prefs={};rev=null;dirty=false;working=false;card=-1;until=0;page=0;artVersion++;
  for(const id of ['autoState','playRule','autoNote','artLabel','gallery','timeline','clocks','question','answer','saveNote','quickNote','artStatus','clockNote','suggest','calendarNote']) $(id).replaceChildren();
  $('poster').removeAttribute('src');
  $('artLink').removeAttribute('href');
  $('artLink').hidden=true;
  $('intro').value='';
  $('clock').textContent='Start 60s';
  $('occasion').checked=false;
}
function controls(){
  $('cardCount').textContent=cards.length?' · '+cards.length+' questions':'';
  for(const id of ['shuffle','clock','reveal','copyQuestion','copyAnswer'])$(id).disabled=!cards.length;
  editor.busy(working);
  $('refresh').disabled=working;
  $('emergency').disabled=working;
  $('saveHub').disabled=working || rev===null || !dirty;
  $('timeline').replaceChildren();
  $('clocks').replaceChildren();
  const [main,games]=sources;
  if(!working)renderOverview($('overview'),main,games);
  const route=themeRoute(main?.themeSettings);
  $('weekCheck').hidden=route==='main';
  $('weekCheck').disabled=working||!!checkingWeek||!main?.jobs||route==='main';
  $('weekHint').textContent=route==='main'?
    'The live group is selected. Use Weekday rules & history to check live posts. The week preview is test only.':
    'Preview the test week in UK time. Tap an empty day to choose a theme. Checking the week never sends a post.';
  if(route==='main')clearWeek();
  const states={...main?.jobs,...games?.jobs};
  const community=main?.community;
  $('communityState').textContent=community?'Test group · Welcomes '+(community.enabled?'on':'off')+' · FAQ '+(community.faqEnabled?'on':'off')+' · Chat replies '+(community.chatEnabled===true?'on':community.chatEnabled===false?'off':'unconfirmed'):'Community status unavailable. Open the editors to check.';
  const q=main?.quickie;
  const on=q?.mode==='auto'||q?.mode==='once';
  const unavailable=!q || states.quickie!==on;
  const state=unavailable?'Unavailable':q.phase==='held'?'Check the test topic before restarting':
    !on?'Off':q.mode==='once'?'One test':'Surprises on';
  const next=q?.due?(' · '+({open:'Reveal due',scheduled:'Next start',opening:'Opening',revealing:'Revealing'}[q.phase]||'Due')+' '+when(Date.parse(q.due))):'';
  const last=q?.last==='Game clash · skipped'?'Skipped because another game was active or due soon':q?.last;
  $('autoState').textContent=state+next+(!on&&last?' · '+last+' · '+when(Date.parse(q.at)):'');
  $('playRule').textContent=q?.phase==='open'?
    (q.replyOnly?'Live · Reply directly to the Quickie poster. Other guesses go to Morning Glory.':'Live · Guess in the Games Test topic.'):
    'One-off tests can run outside the window. During Morning Glory, reply directly to the Quickie poster. Tests skip clashes near the reveal.';
  clearTimeout(statusTimer);
  if(!working && on && !unavailable && q.due){
    const delay=Date.parse(q.due)-Date.now();
    if(Number.isFinite(delay)&&delay>=-120000){
      statusTimer=setTimeout(()=>{if(!document.hidden)automation('read');},Math.max(10000,delay+8000));
    }
  }
  $('auto').hidden=on;
  $('once').hidden=on;
  $('once').disabled=working||unavailable||dirty;
  timingControls();
  $('stopQuick').hidden=!on;
  $('stopQuick').disabled=working;
  $('checkQuick').disabled=working;
  $('artLabel').textContent=(prefs.art?'Artwork inbox':'Original poster')+(dirty?' · Save defaults before enabling a round.':' · Tap the image to open it.');

  for(const key of jobKeys){
    const label=labels[key];
    const active=states[key],row=node('div','','item');
    if(key==='themes'&&route!=='test'){
      const link=node('a','Check settings →');
      link.href='daily-theme-picker.html?posting=rules#postControls';
      const info=route!=='main'?'Check destination':!main.themeSettings.enabled?'Live group · Posting paused':
        active===true?'Live group · Clock on':active===false?'Live group · Clock paused':'Live group · Check clock';
      row.append(node('strong',label),node('span',info),link);
      $('clocks').append(row);
      continue;
    }
    if(key==='daily'){
      const link=node('a','Manage →');
      link.href='#edition';
      row.append(node('strong',label),node('span',!main?.paper?'Unavailable':main.paper.next?'Daily':active?'Approved issue':'Off'),link);
      $('clocks').append(row);
      continue;
    }
    if(key==='quickie'){
      const link=node('a','Manage →');
      link.href='#quickie';
      row.append(node('strong',label),node('span',state),link);
      $('clocks').append(row);
      continue;
    }
    const available=typeof active==='boolean';
    const btn=node('button',active?'Pause':'Resume');
    const off=key==='themes'&&!main?.themeTime || key==='polls'&&!main?.pollsEnabled;
    btn.disabled=working || !available || (!active && off);
    btn.onclick=()=>change(key,active?'pause':'resume');
    row.append(node('strong',key==='themes'?label+' · Test group':label),node('span',!available?'Unavailable':!active?'Paused':off?'Clock on · check settings':'Clock on'));
    if(available)row.append(btn);
    $('clocks').append(row);
  }
  $('calendarNote').textContent=(route==='test' && main?.jobs?.themes && main.themeTime?'Daily test photo check at '+main.themeTime+' UK. ':'')+
    'Game starts, test polls, test theme history and schedule changes · UK time. Failed, uncertain or held items need review.';
  const lines=[];
  if(main?.paper?.next)lines.push([Date.parse(main.paper.next),labels.daily,'Daily check']);
  for(const issue of main?.paper?.issues||[])if(issue.due)lines.push([Date.parse(issue.due),labels.daily,issue.phase]);
  if(q?.due)lines.push([Date.parse(q.due),labels.quickie,q.phase==='open'?'Reveal due':q.phase]);
  for(const x of main?.posts||[])lines.push([Date.parse(x.at),x.kind,x.status]);
  for(const src of sources)for(const x of src?.events||[])lines.push([Date.parse(x.at),labels[x.feature],['daily','quickie','welcome'].includes(x.feature)?x.operation:x.operation==='resume'?'Resumed':'Paused']);
  for(const r of rounds){
    if(!Number.isFinite(r.opensAt)||r.opensAt>=Date.now()+7*86400000)continue;
    const name=names[r.kind]||lockGames[r.game]?.title||'Lock In';
    lines.push([r.opensAt,name,r.phase]);
    if(['draft','open'].includes(r.phase)&&!r.control&&Number.isFinite(r.closesAt)&&r.closesAt>r.opensAt)
      lines.push([r.closesAt,name,r.kind==='showdown'?'Poll closes':'Reveal due']);
  }
  for(const [at,title,status] of lines.filter(([at])=>Number.isFinite(at)).sort((a,b)=>b[0]-a[0])){
    const row=node('div','','item');
    row.append(node('small',when(at)),node('strong',title),node('span',status));
    $('timeline').append(row);
  }
  if(!lines.length)$('timeline').textContent='No activity available.';
}
async function loadPanel(data,id){
  rounds=data;
  working=true;
  controls();
  $('clockNote').textContent='Checking schedules…';
  let results;
  try {results=await hubRequest('both',{action:'read'});}catch {results=[null,null];}
  if(id!==version)return;
  sources=results;
  const main=sources[0];
  if(!dirty){
    prefs=main?.preferences||{};
    rev=main?.revision??null;
  } else if(main?.revision!==rev){
    $('saveNote').textContent='Defaults changed elsewhere or unavailable. Reload the page to discard your edits and check.';
  }
  $('occasion').checked=!!prefs.occasion;
  $('intro').value=intro();
  const previous=cards[card];
  cards=[];
  if(Array.isArray(main?.manualCards)&&main.manualCards.length>1&&main.manualCards.every(a=>Array.isArray(a)&&a.length===3&&a.every(v=>typeof v==='string')))cards=main.manualCards;
  if(!cards.length){
    resetRound();card=-1;
    $('question').textContent='Refresh to load the question bank.';
  }else if(!previous||!cards[card]||cards[card].some((v,i)=>v!==previous[i]))draw();
  else question();
  suggest();
  $('artLink').hidden=true;
  if(main)poster(prefs.art||original);
  working=false;
  controls();
  $('clockNote').textContent=results.every(Boolean)?'': 'Some schedules are unavailable. Refresh to recheck. No changes confirmed for missing schedules.';
}
async function automation(action){
  if(working)return;
  if(action==='quick_auto' && $('auto').disabled)return;
  const schedule=timingBase?.frequency==='daily'?'Daily from tomorrow.':'Every 2–5 days, starting in 1–4 days.';
  const prompt={
    quick_once:'Schedule one Quickie in Pineapple Games Test in two minutes? If Morning Glory is open, players must reply directly to the Quickie poster.',
    quick_auto:'Enable recurring surprises in Pineapple Games Test between '+timingBase?.start+' and '+timingBase?.end+' UK time? '+schedule,
    pause:'Stop Quickie? This cancels pending rounds and any unsent answer. A post already in progress may still arrive.'
  }[action];
  if(prompt&&!confirm(prompt))return;
  const id=version;
  timingMessage='';
  working=true;
  controls();
  $('autoNote').textContent='Checking Quickie…';
  let result;
  try{[result]=await hubRequest('main',{action,feature:'quickie'});}catch{}
  if(id!==version)return;
  sources[0]=result;
  working=false;
  controls();
  const q=result?.quickie;
  const expected={quick_once:'once',quick_auto:'auto',pause:'off'}[action];
  $('autoNote').textContent=(!q || (expected && expected!==q.mode) || result.jobs.quickie!==(q.mode!=='off'))?
    'Couldn’t confirm the schedule. Refresh status before trying again.':action==='read'?'Status refreshed.':'Schedule updated.';
}
$('once').onclick=()=>automation('quick_once');
$('auto').onclick=()=>automation('quick_auto');
$('stopQuick').onclick=()=>automation('pause');
$('checkQuick').onclick=()=>automation('read');
document.addEventListener('visibilitychange',()=>{
  const q=sources[0]?.quickie;
  if(!document.hidden && q?.due && Date.parse(q.due)<=Date.now() && !working)automation('read');
});
async function change(key,action){
  if(working)return;
  const all=action==='pause_all';
  if(!confirm(all?'Pause all six schedules, automatic welcomes, the FAQ and Main Chat banter? This pauses live photo themes too if enabled. Posts already in progress may finish.':
    (action==='resume'?'Resume '+labels[key]+'? Overdue items may post immediately.':
      key==='themes'?'Pause the photo theme clock? This covers the current destination, including live if it has changed.':
      'Pause '+labels[key]+'? In-progress games may miss updates.')))return;
  const id=version;
  working=true;
  controls();
  $('autoNote').textContent='';
  if(all||key==='themes')clearWeek();
  $('clockNote').textContent='Checking changes…';
  const target=all?'both':key==='games'?'games':'main';
  let result;
  try{result=await hubRequest(target,{action,feature:key});}catch{result=[null,null];}
  if(id!==version)return;
  if(target!=='games')sources[0]=result[0];
  if(target!=='main')sources[1]=result[1];
  if(all)timingMessage='';
  if(all && result[0]?.paper)editor.load(result[0].paper,rounds,Date.now());
  const states={...sources[0]?.jobs,...sources[1]?.jobs};
  const keys=all?jobKeys:[key];
  const missed=keys.filter(k=>states[k] !== (action==='resume'));
  if(all && (sources[0]?.community?.enabled!==false || sources[0]?.community?.faqEnabled!==false))missed.push('welcome');
  if(all && sources[0]?.community?.chatEnabled!==false)missed.push('chat');
  $('clockNote').textContent=missed.length?'Unconfirmed: '+missed.map(k=>labels[k]).join(', ')+'. Refresh to check.':
    all?'All six schedules, automatic welcomes, the FAQ and Main Chat banter are off.':labels[key]+(action==='resume'?' resumed.':' paused.');
  working=false;
  controls();
}
$('emergency').onclick=()=>change('all','pause_all');
function intro(key=$('introGame').value){return prefs.lines?.[key]??defaults[key];}
function suggest(){
  const clash=rounds.some(r=>['open','starting','paused'].includes(r.phase) || (r.phase==='draft' && Math.abs(r.opensAt-Date.now())<600000));
  $('suggest').textContent=clash?'A game is active, paused or due shortly. Check the schedule before playing.':
    prefs.occasion && suggestion(Date.now(),prefs.seed||0)?'Today’s a Quickie day! Try the round below when the chat is quiet.':'Pick a spontaneous one-minute challenge whenever you fancy.';
}
function edit(){
  dirty=true;
  $('saveNote').textContent='Unsaved changes';
  controls();
}
$('introGame').onchange=()=>{$('intro').value=intro();};
$('intro').oninput=()=>{
  prefs.lines={...prefs.lines,[$('introGame').value]:$('intro').value};
  edit();question();
};
$('occasion').onchange=()=>{
  prefs.occasion=$('occasion').checked;
  prefs.seed??=Math.floor(Math.random()*100000);
  edit();suggest();
};
$('saveHub').onclick=async()=>{
  if(working||rev===null)return;
  const id=version, settings=JSON.stringify(prefs);
  working=true;controls();
  try{
    const [result]=await hubRequest('main',{action:'save',settings:JSON.parse(settings),revision:rev});
    if(id!==version)return;
    if(!result || result.revision!==rev+1)throw Error();
    sources[0]=result;
    rev=result.revision;
    dirty=JSON.stringify(prefs)!==settings;
    $('saveNote').textContent=dirty?'New edits still need saving.':'Saved for manual hosting.';
  }catch{
    if(id===version)$('saveNote').textContent='Save unconfirmed. Copy edits before reloading to check for changes.';
  }finally{if(id===version){working=false;controls();}}
};
function question(){
  if(card<0)return;
  const [type,prompt]=cards[card];
  $('question').textContent=['⚡ Scotty’s Quickie · '+type,intro('quick').trim(),prompt].filter(Boolean).join('\n\n');
}
function resetRound(){
  clearInterval(timer);until=0;
  $('clock').textContent='Start 60s';
  $('answer').hidden=$('copyAnswer').hidden=true;
  $('answer').textContent=$('quickNote').textContent='';
}
function draw(){
  resetRound();
  card=pick(card<cards.length?card:-1,cards.length);
  question();
}
$('shuffle').onclick=()=>{if(until<=Date.now()||confirm('End this timer and draw another round?'))draw();};
$('reveal').onclick=()=>{
  $('answer').textContent='⚡ Scotty’s Quickie · '+cards[card][2];
  $('answer').hidden=$('copyAnswer').hidden=false;
};
$('clock').onclick=()=>{
  if(until>Date.now())return;
  until=Date.now()+60000;
  const tick=()=>{
    const left=Math.ceil((until-Date.now())/1000);
    $('clock').textContent=left>0?left+'s remaining':'Time’s up · Restart';
    if(left<=0)clearInterval(timer);
  };
  timer=setInterval(tick,250);tick();
};
for(const [btn,source] of [['copyQuestion','question'],['copyAnswer','answer'],['copyIntro','intro']]){
  $(btn).onclick=async()=>{
    if($(source).hidden)return;
    const note=$(source==='intro'?'saveNote':'quickNote');
    try{await navigator.clipboard.writeText(source==='intro'?intro():$(source).textContent);note.textContent='Text copied. Nothing sent.';}
    catch{note.textContent='Select and copy the text manually.';}
  };
}
function showPoster(url){
  $('poster').onerror=()=>{ $('artLabel').textContent='Artwork unavailable. Refresh or choose another image.'; };
  $('poster').src=url;
  $('artLink').href=url;
  $('artLink').hidden=false;
}
async function poster(path){
  const v=version;
  try{
    const [url]=await hubRequest('art',{paths:[path]});
    if(!url)throw Error();
    if(v===version && path===(prefs.art||original))showPoster(url);
  }catch{if(v===version)$('artLabel').textContent='Artwork unavailable. Refresh to retry.';}
}
async function gallery(){
  const id=++artVersion, paths=sources[0]?.art||[], start=page*8;
  $('gallery').replaceChildren();
  $('backArt').disabled=!page;
  $('moreArt').disabled=start+8>=paths.length;
  $('artStatus').textContent=paths.length?'Loading artwork…':'No inbox images available.';
  if(!paths.length)return;
  try{
    const urls=await hubRequest('art',{paths:paths.slice(start,start+8)});
    if(id!==artVersion)return;
    $('artStatus').textContent='Artwork inbox · '+(start+1)+'–'+(start+urls.length)+' of '+paths.length+'. Choose an image, then save defaults.';
    urls.forEach((url,i)=>{
      if(!url)return;
      const el=node('button'),img=node('img');
      img.src=url;img.alt='Choose artwork '+(start+i+1);
      el.append(img);
      el.onclick=()=>{prefs.art=paths[start+i];showPoster(url);edit();$('artPicker').open=false;};
      $('gallery').append(el);
    });
  }catch{if(id===artVersion)$('artStatus').textContent='Couldn’t load artwork. Close and reopen to retry.';}
}
$('artPicker').ontoggle=()=>{if($('artPicker').open)gallery();};
$('backArt').onclick=()=>{page--;gallery();};
$('moreArt').onclick=()=>{page++;gallery();};
$('clearArt').onclick=()=>{delete prefs.art;$('artLink').hidden=true;edit();poster(original);$('artPicker').open=false;};
refresh();
