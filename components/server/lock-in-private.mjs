// Private Telegram commands only. The caller authenticates Telegram.
// The database checks the published clue, both timestamps and duplicate events.
const testChat = -1003721235759;
const natural = n => Number.isSafeInteger(n) && n >= 0;

function parse(text) {
 if (typeof text !== 'string' || text.length > 4096) return null;
 const command = text.trim();
 const start = /^\/start\s+pine_lock_([1-6])$/i.exec(command);
 if (start) return { clue: Number(start[1]), help: true };
 const pass = /^\/pass\s+([1-6])$/i.exec(command);
 if (pass) return { clue: Number(pass[1]), guess: null };
 const lock = /^\/lock\s+([1-6])\s+([\s\S]+)$/i.exec(command);
 if (!lock) return null;
 const guess = lock[2].normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
 if (!guess || guess.length > 256 || guess.startsWith('/') || guess.includes('\0')) return null;
 return { clue: Number(lock[1]), guess };
}

function receipt(result, clue) {
 switch (result) {
  case 'locked': return `🔒 Answer locked on clue ${clue}. Watch the group for the reveal!`;
  case 'passed': return clue === 6 ? 'You passed the last clue. Watch the group for the reveal!' :
    `You passed clue ${clue}. You can play again on the next clue.`;
  case 'already': return 'You’ve already locked an answer or passed this clue. Your choice stays the same.';
  case 'stale': return 'That clue isn’t open. Check the latest post in Pineapple Games.';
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
 return async function route(update, { verifiedWebhook, api, submit } = {}) {
  const m = update?.message, playerId = m?.from?.id, at = now();
  if (!enabled || verifiedWebhook !== true || !active(at) || typeof api !== 'function' ||
      !natural(update?.update_id) || !natural(playerId) || playerId === 0 ||
      m.from.is_bot !== false || m.chat?.type !== 'private' || m.chat.id !== playerId ||
      m.sender_chat || m.via_bot || m.forward_origin || m.forward_date || m.forward_from ||
      m.forward_from_chat || m.forward_sender_name || m.is_automatic_forward ||
      !natural(m.date) || !active(m.date * 1000) || m.date * 1000 > at) return false;
  const action = parse(m.text);
  if (!action) return false;
  const { clue, guess, help } = action;
  const sentAt = m.date * 1000;
  const eventId = 'telegram:' + update.update_id;
  try {
   const member = await api('getChatMember', { chat_id: testChat, user_id: playerId });
   if (member?.user?.id !== playerId || member.user.is_bot !== false ||
       !(['member', 'administrator', 'creator'].includes(member.status) ||
          (member.status === 'restricted' && member.is_member === true))) return true;
   const checked = now();
   if (!active(checked)) return true;
   let text;
   if (help) {
    const current = Math.min(6, Math.floor((checked - opensAt) / stepMs) + 1);
    text = current !== clue ? receipt('stale', clue) :
     `🍍 Clue ${clue} of 6\nType /lock ${clue} followed by a space and your answer. You can lock only once per game.\nTo skip this clue, send /pass ${clue}.`;
   } else {
    if (typeof submit !== 'function') return true;
    const result = await submit({ eventId, playerId, clue, sentAt, guess });
    text = receipt(result, clue);
   }
   if (text && now() < until) await api('sendMessage', { chat_id: playerId, text, disable_notification: true });
  } catch {
   // Keep private text and API failures out of chat and logs. Never retry an ambiguous reply.
  }
  return true;
 };
}
