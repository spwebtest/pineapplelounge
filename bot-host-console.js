import {lockGames} from './bot-lock-in-games.mjs';
import {lockRequest} from './bot-lock-session.js';
import {defaultLines, voiceLine} from './bot-game-voice.mjs?v=host1';

const $ = id => document.getElementById(id);
function make(tag, text, cls = '') {
  const el = document.createElement(tag);
  el.textContent = text;
  el.className = cls;
  return el;
}
const clock = options => new Intl.DateTimeFormat('en-GB', {timeZone:'Europe/London',hour:'2-digit',minute:'2-digit',hourCycle:'h23',...options});
const label = clock({weekday:'short',day:'numeric',month:'short'});
const updated = clock({second:'2-digit'});
const titles = {teaser:'Morning Glory', hot:'Hot & Cold', box:'Mystery Box', showdown:'Showdown Saturday'};
const title = r => titles[r.kind] || lockGames[r.game]?.title || 'Lock In or Pass';
const states = {
  draft:'Scheduled',open:'Live',closed:'Revealing',paused:'Paused',held:'Needs review',
  stopped:'Stopped',cancelled:'Cancelled',revealed:'Finished'
};
const actionNames = {pause:'Pause', resume:'Resume', stop:'Stop game', cancel:'Cancel game', advance:'Next clue'};
const stages = {
  opening:'First clue', halfway:'Halfway', last:'Last clue', locked:'Private lock',
  passed:'Private pass', finalPass:'Last pass', reveal:'Reveal', winner:'One winner',
  joint:'Joint winners', none:'No guesses', missed:'No correct guesses', showdown:'Saturday poll'
};
for (const [id,name] of Object.entries(stages)) $('stage').add(new Option(name,id));

let generation = 0, busy = '', pending = null, needsRefresh = false;
let revision = null, saved = {}, draft = {}, tone = '', stage = '', needsReload = false;
const visible = () => !$('console').hidden;
const readOnly = r => ['teaser','hot'].includes(r.kind);
const playable = r => ['lock','box'].includes(r.kind);
const report = (message, focus = false) => {
  $('status').textContent = message;
  if (focus) $('status').focus();
};
function metrics(r) {
  const list = make('dl','','metrics');
  const labels = {players:'Players',locks:readOnly(r) ? 'Guesses' : 'Locked',correct:'Correct',passes:'Passes'};
  for (const [key,name] of Object.entries(labels)) {
    if (key === 'passes' && readOnly(r)) continue;
    const pair = make('div','');
    const count = make('dd',r[key]);
    count.dataset.metric = key;
    pair.append(make('dt',name), count);
    list.append(pair);
  }
  if (readOnly(r)) list.classList.add('public');
  return list;
}
function roundCard(r, group) {
  const card = make('article','');
  card.dataset.round = r.roundId;
  const heading = make('div','','row');
  heading.append(make('h3',title(r)),make('span',states[r.phase],'state' + (group === 'live' ? ' active' : '')));
  card.append(heading);
  const info = [label.format(r.opensAt)];
  if (r.minutes === 120) info.push('All day');
  if (!readOnly(r)) info.push(r.tone[0].toUpperCase()+r.tone.slice(1));
  else info.push('View only');
  card.append(make('p',info.join(' · '),'sub'));
  if (r.phase === 'draft') {
    card.append(make('time',(r.kind === 'showdown' ? 'Poll closes ' : 'Reveal ') + label.format(r.closesAt)));
  } else if (r.phase !== 'cancelled') {
    const progress = [];
    if (playable(r)) progress.push(r.published + ' of 6 clues posted');
    if (r.kind === 'teaser') progress.push(r.published + (r.published === 1 ? ' hint posted' : ' hints posted'));
    if (r.nextAt != null && r.phase === 'open') {
      const next = r.kind === 'showdown' ? 'Poll closes' : r.nextAt === r.closesAt ? 'Reveal' :
        playable(r) ? 'Next clue' : 'Next update';
      progress.push(next+' '+label.format(r.nextAt));
    }
    if (progress.length) card.append(make('p',progress.join(' · '),'progress'));
    if (r.kind !== 'showdown') card.append(metrics(r));
    else card.append(make('p','See Telegram for poll results.','sub'));
    if (r.phase === 'held') card.append(make('p','Check the test topic before scheduling a replacement.'));
    if (r.phase === 'paused') card.append(make('p','Clues and private guesses are paused.'));
  }
  const controls = make('div','','controls');
  for (const action of ['pause','resume','advance','cancel','stop']) {
    if (!r.actions.includes(action) || readOnly(r)) continue;
    const next = r.published === 6 ? 'Reveal early' : 'Next clue';
    const button = make('button',action === 'advance' ? next : actionNames[action],
      ['stop','cancel'].includes(action) ? 'danger' : '');
    button.dataset.action = action;
    button.onclick = () => reviewControl(r,action,button.textContent);
    controls.append(button);
  }
  if (controls.childElementCount) card.append(controls);
  return card;
}
function dashboard(result) {
  if (!Array.isArray(result.rounds)) throw Error();
  const groups = {live:[],upcoming:[],recent:[]};
  for (const r of result.rounds) {
    const target = ['open','closed','paused','held'].includes(r.phase) ? 'live' :
      r.phase === 'draft' ? 'upcoming' : 'recent';
    groups[target].push(r);
  }
  const none = {live:'No games are running.',upcoming:'No upcoming games.',recent:'No recent games.'};
  const focused = document.activeElement;
  const focusRound = focused?.closest('article')?.dataset.round;
  const focusAction = focused?.dataset.action;
  for (const [id,rows] of Object.entries(groups)) {
    rows.sort((a,b)=>(a.opensAt-b.opensAt)*(id === 'recent' ? -1 : 1));
    $(id).replaceChildren(...(rows.length ? rows.map(r=>roundCard(r,id)) : [make('p',none[id])]));
  }
  if (focusRound && focusAction) {
    const card = [...document.querySelectorAll('article')].find(el=>el.dataset.round === focusRound);
    card?.querySelector('[data-action="'+focusAction+'"]')?.focus({preventScroll:true});
  }
  $('updated').textContent = 'Updated ' + updated.format(Date.now());
  $('gate').hidden = true;
  $('console').hidden = false;
  needsRefresh = false;
}

