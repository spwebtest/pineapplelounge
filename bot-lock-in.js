import {lockGames} from './bot-lock-in-games.mjs';
import {voiceLine} from './bot-game-voice.mjs?v=host1';
import {lockRequest} from './bot-lock-session.js';
import {createBank,hasBank} from './bot-lock-bank.js?v=manual1';

const $ = id => document.getElementById(id);
const make = (tag, text) => {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
};
const minute = 60000, day = 86400000;
const fmt = options => new Intl.DateTimeFormat('en-GB', {timeZone:'Europe/London', ...options});
const date = fmt({year:'numeric', month:'2-digit', day:'2-digit'});
const dayLabel = fmt({weekday:'short', day:'numeric', month:'short'});
const clock = fmt({hour:'2-digit', minute:'2-digit', hourCycle:'h23'});
const ukDate = ms => date.format(ms).split('/').reverse().join('-');
const timeLabel = ms => dayLabel.format(ms) + ' · ' + clock.format(ms);
const statusNames = {
  draft:'Scheduled', open:'Playing', closed:'Revealing', held:'Needs review',
  revealed:'Revealed', cancelled:'Cancelled'
};
let queue = [], connected = false, busy = false, review = null, uncertain = false, generation = 0;

const query = new URLSearchParams(location.search);
const manualOnly = query.get('host') === 'manual';
for (const [id, game] of Object.entries(lockGames)) {
  if (!manualOnly || hasBank(id)) $('game').add(new Option(game.title, id));
}
if (manualOnly) {
  document.body.classList.add('manual');
  document.title = 'Lock In game bank · Manual host';
  $('manualNav').hidden = false;
  for (const id of ['botNav','botActions','botTiming','gameTitleRow','botAliases','botAnswerHelp','cluePanel','answerPanel'])
    $(id).hidden = true;
  document.querySelector('header .eyebrow').textContent = 'Pineapple Games / Lock In';
  document.querySelector('header h1').textContent = 'Choose a round';
  document.querySelector('header p').textContent = 'Pick a round or let us choose an unused one. Your first reveal marks it as played.';
  $('gate').querySelector('p').textContent = 'Sign in through Admin Hub, then return to the game bank.';
  $('bankIntro').textContent = 'Only you can see the answers here.';
  $('manualHint').textContent = 'Host manually opens the builder with all six clues locked. To edit them first, tap Load six clues.';
  if (hasBank(query.get('game'))) $('game').value = query.get('game');
}
const fields = Array.from({length:6}, (_, i) => {
  const number = i + 1;
  const row = make('label', '');
  row.className = 'clue';
  const index = make('span', number);
  index.className = 'index';
  const clue = document.createElement('textarea');
  clue.id = 'clue' + number;
  clue.rows = 2;
  clue.required = true;
  clue.maxLength = 300;
  clue.autocomplete = 'off';
  clue.setAttribute('aria-label', 'Clue ' + number);
  if (!i) clue.placeholder = 'Hardest clue';
  if (i === 5) clue.placeholder = 'Final giveaway';
  row.append(index, clue);
  $('clues').append(row);
  return clue;
});

function gameFields() {
  const selected = lockGames[$('game').value];
  const label = selected.answerLabel;
  $('answerLabel').textContent = label[0].toUpperCase() + label.slice(1);
  $('answer').placeholder = selected.example;
  const member = $('game').value === 'lock-in-mystery-member';
  $('permission').hidden = !member;
  $('consent').required = member;
  $('consent').checked = false;
}

// Interpret wall-clock choices in the UK even if the owner is abroad. A clock
// change may make the chosen local minute ambiguous or nonexistent.
function instant(d, t) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) return null;
  const ms = Date.parse(d + 'T' + t + ':00Z');
  if (!Number.isFinite(ms)) return null;
  const matches = [ms, ms - 60 * minute].filter(x => ukDate(x) === d && clock.format(x) === t);
  return matches.length === 1 ? matches[0] : null;
}

function setDefaultTime() {
  $('time').disabled = false;
  const now = Date.now();
  const start = Math.ceil((now + 10 * minute) / (5 * minute)) * 5 * minute;
  $('date').min = ukDate(now);
  $('date').max = ukDate(now + 90 * day);
  $('date').value = ukDate(start);
  $('time').value = clock.format(start);
  updateTiming();
}

function timing() {
  const starts = instant($('date').value, $('time').value);
  const interval = Number($('minutes').value) * minute;
  return {starts, interval, ends:starts + 6 * interval};
}

