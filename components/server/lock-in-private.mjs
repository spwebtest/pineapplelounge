// Private Telegram messages only. The caller authenticates Telegram.
// The database checks the published clue, both timestamps and duplicate events.
import { lockGames } from '../../bot-lock-in-games.mjs';
import { validBanter, voiceLine } from '../../bot-game-voice.mjs';

const testChat = -1003721235759;
const natural = n => Number.isSafeInteger(n) && n >= 0;
const ukClock = new Intl.DateTimeFormat('en-GB', {
 timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});

// Only the original one-off movie tests used buttons without a round tag.
export function lockInVariant({game, opensAt, kind, tone, stepMs, tagStart, published, publishedAt, banter}) {
 const id = game === undefined ? 'lock-in-movie' : game;
 if (typeof id !== 'string' || !Object.hasOwn(lockGames, id)) throw Error('Unsupported Lock In game');
 if (banter !== undefined && !validBanter(tone, banter)) throw Error('Invalid banter');
 if (tagStart !== undefined || published !== undefined || publishedAt !== undefined) {
  if (!game || kind === 'showdown' || !natural(tagStart) || tagStart % 60000 ||
      !natural(published) || published > 6 || (published ? !natural(publishedAt) : publishedAt !== null))
   throw Error('Invalid host timing');
 }
 // Clue delivery can move, but links already posted to the group retain their
 // original start. Only the initial all-day schedule must begin at 08:00 UK.
 const start = tagStart ?? opensAt;
 if (stepMs === 7200000 && (!game || start % 60000 || ukClock.format(start) !== '08:00'))
  throw Error('Invalid all-day start');
 const roundTag = game === undefined ? '' : start.toString(36);
 if (kind !== undefined || tone !== undefined) {
  const validMode = kind === 'lock' ? game && [1,2,5,10,15,30,60,120].includes(stepMs/60000) :
   id === 'lock-in-custom' && ((kind === 'box' && [300000,7200000].includes(stepMs)) || (kind === 'showdown' && stepMs === 60000));
  if (!validMode || !['classic','friendly','cheeky'].includes(tone)) {
   throw Error('Unsupported game or tone');
  }
  if (kind === 'box') return {title:'Mystery Box', answerLabel:'hidden object', roundTag};
  if (kind === 'showdown') return {title:'Showdown Saturday', roundTag};
 }
 return { ...lockGames[id], roundTag };
}

function prompt(game, clue, incomplete = false) {
 const warning = incomplete ? 'I couldn’t read that choice. Nothing changed.\n' : '';
 return `🍍 ${game.title} · Clue ${clue} of 6\n${warning}Reply here with just the ${game.answerLabel} to lock it in. You get one answer for the whole game.\nYou can also send /lock followed by your answer, or /pass to skip this clue.`;
}

// An ordinary message to the shared bot must never spend a player's only guess.
// Only a direct reply to our own in-round game prompt can be a plain answer.
function promptClue(m, promptAt, game) {
 const p = m.reply_to_message;
 if (p?.from?.is_bot !== true || p.from.username?.toLowerCase() !== 'pineappleloungebot' ||
     p.chat?.type !== 'private' || p.chat.id !== m.chat.id || p.forward_origin || p.forward_date ||
     p.via_bot || p.sender_chat || !natural(p.date) || p.date > m.date) return null;
 const n = promptAt(p.date * 1000);
 if (!n) return null;
 return p.text === prompt(game, n) || p.text === prompt(game, n, true) ? n : null;
}

function parse(m, promptAt, clueAt, game) {
 if (typeof m.text !== 'string' || m.text.length > 4096) return null;
 const command = m.text.trim();
 const start = /^\/start\s+pine_lock_([1-6])(?:_([a-z0-9]{1,12}))?$/i.exec(command);
 if (start) return { clue: Number(start[1]), help: true, stale: (start[2] ?? '') !== game.roundTag };
 const reply = promptClue(m, promptAt, game);
 // Even an explicit /lock or /pass must not consume a new round if the
 // player was still typing in the previous round's reply box.
 if (reply === null && /^\/(lock|pass)(?:\s|$)/i.test(command) &&
     /^🍍 [^\n]+ · Clue [1-6] of 6\n/.test(m.reply_to_message?.text)) return { stale: true };
 const clue = reply ?? clueAt(m.date * 1000);
 const invalid = { clue, help: true, incomplete: true };
 const pass = /^\/pass(?:\s+([1-6]))?$/i.exec(command);
 if (pass) return { clue: pass[1] ? Number(pass[1]) : clue, guess: null };
 if (/^\/pass(?:\s|$)/i.test(command)) return invalid;
 const lock = /^\/lock(?:\s+([\s\S]+))?$/i.exec(command);
 if (!lock && (!reply || command.startsWith('/'))) return null;
 // Preserve the original numbered format. For numeric titles, a direct
 // reply never treats any part of the film title as a clue number.
 const payload = lock ? lock[1] ?? '' : command;
 const numbered = lock && /^([1-6])\s+([\s\S]+)$/.exec(payload);
 if (lock && !numbered && /^\d{1,2}(?!\d)/.test(payload)) return invalid;
 const guess = (numbered ? numbered[2] : payload).normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
 if (!guess || guess.length > 256 || guess.startsWith('/') || guess.includes('\0')) return invalid;
 return { clue: numbered ? Number(numbered[1]) : clue, guess };
}