function reviewControl(r,action,name) {
  if (needsRefresh || !r.actions.includes(action) || readOnly(r)) return;
  const next = r.published === 6 ? 'the answer and results' : 'the next clue';
  const notes = {
    pause:'Pause clues and private guesses. Existing answers stay recorded.',
    resume:'Resume clues and private guesses. Later times move to allow for the pause. A clash with another game will block this change.',
    advance:'Bring '+next+' forward to the next minute. This shortens the current guessing window.',
    stop:'End this game permanently. The bot will send no further clues or reveal. Posts already sent will stay in the test topic.',
    cancel:'Remove this booking from the test schedule before it starts.'
  };
  const payload = {op:'control',roundId:r.roundId,action,published:r.published,version:r.version};
  review(name+'?',title(r)+' · '+label.format(r.opensAt)+' UK time. '+notes[action],name,
    () => request(payload),['stop','cancel'].includes(action));
}
function review(heading,detail,label,operation,danger=false) {
  if (!visible() || pending || busy) return;
  pending = operation;
  $('confirmTitle').textContent = heading;
  $('confirmText').textContent = detail;
  $('apply').textContent = label;
  $('apply').className = danger ? 'danger' : 'primary';
  $('confirm').showModal();
}
function closeReview() {
  pending = null;
  if ($('confirm').open) $('confirm').close();
  $('confirmText').textContent = '';
}
$('back').onclick = closeReview;
$('confirm').oncancel = e => { e.preventDefault(); closeReview(); };
$('apply').onclick = () => {
  if (!pending || busy) return;
  const operation = pending;
  closeReview();
  operation();
};

