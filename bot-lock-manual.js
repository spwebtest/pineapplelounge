// Owner-only bridge from the game bank into the existing host.
// The URL and browser storage never carry the private answer or the clues.
import {lockRequest} from './bot-lock-session.js';
import {lockGames} from './bot-lock-in-games.mjs';
import {hasBank} from './bot-lock-bank.js?v=manual1';

const ticketKey = 'pineapple.lock-in.manual.ticket';
const byId = id => document.getElementById(id);
const link = byId('openLockBank');
const note = byId('manualBankNote');
const retry = byId('manualBankRetry');
let importedDraft;
const owner = !word && !byId('app').hidden && !document.documentElement.classList.contains('coralSimple') &&
  sessionStorage.getItem('pineappleHostUnlocked') === 'yes';
const currentGame = () => Object.keys(lockGames).find(id => lockGames[id].title === byId('version').value && hasBank(id));
const href = () => 'bot-lock-in.html?host=manual' + (currentGame() ? '&game=' + encodeURIComponent(currentGame()) : '');
function showNote(message, again = false) {
  note.textContent = message;
  note.hidden = !message;
  retry.hidden = !again;
}

function makeHistory(round, version) {
  let saving = false, saved = false;
  const active = () => manualSession === session;
  async function record() {
    if (saving || saved || !active()) return;
    saving = true;
    showNote('Updating your played rounds…');
    try {
      // The header loader also refreshes the site session on its first request.
      // Let it finish first, with a time limit in case the artwork is unavailable.
      await Promise.race([manualHeaderReady,new Promise(resolve=>setTimeout(resolve,1800))]);
      const response = await lockRequest({op:'manualPlayed',id:round.id,game:round.game});
      if (!response?.ok || !response.used) throw Error();
      saved = true;
      if (active()) showNote('Played · Random selection will skip this round.');
    } catch {
      if (active()) showNote('Play history couldn’t be confirmed. You can keep hosting and retry here.', true);
    } finally { saving = false; }
  }
  const session = {
    record,
    revealed(draft) {
      if (draft.version === version && draft.answer.trim() === round.answer.trim()) record();
    },
    clear(){ showNote(''); }
  };
  return session;
}

function valid(round) {
  const text = (s,n) => typeof s === 'string' && s.trim().length > 0 && s.length <= n;
  return round && hasBank(round.game) && typeof round.id === 'string' && /^[a-z][a-z0-9-]{1,39}$/.test(round.id) &&
    ['easy','medium','hard','expert','nightmare'].includes(round.difficulty) &&
    text(round.answer,120) && Array.isArray(round.clues) && round.clues.length === 6 &&
    round.clues.every(s => text(s,300)) && new Set(round.clues.map(s => s.trim().toLowerCase())).size === 6;
}

async function receive() {
  const app = byId('app');
  const loading = byId('manualLoading');
  loading.hidden = false;
  app.inert = true;
  let live = true;
  const leaving = () => { live = false; };
  addEventListener('pagehide',leaving,{once:true});
  try {
    const ticket = sessionStorage.getItem(ticketKey);
    sessionStorage.removeItem(ticketKey);
    if (!ticket || !/^[a-f0-9-]{36}$/i.test(ticket)) throw Error('invalid');
    const response = await lockRequest({op:'manualTake',ticket});
    if (!live) return;
    if (!response?.ok || !valid(response.round)) throw Error('invalid');
    const round = response.round;
    const version = lockGames[round.game].title;
    const difficulty = round.difficulty[0].toUpperCase()+round.difficulty.slice(1);
    if (!versions.includes(version)) throw Error('invalid');
    loadingManualBank = false;
    applyGame({version, difficulty, count:'6', items:round.clues, answer:round.answer,
      theme:'pineapple',headerChoice:'header',clueMedia:[],category:'',title:''},makeHistory(round,version));
    byId('editDetails').open = false;
    byId('tempHeaderTools').hidden = true;
    byId('resumeCurrentGame').hidden = true;
    importedDraft = JSON.stringify(draft());
    link.href = href();
    link.textContent = 'Choose another round';
    showNote(version + ' · ' + difficulty + ' · Six clues locked. Tap Host Game when ready.');
    // Keep the launch button near the top on a phone without replacing its handler.
    link.before(note, byId('quickPresent'));
  } catch (e) {
    if (!live) return;
    showNote(e.message === 'signin' || e.message === 'denied' ?
      'Sign in as the owner in Admin Hub, then reopen the round from the game bank.' :
      'This round couldn’t be opened. Use the game bank to load it again. Nothing was marked as played.');
  } finally {
    loadingManualBank = false;
    removeEventListener('pagehide',leaving);
    loading.hidden = true;
    app.inert = false;
    if (live) history.replaceState(null,'',location.pathname);
  }
}

if (owner) {
  link.hidden = false;
  link.href = href();
  byId('version').addEventListener('change',() => { link.href = href(); });
  link.addEventListener('click',e => {
    const content = draft();
    const dirty = manualSession ? JSON.stringify(content) !== importedDraft :
      content.items.some(Boolean) || content.answer || content.title || content.clueMedia.some(Boolean);
    if (dirty &&
        !window.confirm('Leave this game to choose a bank round? Save any edits you want to keep first.')) {
      e.preventDefault();
      return;
    }
    link.href = href();
  });
  retry.onclick = () => manualSession?.record();
  if (loadingManualBank) receive();
  addEventListener('storage', e => {
    if ((manualSession || loadingManualBank) && (!e.key || e.key === 'pineapple.community.auth.v1') && !e.newValue) {
      location.replace('game-format-builder.html');
    }
  });
  addEventListener('pageshow', e => {
    if (e.persisted && (manualSession || byId('manualLoading').hidden === false)) location.reload();
  });
}