function receipt(result, clue) {
 switch (result) {
  case 'locked': return `🔒 Answer locked on clue ${clue}. Watch the group for the reveal!`;
  case 'passed': return clue === 6 ? 'You passed the last clue. Watch the group for the reveal!' :
    `You passed clue ${clue}. You can play again on the next clue.`;
  case 'already': return 'You’ve already locked an answer or passed this clue. Your choice stays the same.';
  case 'stale': return 'That clue isn’t open. Check the latest post in Pineapple Games.';
  case 'unconfirmed': return 'I couldn’t confirm your choice. Please try again. Any existing lock stays in place.';
  default: return null;
 }
}

export function createLockInPrivate({ config, now = Date.now } = {}) {
 const { environment, enabled, roundId, opensAt, stepMs, closesAt, until } = config ?? {};
 if (environment !== 'isolated-test' || typeof enabled !== 'boolean' ||
     typeof roundId !== 'string' || !/^lock-[a-zA-Z0-9_-]{1,59}$/.test(roundId) ||
     ![opensAt, stepMs, closesAt, until].every(natural) || stepMs < 1 ||
     closesAt <= opensAt + 5 * stepMs || until <= closesAt || typeof now !== 'function') {
  throw Error('Invalid private test game');
 }
 const active = t => natural(t) && t >= opensAt && t < closesAt;
 const clueAt = t => Math.min(6, Math.floor((t - opensAt) / stepMs) + 1);
 // On resume, an existing private prompt can predate the shifted start.
 // Check it against the current clue's real send time, allowing Telegram's
 // one-second timestamp precision. Never infer a different clue from a shift.
 const promptAt = config.tagStart === undefined
  ? t => active(t) ? clueAt(t) : null
  : t => config.published && t >= config.publishedAt - 1000 && t < closesAt ? config.published : null;
 const game = lockInVariant(config);
 // A Showdown is a single group poll. It never takes private entries.
 if (config.kind === 'showdown') return async () => false;
 return async function route(update, { verifiedWebhook, api, submit } = {}) {
  const m = update?.message, playerId = m?.from?.id, at = now();
  if (!enabled || verifiedWebhook !== true || !active(at) || typeof api !== 'function' ||
      !natural(update?.update_id) || !natural(playerId) || playerId === 0 ||
      m.from.is_bot !== false || m.chat?.type !== 'private' || m.chat.id !== playerId ||
      m.sender_chat || m.via_bot || m.forward_origin || m.forward_date || m.forward_from ||
      m.forward_from_chat || m.forward_sender_name || m.is_automatic_forward ||
      !natural(m.date) || !active(m.date * 1000) || m.date * 1000 > at) return false;
  const action = parse(m, promptAt, clueAt, game);
  if (!action) return false;
  const { clue, guess, help, incomplete } = action;
  const sentAt = m.date * 1000;
  const eventId = 'telegram:' + update.update_id;
  try {
   const member = await api('getChatMember', { chat_id: testChat, user_id: playerId });
   if (member?.user?.id !== playerId || member.user.is_bot !== false ||
       !(['member', 'administrator', 'creator'].includes(member.status) ||
          (member.status === 'restricted' && member.is_member === true))) return true;
   const checked = now();
   let text, reply_markup;
   if (action.stale || !active(checked) || clue !== clueAt(checked) || clue !== clueAt(sentAt) ||
       (config.tagStart !== undefined && promptAt(sentAt) !== clue)) {
    text = receipt('stale', clue);
   } else if (help) {
    text = prompt(game, clue, incomplete);
    const label = game.answerLabel;
    reply_markup = { force_reply: true, input_field_placeholder:
      incomplete ? 'Try again with just the ' + label : label[0].toUpperCase() + label.slice(1) + ' or /pass' };
   } else {
    if (typeof submit !== 'function') return true;
    let result;
    try { result = await submit({ eventId, playerId, clue, sentAt, guess }); }
    catch { result = 'unconfirmed'; }
    text = receipt(result, clue);
    if (result === 'locked' || result === 'passed') {
     const stage = result === 'passed' && clue === 6 ? 'finalPass' : result;
     const line = voiceLine(config.tone, stage, roundId + '/' + clue, config.banter);
     if (line) text += ' ' + line;
    }
   }
   if (text && now() < until) await api('sendMessage', { chat_id: playerId, text, disable_notification: true,
     ...(reply_markup ? { reply_markup } : {}) });
  } catch {
   // Keep private text and API failures out of chat and logs. Never retry an ambiguous reply.
  }
  return true;
 };
}