// The working copy stays in this tab and is independent of the dashboard poll.
function changes() {
  let total = 0;
  for (const voice of ['friendly','cheeky']) {
    for (const key of Object.keys(stages)) {
      if (JSON.stringify(saved[voice]?.[key]) !== JSON.stringify(draft[voice]?.[key])) total++;
    }
  }
  return total;
}
function lineError() {
  const raw = $('lines').value.split('\n');
  if (raw.some(s=>/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/u.test(s))) return 'Use plain text with one reply per line.';
  const values = raw.map(s=>s.trim()).filter(Boolean);
  if (!values.length) return 'Enter a reply or restore the built-in lines.';
  if (values.length > 5) return 'Keep up to five replies.';
  if (values.some(s=>Array.from(s).length>100)) return 'Shorten each reply to 100 characters or fewer.';
  if (new Set(values).size !== values.length) return 'Use a different reply on each line.';
  return '';
}
function dirty() {
  return revision !== null && (changes() || !!lineError());
}
function sample(rotate=false) {
  const overrides = draft[tone];
  const choices = overrides?.[stage] || defaultLines(tone,stage);
  const first = voiceLine(tone,stage,'preview',overrides);
  const index = choices.indexOf($('sample').textContent);
  $('sample').textContent = rotate ? choices[(index+1)%choices.length] : first;
  $('another').hidden = choices.length < 2;
}
function edit() {
  const error = lineError();
  $('lineError').textContent = error;
  $('lines').setAttribute('aria-invalid',String(!!error));
  if (!error) {
    const values = $('lines').value.split('\n').map(s=>s.trim()).filter(Boolean);
    if (JSON.stringify(values) === JSON.stringify(defaultLines(tone,stage))) {
      if (draft[tone]) {
        delete draft[tone][stage];
        if (!Object.keys(draft[tone]).length) delete draft[tone];
      }
    } else {
      draft[tone] ||= {};
      draft[tone][stage] = values;
    }
    sample();
  } else {
    $('sample').textContent = 'Check your replies to preview them.';
    $('another').hidden = true;
  }
  $('source').textContent = error ? 'Check lines' : draft[tone]?.[stage] ? 'Custom' : 'Built in';
  const n = changes();
  $('changes').textContent = n ? n + (n===1 ? ' set of replies changed.' : ' sets of replies changed.') +
    ' Save before leaving this page.' : 'Restore defaults only changes the selected set of replies.';
  if (!needsReload) $('banterStatus').textContent = '';
  controls();
}
function chooseLines() {
  tone = $('tone').value;
  stage = $('stage').value;
  $('lines').value = (draft[tone]?.[stage] || defaultLines(tone,stage)).join('\n');
  edit();
}
function library(result) {
  if (!Number.isSafeInteger(result.revision) || result.revision < 0 || !result.lines || Array.isArray(result.lines)) throw Error();
  revision = result.revision;
  saved = result.lines;
  draft = structuredClone(saved);
  needsReload = false;
  $('editor').hidden = false;
  chooseLines();
}
$('tone').onchange = $('stage').onchange = () => {
  if (lineError()) {
    $('tone').value = tone;
    $('stage').value = stage;
    $('lines').focus();
    return;
  }
  chooseLines();
};
$('lines').oninput = edit;
$('another').onclick = () => sample(true);
$('reset').onclick = () => {
  $('lines').value = defaultLines(tone,stage).join('\n');
  edit();
};
$('save').onclick = () => {
  if (!dirty() || needsReload || lineError()) return;
  const payload = {op:'saveBanter',revision,lines:structuredClone(draft)};
  const n = changes();
  review('Save bot replies?', 'Update '+n+(n===1?' set':' sets')+' for future game messages. No message will be sent now.',
    'Save changes',()=>request(payload));
};
$('reloadBanter').onclick = () => {
  const reload = () => request({op:'banter'});
  if (!dirty()) return reload();
  review('Reload saved lines?', 'Any unsaved edits in this tab will be lost.', 'Reload lines', reload);
};