function updateTiming() {
  const {starts, ends} = timing();
  $('timing').textContent = starts == null ? 'Choose an unambiguous UK date and time.' :
    $('minutes').value === '120' ? 'Clues at 08:00, 10:00, 12:00, 14:00, 16:00 and 18:00 · Reveal at 20:00. Choose a day without a Daily Teaser.' :
    'First clue ' + clock.format(starts) + ' · Reveal ' +
      (ukDate(starts) === ukDate(ends) ? clock.format(ends) : timeLabel(ends));
}

function report(message, focus = false) {
  $('status').textContent = message;
  if (message && focus) {
    $('status').focus({preventScroll:true});
    $('status').scrollIntoView({block:'nearest'});
  }
}

function controls() {
  $('connect').disabled = $('refresh').disabled = $('fields').disabled = busy;
  $('edit').disabled = busy;
  $('schedule').disabled = busy || !review || uncertain;
  $('review').disabled = !connected || busy || uncertain;
  for (const button of $('rounds').querySelectorAll('button')) button.disabled = busy || uncertain;
}

function cancelControls(round) {
  const box = make('div', '');
  box.className = 'row cancel';
  const cancel = make('button', 'Cancel game');
  cancel.type = 'button';
  cancel.dataset.cancel = round.roundId;
  cancel.onclick = () => {
    const confirm = make('button', 'Confirm cancellation');
    confirm.type = 'button';
    confirm.dataset.confirmCancel = round.roundId;
    confirm.onclick = () => send({op:'cancel', roundId:round.roundId});
    const keep = make('button', 'Keep game');
    keep.type = 'button';
    keep.onclick = () => { box.replaceChildren(cancel); cancel.focus(); };
    box.replaceChildren(keep, confirm);
    keep.focus();
  };
  box.append(cancel);
  return box;
}

function renderQueue() {
  const list = $('rounds');
  list.replaceChildren();
  if (!queue.length) list.append(make('p', 'No games scheduled.'));
  const history = r => ['cancelled','revealed'].includes(r.phase);
  const sorted = [...queue].sort((a,b) => Number(history(a)) - Number(history(b)) ||
    (history(a) ? b.opensAt - a.opensAt : a.opensAt - b.opensAt));
  for (const round of sorted) {
    const item = document.createElement('article');
    const heading = make('div', '');
    heading.className = 'row';
    const poll = round.kind === 'showdown';
    const state = make('span', round.control === 'stopped' ? 'Stopped' : round.control === 'paused' ? 'Paused' :
      poll && round.phase === 'revealed' ? 'Poll posted' : statusNames[round.phase] || 'Check status');
    state.className = 'state' + (history(round) ? '' : ' active');
    heading.append(make('time',timeLabel(round.opensAt)), state);
    const reveal = ukDate(round.opensAt) === ukDate(round.closesAt) ? clock.format(round.closesAt) : timeLabel(round.closesAt);
    const title = poll ? 'Showdown Saturday' : round.kind === 'box' ? 'Mystery Box' : lockGames[round.game]?.title || 'Lock In or Pass';
    const details = poll ? 'Anonymous poll · Closes ' + reveal : 'Reveal ' + reveal + ' · ' + round.minutes + ' min per clue';
    const voice = round.tone ? ' · ' + round.tone[0].toUpperCase() + round.tone.slice(1) : '';
    item.append(heading, make('strong',title), make('p', details + voice));
    if (!poll && round.phase === 'open') item.append(make('p', round.published + ' of 6 clues posted'));
    if (round.control === 'paused') item.append(make('p','Resume from Live host.'));
    else if (round.phase === 'held' && !round.control) item.append(make('p','Delivery is on hold. Check the test topic before scheduling another round.'));
    if (round.phase === 'draft' && round.opensAt > Date.now()) item.append(cancelControls(round));
    list.append(item);
  }
}

function sampleTone() {
  const sample = voiceLine($('tone').value, 'opening', $('game').value);
  $('toneHint').textContent = sample ? 'Built-in example · ' + sample + ' Your saved banter takes priority.' : 'Straight to the clues and results.';
}

function payload() {
  const game = $('game').value;
  return {
    op:'schedule', game, date:$('date').value, time:$('time').value,
    ...($('tone').value !== 'classic' ? {tone:$('tone').value} : {}),
    ...(game === 'lock-in-mystery-member' && $('consent').checked ? {consent:true} : {}),
    minutes:Number($('minutes').value), clues:fields.map(el => el.value.trim()),
    answer:$('answer').value.trim(), aliases:$('aliases').value.split(/\r?\n/).map(s => s.trim()).filter(Boolean)
  };
}

