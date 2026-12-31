import {lockGames} from './bot-lock-in-games.mjs';
import {lockRequest} from './bot-lock-session.js';
import {buildClues, hasBank} from './bot-lock-bank.js?v=manual1';
import {voiceLine} from './bot-game-voice.mjs?v=host1';

const $ = id => document.getElementById(id);
const make = (tag, text, cls = '') => {
  const el = document.createElement(tag);
  el.textContent = text;
  el.className = cls;
  return el;
};
const weekend = {showdown:'Showdown Saturday', box:'Mystery Box'};
const games = ['lock-in-mystery-monday','lock-in-song','lock-in-scotty','lock-in-celebrity','lock-in-movie',...Object.keys(weekend)];
let readyGames = new Set();
const title = game => weekend[game] || lockGames[game]?.title;
const capital = word => word[0].toUpperCase() + word.slice(1);
const minute = 60000, day = 86400000;
const uk = options => new Intl.DateTimeFormat('en-GB', {timeZone:'Europe/London',...options});
const date = uk({year:'numeric',month:'2-digit',day:'2-digit'});
const clock = uk({hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const short = uk({month:'short',day:'numeric'});
const stamp = uk({weekday:'short',month:'short',day:'numeric'});
const ukDate = ms => date.format(ms).split('/').reverse().join('-');
const label = ms => stamp.format(ms) + ' · ' + clock.format(ms);
const opens = ({date,time}) => {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const utc = Date.parse(date + 'T' + time + ':00Z');
  const match = [utc, utc - 60 * minute].filter(t => ukDate(t) === date && clock.format(t) === time);
  return match.length === 1 ? match[0] : null;
};
// Calendar arithmetic at noon UTC keeps each UK date stable across clock changes.
function weeks() {
  const today = Date.parse(ukDate(Date.now()) + 'T12:00Z');
  const monday = today - ((new Date(today).getUTCDay()+6)%7) * day;
  $('monday').replaceChildren();
  for (let t = monday; t <= today + 90*day; t += 7*day) {
    const sunday = t + 6*day;
    const text = short.format(t) + ' – ' + short.format(sunday) + ' ' + ukDate(sunday).slice(0,4);
    $('monday').add(new Option(text,ukDate(t)));
  }
  $('monday').selectedIndex = 1;
}
function voice() {
  const line = stage => voiceLine($('tone').value,stage,$('monday').value,data?.customLines?.[$('tone').value]);
  $('voice').textContent = line('opening') || 'Straight to the first clue. Just the game, timings and results.';
  $('examples').parentElement.hidden = $('tone').value === 'classic';
  $('examples').replaceChildren();
  for (const [stage,name] of [['locked','Private confirmation'],['last','Last clue'],['reveal','Reveal'],['winner','Winner'],['showdown','Saturday poll']]) {
    $('examples').append(make('dt',name),make('dd',line(stage)));
  }
}
let data = null, draft = [], busy = false, stale = false, review = null, generation = 0;
let hotColdRounds = [], hotBusy = false, hotReady = false;
const report = (text, focus = false) => {
  $('status').textContent = text;
  if (focus) $('status').focus();
};
function booking(ms, name, detail) {
  const row = make('div','','booking');
  row.append(make('time',label(ms)),make('strong',name));
  if (detail) row.append(make('span',detail,'state'));
  return row;
}
function addFinish(row, start, end, poll, minutes) {
  const action = poll ? 'Named vote · Poll closes' : minutes === 120 ? 'All day · Reveal' : 'Reveal';
  const time = ukDate(start) === ukDate(end) ? clock.format(end) : label(end);
  row.querySelector('strong').append(make('span',action + ' ' + time,'sub'));
}
function schedule() {
  $('rounds').replaceChildren();
  const rows = data.rounds.filter(r => !['cancelled','revealed'].includes(r.phase)).sort((a,b) => a.opensAt-b.opensAt);
  if (!rows.length) $('rounds').append(make('p','No upcoming games.'));
  for (const r of rows) {
    const status = r.control ? capital(r.control) : {draft:'Scheduled',open:'Playing',closed:'Revealing',held:'Needs review'}[r.phase];
    const tone = r.tone ? ' · ' + capital(r.tone) : '';
    const row = booking(r.opensAt,weekend[r.kind] || title(r.game),status + tone);
    if (['draft','open'].includes(r.phase) && !r.control && Number.isSafeInteger(r.closesAt)) {
      addFinish(row,r.opensAt,r.closesAt,r.kind === 'showdown',r.minutes);
    }
    $('rounds').append(row);
  }
}
const reserved = date => data.rounds.some(r => r.kind && r.phase !== 'cancelled' && ukDate(r.opensAt) === date) || hotColdRounds.some(r => r.enabled && r.phase!=='revealed' && ukDate(r.opensAt)===date);
const available = (game, except) => data.items.filter(c => c.game === game && !c.used && c.id !== except);
function choose(game, except) {
  const pool = available(game, except);
  return pool[Math.floor(Math.random()*pool.length)];
}
function prepare(item, cards) {
  if (!item) return null;
  const card = cards.find(c => c.id === item.id);
  if (!card || card.game !== item.game || card.answer !== item.answer || !Array.isArray(card.aliases)) throw Error();
  const {id,game,answer,aliases} = card;
  const prefs = data.preferences;
  const result = hasBank(game) ? buildClues(card,prefs.byGame[game] || prefs.difficulty,prefs.indirect)
    : {clues:game === 'showdown' ? card.options : card.clues};
  if (!Array.isArray(result.clues) || result.clues.length !== (game === 'showdown' ? 2 : 6) ||
      !result.clues.every(x => typeof x === 'string' && x.trim())) throw Error();
  return {id,game,answer,aliases,...result,indirect:prefs.indirect};
}
function issue(slot, windows) {
  const {date,game,card,opensAt,until} = slot;
  if (!card) return 'No unused rounds left. This day will be skipped.';
  if (reserved(date)) return slot.include ? 'A game is already booked that day. Untick this day to keep it.' : 'Already booked. The existing game will stay in place.';
  if (!slot.include) return '';
  if (!data.items.some(c => !c.used && c.id === card.id && c.game === game && c.answer === card.answer))
    return 'That round has been used. Swap it or skip this day.';
  if (opensAt === null) return 'Choose a valid UK time. Avoid the hour when the clocks change.';
  if (slot.minutes !== 120 && (slot.time < '12:00' || slot.time > '23:25'))
    return 'Choose a start between 12:00 and 23:25 UK.';
  if (opensAt < Date.now()+2*minute || opensAt > Date.now()+90*day)
    return 'Choose a start between 2 minutes and 90 days ahead, or skip this day.';
  const overlap = r => opensAt < r.until && until > r.opensAt;
  const clash = data.blocked.find(overlap);
  if (clash) return 'This overlaps another booking. Reserved until ' + label(clash.until) + ' UK time.';
  if (windows.some(other => other !== slot && other.opensAt != null && overlap(other)))
    return 'This overlaps another day in your draft. Leave 5 minutes between games.';
  return '';
}
function check() {
  const selected = draft.filter(s => s.include);
  for (const s of draft) {
    s.opensAt = opens(s);
    s.until = s.opensAt + (6*s.minutes + 5)*minute;
  }
  let errors = 0;
  for (const s of draft) {
    const problem = issue(s,selected);
    if (s.include && problem) errors++;
    const row = s.el;
    row.classList.toggle('skipped',!s.include);
    row.querySelector('.start').disabled = !s.include || s.minutes === 120;
    if (s.dayToggle) s.dayToggle.disabled = !s.include;
    row.querySelector('.swap').disabled = !s.include || !available(s.game,s.card?.id).length;
    row.querySelector('.error').textContent = problem;
  }
  $('count').textContent = selected.length + ' of 7 selected';
  $('check').textContent = stale ? 'Refresh the schedule before reviewing.' :
    !selected.length ? 'Select at least one game.' : errors ? 'Check the highlighted days or untick them.' :
      'Allow 5 minutes between games. All times are UK time.';
  $('check').classList.toggle('warning',stale || !!errors);
  $('review').disabled = busy || stale || !selected.length || !!errors;
  return !$('review').disabled;
}
function fill(s) {
  const {el,card,game} = s;
  const find = selector => el.querySelector(selector);
  const poll = game === 'showdown';
  find('summary strong').textContent = title(game);
  const style = card?.level ? capital(card.level) + ' · ' : '';
  const detail = poll ? 'Named poll · 6 min' : style + (s.minutes === 120 ? '08:00–20:00 · View clues' : 'View clues · 30 min');
  find('summary span').textContent = !card ? 'Unavailable' : readyGames.has(game) ? detail : 'Manual test · ' + detail;
  find('.private').hidden = !card;
  find('.include').disabled = !card;
  find('.include').checked = s.include;
  if (!card) return;
  find('.answer').textContent = poll ? card.answer : 'Answer · ' + card.answer;
  find('ol').type = poll ? 'A' : '1';
  find('ol').replaceChildren(...card.clues.map(c => make('li',c)));
  find('.aliases').textContent = card.aliases.length ? 'Also accepted · ' + card.aliases.join(', ') : '';
}
function pace(s, allDay) {
  if (s.game === 'showdown') return;
  if (s.minutes !== 120) s.shortTime = s.time;
  s.minutes = allDay ? 120 : 5;
  s.time = allDay ? '08:00' : s.shortTime;
  s.el.querySelector('.start').value = s.time;
  s.dayToggle.checked = allDay;
  fill(s);
}
function paceLabel() {
  const all = draft.filter(s=>s.game !== 'showdown');
  const count = all.filter(s=>s.minutes === 120).length;
  if (all.length) {
    $('allDay').checked = count === all.length;
    $('allDay').indeterminate = count > 0 && count < all.length;
  }
  $('paceNote').textContent = $('allDay').checked || count ?
    'All-day clues at 08:00, 10:00, 12:00, 14:00, 16:00 and 18:00. Reveal at 20:00. Choose a shorter game on Morning Glory dates.' :
    'Games default to ' + (data?.gameTime ?? '20:30') + ' UK. Choose a fixed start time for each day from 12:00 to 23:25 UK.';
}
function mount(s) {
  const el = s.el = $('slot').content.firstElementChild.cloneNode(true);
  const find = selector => el.querySelector(selector);
  el.dataset.game = s.game;
  const include = find('.include'), start = find('.start'), swap = find('.swap');
  start.setAttribute('aria-label', title(s.game) + ' start time in the UK');
  swap.setAttribute('aria-label', 'Swap ' + title(s.game));
  start.value = s.time;
  if (s.game !== 'showdown') {
    const toggle = s.dayToggle = document.createElement('input');
    toggle.type = 'checkbox';
    toggle.className = 'dayToggle';
    toggle.autocomplete = 'off';
    toggle.checked = s.minutes === 120;
    toggle.setAttribute('aria-label','All day · ' + title(s.game));
    const label = make('label',' All day','check pace');
    label.prepend(toggle);
    find('.tools').after(label);
    toggle.onchange = () => { pace(s,toggle.checked); paceLabel(); check(); };
  }
  include.onchange = () => { s.include = include.checked; s.skipped = !s.include; check(); };
  start.oninput = () => { s.time = start.value; check(); };
  swap.onclick = () => generate(s);
  fill(s);
  $('days').append(el);
}
function dates() {
  const start = Date.parse($('monday').value+'T12:00Z');
  draft.forEach((s,i) => {
    const ms = start + day*i;
    s.date = ukDate(ms);
    // A manual test is approved for one card and date only. Changing the
    // week or shuffling the draft requires a fresh tick for those tests.
    s.include = !!s.card && readyGames.has(s.game) && !s.skipped && !reserved(s.date);
    s.el.querySelector('.include').checked = s.include;
    const time = s.el.querySelector('time');
    time.dateTime = s.date;
    time.textContent = stamp.format(ms).replace(' ','\n');
  });
  check();
}
function showDraft() {
  $('draft').hidden = !draft.length;
  $('generate').textContent = draft.length ? 'Shuffle week' : 'Generate week';
  $('days').replaceChildren();
  if (!draft.length) return;
  $('settingsNote').textContent = 'Weekdays use your saved difficulty' +
    (data.preferences.indirect ? ' and Harder to Google clues' : ' and standard clues') +
    '. Short games have clues every 5 minutes. All-day games have clues every 2 hours.';
  draft.forEach(mount);
  paceLabel();
  dates();
  $('heading').focus({preventScroll:true});
  $('heading').scrollIntoView({block:'start'});
}

function dismiss() {
  review = null;
  if ($('preview').open) $('preview').close();
  $('summary').replaceChildren();
  $('notice').textContent = '';
}
function controls() {
  $('fields').disabled = $('refresh').disabled = $('connect').disabled = $('edit').disabled = busy;
  $('approve').disabled = busy || !review || stale;
  if (draft.length) check();
}
function scrub() {
  generation++;
  dismiss();
  data = null;
  readyGames.clear();
  voice();
  busy = stale = false;
  draft = [];
  showDraft();
  $('rounds').replaceChildren();
  hotColdRounds=[];hotReady=false;hotBusy=false;$('hotColdRounds').replaceChildren();$('hotBook').disabled=true;
  $('gate').hidden = false;
  $('jump').hidden = $('planner').hidden = true;
  controls();
}
// Share the owner's login. A missing response to an approval may still mean
// it was scheduled, so require a fresh read and a new review before retrying.
async function request(payload, apply) {
  if (busy) return;
  const current = generation;
  const write = payload.op === 'approveWeek';
  busy = true;
  controls();
  if (write) $('notice').textContent = 'Scheduling test games…';
  else report(payload.op === 'week' ? 'Checking your schedule…' : 'Loading unused rounds…');
  try {
    const result = await lockRequest(payload);
    if (current !== generation) return;
    if (result?.ok !== true) throw Error();
    report('');
    apply(result);
  } catch (error) {
    if (current !== generation) return;
    dismiss();
    if (['signin','denied'].includes(error.message)) {
      scrub();
      return report(error.message === 'denied' ? 'Only the Pineapple owner can open this planner.' :
        'Sign in through Admin Hub, then check your login again.');
    }
    if (write) {
      stale = true;
      report(error.message === 'conflict' ? 'A booking or round has changed. Refresh the schedule and check your draft.' :
        'Couldn’t confirm the booking. Refresh the schedule before trying again.',true);
    } else {
      if (payload.op === 'week') readiness(null);
      report('Couldn’t load the games. Check your connection and try again.',true);
    }
  } finally {
    if (current === generation) { busy = false; controls(); }
  }
}
// Sunday Review checks completed delivery receipts. Missing or malformed data
// leaves manual tests available without preselecting any games.
function readiness(ids) {
  const known = Array.isArray(ids) && ids.length <= games.length && new Set(ids).size === ids.length &&
    ids.every(id => games.includes(id));
  const previous = readyGames;
  readyGames = new Set(known ? ids : []);
  $('readyNote').textContent = !known ? 'Couldn’t check Bot Ready games. Refresh or tick individual games for a manual test.' :
    !readyGames.size ? 'No games are Bot Ready yet. Tick individual games for a manual test.' :
    'A new draft ticks Bot Ready games on free days. Tick any other game to run a manual test.';
  // Never silently turn an automatic pick into a manual test on refresh.
  for (const slot of draft) {
    if (previous.has(slot.game) && !readyGames.has(slot.game)) slot.include = false;
    fill(slot);
  }
}
function overview(result) {
  if (!result.preferences?.byGame || !Array.isArray(result.items) || !Array.isArray(result.blocked) ||
      !Array.isArray(result.rounds)) throw Error();
  data = result;
  readiness(result.botReady);
  voice();
  stale = false;
  $('gate').hidden = true;
  $('jump').hidden = $('planner').hidden = false;
  schedule();
  if(!$('hotTime').value)$('hotTime').value=data.gameTime || '20:30';
  void hotColdRequest({op:'hotColdList'});
}
function connect() {
  request({op:'week'},overview);
}
function generate(slot) {
  if (busy || !data || review) return;
  const picks = slot ? [choose(slot.game,slot.card.id)] : games.map((game,i) =>
    choose(game,draft[i]?.card?.id) || choose(game));
  const ids = picks.filter(Boolean).map(c => c.id);
  if (!ids.length) return report('No unused rounds available. Open Lock In or Pass to write your own game.',true);
  request({op:'weekCards',ids}, result => {
    const cards = picks.map(item => prepare(item,result.cards));
    if (slot) {
      slot.card = cards[0];
      if (!readyGames.has(slot.game)) slot.include = false;
      fill(slot);
      slot.el.querySelector('details').open = true;
      slot.el.querySelector('summary').focus();
      return;
    }
    draft = games.map((game,i) => {
      const old = draft[i];
      const card = cards[i];
      const allDay = game !== 'showdown' && (old ? old.minutes === 120 : $('allDay').checked);
      return {game,card,time:allDay ? '08:00' : old?.time ?? data.gameTime ?? '20:30',shortTime:old?.shortTime ?? data.gameTime ?? '20:30',
        minutes:game === 'showdown' ? 1 : allDay ? 120 : 5,
        skipped:old?.skipped ?? false,include:false};
    });
    showDraft();
  });
}
function payload() {
  return {op:'approveWeek',tone:$('tone').value,days:draft.filter(s => s.include).map(s => ({
    id:s.card.id,game:s.game,date:s.date,time:s.time,minutes:s.minutes,
    clues:hasBank(s.game) ? s.card.clues : []
  }))};
}
function announcement(day) {
  if (day.minutes === 120) return '';
  return opens({date:day.date,time:'10:00'}) > Date.now()
    ? '10:00 UK · Artwork, description and start time in Games Test'
    : 'Today’s announcement window has passed';
}
function showReview() {
  if (!data || busy || review || !check()) return;
  review = payload();
  const n = review.days.length;
  $('reviewInfo').textContent = n + (n === 1 ? ' game' : ' games') + ' · ' + capital(review.tone) + ' · UK time';
  $('summary').replaceChildren();
  for (const s of review.days) {
    const start = opens(s);
    const end = start + 6*s.minutes*minute;
    const item = booking(start,title(s.game));
    if (!readyGames.has(s.game)) item.querySelector('strong').append(make('span','Manual test','sub'));
    addFinish(item,start,end,s.game === 'showdown',s.minutes);
    const note = announcement(s);
    if (note) item.querySelector('strong').append(make('span',note,'sub'));
    $('summary').append(item);
  }
  $('approve').textContent = 'Approve ' + n + (n === 1 ? ' test game' : ' test games');
  $('preview').showModal();
  $('preview').scrollTop = 0;
  controls();
}
function approve() {
  if (!review || busy || stale) return;
  if (!check() || JSON.stringify(payload()) !== JSON.stringify(review)) {
    dismiss();
    return report('Check the times and review your games again.',true);
  }
  const approved = review;
  request(approved,result => {
    const confirmed = approved.days.every(s => result.rounds.some(r =>
      r.phase === 'draft' && r.opensAt === opens(s) && r.tone === approved.tone &&
      r.minutes === s.minutes && r.closesAt === r.opensAt + 6*s.minutes*minute &&
      (hasBank(s.game) ? r.game === s.game && r.kind === 'lock' : r.kind === s.game)));
    if (!confirmed) throw Error();
    dismiss();
    overview({...result,customLines:data.customLines});
    const n = approved.days.length;
    draft = [];
    showDraft();
    report(n + (n === 1 ? ' game' : ' games') + ' scheduled in Pineapple Games Test.',true);
  });
}

function showHotCold(){
  $('hotColdRounds').replaceChildren();
  const rows=hotColdRounds.filter(r=>r.enabled || r.deadline>Date.now()-86400000);
  if(!rows.length){$('hotColdRounds').append(make('p','No Hot & Cold games booked.','sub'));return;}
  for(const r of rows){
    const state=!r.enabled?'Cancelled':r.phase==='draft'?(r.opensAt<Date.now()?'Awaiting clock':'Scheduled'):r.phase==='starting'?'Starting':r.phase==='open'?'Playing':r.phase==='closed'?'Scotty found':'Revealed';
    const row=booking(r.opensAt,'Hot & Cold',state);
    row.querySelector('strong').append(make('span','Reveal '+label(r.deadline),'sub'));
    if(r.enabled&&r.phase==='draft'&&r.opensAt>Date.now()){
      const cancel=make('button','Cancel');cancel.type='button';cancel.disabled=hotBusy||!hotReady;
      cancel.onclick=()=>void hotColdRequest({op:'hotColdCancel',roundId:r.id});row.append(cancel);
    }
    $('hotColdRounds').append(row);
  }
}
async function hotColdRequest(payload){
  if(hotBusy||!data)return;
  const current=generation,write=payload.op!=='hotColdList';
  if(write&&!hotReady)return;
  hotBusy=true;$('hotBook').disabled=$('hotRefresh').disabled=true;showHotCold();
  $('hotStatus').textContent=write?'Saving the test booking…':'Checking Hot & Cold bookings…';
  let updated=false;
  try{
    const r=await lockRequest(payload);if(current!==generation)return;
    if(r?.ok!==true||!Array.isArray(r.rounds)||r.rounds.some(x=>!/^hot-cold-auto-[a-f0-9-]{36}$/.test(x.id)||!Number.isSafeInteger(x.opensAt)||!Number.isSafeInteger(x.deadline)||x.opensAt>=x.deadline||typeof x.enabled!=='boolean'))throw Error();
    if(payload.op==='hotColdSchedule'&&!r.rounds.some(x=>x.enabled&&x.phase==='draft'&&x.opensAt===opens(payload)&&x.deadline===x.opensAt+payload.minutes*minute))throw Error();
    if(payload.op==='hotColdCancel'&&!r.rounds.some(x=>x.id===payload.roundId&&!x.enabled))throw Error();
    hotColdRounds=r.rounds;hotReady=true;updated=write;
    $('hotStatus').textContent=payload.op==='hotColdSchedule'?'Hot & Cold booked for Games Test.':payload.op==='hotColdCancel'?'Booking cancelled.':'';
  }catch(e){
    if(current!==generation)return;
    hotReady=false;
    $('hotStatus').textContent=e.message==='conflict'?'That time is already booked or the game has started. Refresh before trying again.':'Could not confirm the request. Refresh the bookings before trying again.';
    if(e.message==='signin'||e.message==='denied'){scrub();return;}
  }finally{
    if(current===generation){
      hotBusy=false;$('hotBook').disabled=!hotReady;$('hotRefresh').disabled=false;
      showHotCold();if(draft.length)check();if(updated)connect();
    }
  }
}
$('hotDate').min=ukDate(Date.now());$('hotDate').value=ukDate(Date.now()+day);
$('hotRefresh').onclick=()=>void hotColdRequest({op:'hotColdList'});
$('hotColdForm').onsubmit=e=>{
 e.preventDefault();
 const p={op:'hotColdSchedule',date:$('hotDate').value,time:$('hotTime').value,minutes:Number($('hotMinutes').value)};
 const start=opens(p);
 if(!Number.isSafeInteger(start)||start<Date.now()+120000){$('hotStatus').textContent='Choose a future start at least two minutes away.';return;}
 void hotColdRequest(p);
};

$('connect').onclick = $('refresh').onclick = connect;
$('monday').onchange = () => { dates(); voice(); };
$('tone').onchange = voice;
$('allDay').onchange = () => {
  for (const slot of draft) pace(slot,$('allDay').checked);
  paceLabel();
  check();
};
$('generate').onclick = () => generate();
$('review').onclick = showReview;
$('approve').onclick = approve;
$('edit').onclick = dismiss;
$('preview').oncancel = e => { e.preventDefault(); if (!busy) dismiss(); };
window.addEventListener('pagehide',scrub);
window.addEventListener('pageshow',e => { if (e.persisted) location.reload(); });
window.addEventListener('storage',e => {
  if ((e.key === null || e.key === 'pineapple.community.auth.v1') && !e.newValue) {
    scrub();
    location.reload();
  }
});
weeks();
voice();
connect();