function controls() {
  $('connect').disabled = $('refresh').disabled = $('reloadBanter').disabled = !!busy;
  $('toggleBanter').disabled = revision === null && !!busy;
  $('editor').disabled = busy === 'banter' || busy === 'saveBanter';
  $('save').disabled = !!busy || needsReload || !dirty() || !!lineError();
  for (const button of $('dashboard').querySelectorAll('[data-action]')) button.disabled = !!busy || needsRefresh;
}
function showLibrary(on) {
  $('toggleDashboard').setAttribute('aria-pressed',String(!on));
  $('toggleBanter').setAttribute('aria-pressed',String(on));
  $('banter').hidden = !on;
  $('dashboard').hidden = on;
  if (on && revision === null) request({op:'banter'});
}
function scrub() {
  generation++;
  closeReview();
  busy = tone = stage = '';
  saved = {};
  draft = {};
  revision = null;
  needsReload = needsRefresh = false;
  $('lines').value = '';
  $('tone').selectedIndex = $('stage').selectedIndex = 0;
  for (const id of ['live','upcoming','recent','sample','banterStatus','source','lineError','changes','updated']) $(id).replaceChildren();
  $('console').hidden = $('editor').hidden = true;
  $('gate').hidden = false;
  showLibrary(false);
  controls();
}
async function request(payload,silent=false) {
  if (busy || pending) return;
  const id = generation;
  const op = payload.op;
  const lines = op === 'banter' || op === 'saveBanter';
  const write = op === 'control' || op === 'saveBanter';
  busy = op;
  controls();
  if (lines) $('banterStatus').textContent = write ? 'Saving replies…' : 'Loading replies…';
  else if (!silent) report(write ? 'Updating the game…' : 'Checking your games…');
  try {
    const result = await lockRequest(payload);
    if (id !== generation) return;
    if (result?.ok !== true) throw Error();
    if (lines) {
      if (write && result.revision !== payload.revision+1) throw Error();
      library(result);
      $('banterStatus').textContent = write ? 'Saved for future game messages.' : '';
    } else {
      dashboard(result);
      const success = {pause:'Game paused.',resume:'Game resumed.',advance:'Next post brought forward.',stop:'Game stopped.',cancel:'Game cancelled.'};
      if (!silent) report(write ? success[payload.action] : '',write);
      else if ($('status').textContent === 'Couldn’t refresh. Showing the last update.') report('');
    }
  } catch (error) {
    if (id !== generation) return;
    if (['signin','denied'].includes(error.message)) {
      scrub();
      return report(error.message === 'denied' ? 'Only the Pineapple owner can open this dashboard.' :
        'Sign in through Admin Hub, then check your login again.');
    }
    if (lines) {
      if (write && error.message !== 'invalid') needsReload = true;
      $('banterStatus').textContent = !write ? 'Couldn’t load replies. Select Reload lines to try again.' :
        error.message === 'conflict' ? 'Replies changed elsewhere. Reload lines to check the latest version.' :
        error.message === 'invalid' ? 'Check your replies for length or repeated lines.' :
        'Couldn’t confirm the save. Reload lines before trying again.';
    } else if (write) {
      needsRefresh = true;
      report(error.message === 'conflict' ? 'The game changed or the new time clashes. Refresh before trying again.' :
        'Couldn’t confirm the change. Refresh to check the game before trying again.',true);
    } else {
      report(visible() ? 'Couldn’t refresh. Showing the last update.' : 'Couldn’t load games. Check your connection and try again.');
    }
  } finally {
    if (id === generation) {
      busy = '';
      controls();
    }
  }
}
$('connect').onclick = $('refresh').onclick = () => request({op:'dashboard'});
$('toggleDashboard').onclick = () => showLibrary(false);
$('toggleBanter').onclick = () => showLibrary(true);
function poll() {
  if (visible() && !document.hidden && !needsRefresh && !busy && !pending) request({op:'dashboard'},true);
}
setInterval(poll,30000);
document.addEventListener('visibilitychange',poll);
window.addEventListener('storage',e => {
  if ((e.key === null || e.key === 'pineapple.community.auth.v1') && !e.newValue) {
    scrub();
    report('Sign in through Admin Hub, then check your login again.');
  }
});
window.addEventListener('pagehide',scrub);
window.addEventListener('pageshow',e => { if (e.persisted) location.reload(); });
request({op:'dashboard'});