function issue(data) {
  const {starts, ends} = timing();
  if (!Object.hasOwn(lockGames, data.game)) return 'Choose a game.';
  if (bank.draftIssue()) return bank.draftIssue();
  if (starts == null) return 'Choose a valid UK start time. Avoid missing or repeated hours when the clocks change.';
  if (data.minutes === 120 && data.time !== '08:00') return 'All-day games start at 08:00 UK time.';
  if (starts < Date.now() + 2 * minute || starts > Date.now() + 90 * day)
    return 'Choose a start time at least 2 minutes and up to 90 days from now.';
  if (queue.some(r => r.phase !== 'cancelled' && starts < r.closesAt + 5 * minute && ends + 5 * minute > r.opensAt))
    return 'This time overlaps a Lock In game. Leave 5 minutes after each reveal.';
  const missing = data.clues.findIndex(clue => !clue || clue.length > 300);
  if (missing >= 0) return 'Enter clue ' + (missing + 1) + ' using up to 300 characters.';
  const distinct = data.clues.map(s => s.normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase());
  const duplicate = distinct.findIndex((s,i) => distinct.indexOf(s) !== i);
  if (duplicate >= 0) return 'Clue ' + (duplicate + 1) + ' repeats clue ' + (distinct.indexOf(distinct[duplicate]) + 1) + '. Use six different clues.';
  if (data.aliases.length > 12) return 'Use up to 12 other accepted answers.';
  const answers = [data.answer, ...data.aliases].map(s => s.normalize('NFKC').trim().replace(/\s+/gu,' '));
  if (answers.some(s => !s || s.startsWith('/') || s.length > 120))
    return 'Enter a private answer and check any variations. Use up to 120 characters each, without a leading slash.';
  if (data.game === 'lock-in-mystery-member' && !data.consent)
    return 'Confirm you have the member’s permission before scheduling.';
  return '';
}

function showReview() {
  if (manualOnly || !connected || busy || uncertain || $('preview').open) return;
  const data = payload();
  const error = issue(data);
  if (error) return report(error, true);
  review = data;
  const {starts, interval, ends} = timing();
  $('previewTitle').textContent = '🍍 ' + lockGames[data.game].title + ' · Clue 1 of 6';
  $('previewClue').textContent = data.clues[0];
  $('reviewTime').textContent = 'First clue ' + timeLabel(starts) + ' UK time · ' + $('tone').selectedOptions[0].text;
  const timeline = $('timeline');
  timeline.replaceChildren();
  for (let i = 1; i < data.clues.length; i++) {
    const row = make('div','');
    row.className = 'step';
    row.append(make('time',clock.format(starts + i * interval)),make('span',data.clues[i]));
    timeline.append(row);
  }
  const end = make('div', '');
  end.className = 'step';
  end.append(make('time',clock.format(ends)), make('span', 'Answer and results · ' + dayLabel.format(ends)));
  timeline.append(end);
  $('notice').textContent = '';
  report('');
  controls();
  $('preview').showModal();
  $('preview').scrollTop = 0;
}

function dismiss() {
  review = null;
  if ($('preview').open) $('preview').close();
  for (const id of ['previewTitle','previewClue','timeline','reviewTime','notice']) $(id).replaceChildren();
}

function scrub() {
  generation++;
  connected = busy = uncertain = false;
  dismiss();
  queue = [];
  $('rounds').replaceChildren();
  $('gate').hidden = false;
  $('jump').hidden = $('editor').hidden = $('queue').hidden = true;
  $('editor').reset();
  sampleTone();
  bank.reset();
  gameFields();
  setDefaultTime();
  controls();
}

// Share the schedule's sign-in and pending-action guard. Loading and editing clues never books a game.
function endedSession(error) {
  if (error?.message !== 'signin' && error?.message !== 'denied') return false;
  scrub();
  report(error.message === 'denied' ? 'Only the Pineapple owner can schedule games.' : 'Sign in through Admin Hub, then check your login again.', true);
  return true;
}

async function runBank(data, done) {
  if (!connected || busy || review) return;
  const current = generation;
  busy = true;
  controls();
  let result, error;
  try { result = await lockRequest(data); }
  catch (e) { error = e; }
  if (current !== generation || endedSession(error)) return;
  busy = false;
  controls();
  done(result,error?.message);
}

const bank = createBank({$,fields,games:lockGames,run:runBank,manualOnly,initialLevel:query.get('difficulty')});

function validList(result) {
  return result?.ok === true && Array.isArray(result.rounds) && result.rounds.every(r =>
    r && typeof r.roundId === 'string' && Number.isSafeInteger(r.opensAt) &&
    Number.isSafeInteger(r.closesAt) && r.closesAt > r.opensAt && typeof r.game === 'string' &&
    Object.hasOwn(statusNames, r.phase));
}

