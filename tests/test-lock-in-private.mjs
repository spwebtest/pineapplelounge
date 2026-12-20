import assert from 'node:assert/strict';
import { createLockInPrivate } from '../components/server/lock-in-private.mjs';

const config = { environment: 'isolated-test', enabled: true, roundId: 'lock-fixture',
 opensAt: 100000, stepMs: 60000, closesAt: 500000, until: 560000 };
let t = config.opensAt;
const now = () => t;
const route = createLockInPrivate({ config, now });
const member = { user: { id: 91, is_bot: false }, status: 'member' };
const update = (text, extra = {}) => ({ update_id: 27, message: {
 chat: { id: 91, type: 'private' }, from: { id: 91, is_bot: false },
 date: Math.floor(t / 1000), text, ...extra
} });
const lookups = [], replies = [], entries = [];
const services = (result = 'locked', membership = member) => ({
 verifiedWebhook: true,
 async api(method, body) {
  if (method === 'getChatMember') {
   lookups.push(body);
   return membership;
  }
  replies.push({ method, ...body });
  return { message_id: 37 };
 },
 async submit(entry) { entries.push(entry); return result; }
});
assert.throws(() => createLockInPrivate({ config: { ...config, environment: 'live' } }));
assert.throws(() => createLockInPrivate({ config: { ...config, closesAt: 400000 } }));
assert.equal(await createLockInPrivate({ config: { ...config, enabled: false }, now })(update('/pass 1'), services()), false);
for (const text of ['Hello', '/start', '/start pineapple', '/start pine_lock_0', '/start pine_lock_7',
 '/lock 1', '/lock 1   ', '/lock 1answer', '/lock 7 text', '/lock 11 text', '/lock 1 /pass 1',
 '/pass', '/pass 2 extra', '/lock 1 ' + 'x'.repeat(257), '/lock 1 x\0y', 'pass 1']) {
 assert.equal(await route(update(text), services()), false, text);
}
const command = '/lock 1 Secret';
for (const extra of [{ chat: { type: 'group', id: 91 } }, { chat: { type: 'private', id: 42 } },
 { chat: { type: 'supergroup', id: -1003721235759 }, message_thread_id: 806 },
 { from: { id: 91, is_bot: true } }, { from: null }, { sender_chat: {} }, { via_bot: {} },
 { forward_origin: {} }, { forward_from: {} }, { forward_sender_name: 'name' }, { date: 99 },
 { date: 101 }, { date: '100' }]) {
 assert.equal(await route(update(command, extra), services()), false);
}
assert.equal(await route(update(command), { ...services(), verifiedWebhook: false }), false);
assert.equal(await route({ ...update(command), update_id: -1 }, services()), false);
assert.equal(await route({ edited_message: update(command).message, update_id: 27 }, services()), false);
assert.equal(lookups.length, 0);
for (const invalid of [null, { status: 'creator' }, { ...member, status: 'left' },
 { ...member, status: 'restricted', is_member: false }, { ...member, user: { id: 42, is_bot: false } },
 { ...member, user: { id: 91, is_bot: true } }]) {
 await route(update(command), services('locked', invalid));
 await route(update('/start pine_lock_1'), services('locked', invalid));
}
assert.equal(entries.length, 0);
assert.equal(replies.length, 0);
for (let n = 1; n <= 6; n++) {
 t = config.opensAt + (n - 1) * config.stepMs;
 assert.equal(await route(update('/start pine_lock_' + n), services()), true);
 assert.ok(replies.at(-1).text.includes('/lock ' + n) && replies.at(-1).text.includes('/pass ' + n));
}
assert.equal(entries.length, 0);
assert.equal(replies.length, 6);
t = config.opensAt;
assert.equal(await route(update(' /LOCK 1  ＳＥＣＲＥＴ   Cinema  '), services()), true);
assert.deepEqual(entries.at(-1), { eventId: 'telegram:27', playerId: 91, clue: 1, sentAt: 100000, guess: 'secret cinema' });
assert.match(replies.at(-1).text, /locked on clue 1/);
assert.equal(await route(update(command), services('ignored')), true);
assert.equal(replies.length, 7);
for (const [result, expected] of [['already', /already/], ['stale', /isn’t open/], ['passed', /passed clue 1/]]) {
 await route(update('/pass 1'), services(result));
 assert.equal(entries.at(-1).guess, null);
 assert.match(replies.at(-1).text, expected);
}
t = config.closesAt - 1;
await route(update('/pass 6'), services('passed', { ...member, status: 'restricted', is_member: true }));
assert.match(replies.at(-1).text, /passed the last/);
assert.equal(entries.at(-1).clue, 6);
const count = entries.length;
t = config.closesAt;
assert.equal(await route(update('/pass 6'), services()), false);
t = config.opensAt;
await route(update(command), { ...services(), api: async () => { t = config.closesAt; return member; } });
assert.equal(entries.length, count);
t = config.opensAt;
await route(update(command), { ...services(), submit: async () => { throw Error('private'); } });
await route(update(command), services('unexpected'));
assert.equal(replies.length, 11);
for (const body of lookups) assert.deepEqual(body, { chat_id: -1003721235759, user_id: 91 });
for (const reply of replies) {
 assert.deepEqual(reply, { method: 'sendMessage', chat_id: 91, text: reply.text, disable_notification: true });
 assert.doesNotMatch(reply.text, /secret|cinema|correct|wrong|private/i);
}
console.log('PASS private commands, six clue links, timestamps, verified members, silent duplicates and spoiler-free receipts');