async function send(data) {
  if (manualOnly) return;
  const read = data.op === 'list';
  if (busy || (!read && (!connected || uncertain))) return;
  const current = generation;
  busy = true;
  controls();
  report(read ? 'Checking your schedule…' : '');
  if (data.op === 'schedule') $('notice').textContent = 'Scheduling…';
  try {
    const result = await lockRequest(data);
    if (current !== generation) return;
    if (!validList(result)) throw Error('unavailable');
    if (data.op === 'schedule' && !result.rounds.some(r =>
      r.game === data.game && r.opensAt === instant(data.date, data.time) && r.phase === 'draft' &&
      r.minutes === data.minutes && r.closesAt === r.opensAt + 6*data.minutes*minute)) throw Error('unavailable');
    if (data.op === 'cancel' && result.rounds.some(r => r.roundId === data.roundId && r.phase !== 'cancelled'))
      throw Error('unavailable');
    connected = true;
    uncertain = false;
    queue = result.rounds;
    $('gate').hidden = true;
    $('jump').hidden = $('editor').hidden = $('queue').hidden = false;
    renderQueue();
    if (data.op === 'schedule') {
      dismiss();
      $('editor').reset();
      sampleTone();
      gameFields();
      setDefaultTime();
      report(lockGames[data.game].title + ' scheduled for ' + timeLabel(instant(data.date,data.time)) + ' UK time in Pineapple Games Test.', true);
    } else if (data.op === 'cancel') {
      report('Test game cancelled.', true);
    } else {
      report('');
    }
    // Updating the catalogue after a booking must never retry the booking.
    let catalogue;
    try { catalogue = await lockRequest({op:'bank'}); }
    catch (e) { if (current !== generation || endedSession(e)) return; }
    if (current === generation) bank.refresh(catalogue, data.op === 'schedule');
  } catch (e) {
    if (current !== generation) return;
    dismiss();
    if (endedSession(e)) return;
    if (e.message === 'invalid') report('Check the clues, accepted answers and start time, then review again.', true);
    else if (e.message === 'conflict') report('This time is already in use or the schedule has changed. Refresh the schedule and check for other games, including Daily Teasers.', true);
    else {
      // An unconfirmed write may already have succeeded. Never resend blindly.
      if (!read) uncertain = true;
      report(uncertain ? 'Couldn’t confirm the change. Refresh the schedule before trying again.' :
        'Couldn’t load the schedule. Check your connection and try again.', true);
    }
  } finally {
    if (current === generation) { busy = false; controls(); }
  }
}

async function connect() {
  if (!manualOnly) return send({op:'list'});
  if (busy) return;
  const current = generation;
  busy = true;
  controls();
  report('Loading the game bank…');
  try {
    const result = await lockRequest({op:'bank'});
    if (current !== generation) return;
    if (!result?.ok || !Array.isArray(result.items)) throw Error();
    bank.refresh(result);
    connected = true;
    $('gate').hidden = true;
    $('editor').hidden = false;
    report('');
  } catch (e) {
    if (current === generation && !endedSession(e)) report('Couldn’t load the game bank. Tap Check login to retry.',true);
  } finally {
    if (current === generation) { busy = false; controls(); }
  }
}
$('connect').onclick = $('refresh').onclick = connect;
$('editor').onsubmit = e => e.preventDefault();
$('game').onchange = () => { if (bank.changeGame()) { gameFields(); sampleTone(); } };
$('tone').onchange = sampleTone;
sampleTone();
for (const id of ['date','time']) $(id).oninput = updateTiming;
let shortTime;
$('minutes').onchange = () => {
  const allDay = $('minutes').value === '120';
  if (allDay) {
    shortTime = $('time').value;
    $('time').value = '08:00';
  } else if ($('time').disabled) $('time').value = shortTime || '20:30';
  $('time').disabled = allDay;
  updateTiming();
};
$('review').onclick = showReview;
$('edit').onclick = dismiss;
$('preview').oncancel = e => { e.preventDefault(); if (!busy) dismiss(); };
$('schedule').onclick = () => {
  if (!review || busy || uncertain) return;
  const data = payload();
  const error = issue(data);
  if (error || JSON.stringify(data) !== JSON.stringify(review)) {
    dismiss();
    report(error || 'Your game changed. Review it again before scheduling.', true);
    return;
  }
  send(review);
};
window.addEventListener('pagehide', scrub);
window.addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
window.addEventListener('storage', e => {
  if ((e.key === null || e.key === 'pineapple.community.auth.v1') && !e.newValue) { scrub(); location.reload(); }
});
gameFields();
setDefaultTime();
connect();
