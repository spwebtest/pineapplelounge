import assert from 'node:assert/strict';
import { createLockInPrivate } from '../components/server/lock-in-private.mjs';
import { lockGames } from '../bot-lock-in-games.mjs';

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
for (const text of ['Hello', 'Home alone', '/start', '/start pineapple', '/start pine_lock_0', '/start pine_lock_7',
 '/locks', '/passing', '/start other', '/menu', 'pass 1']) {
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
 assert.match(replies.at(-1).text, new RegExp('Clue ' + n + ' of 6'));
 assert.match(replies.at(-1).text, /Reply here with just the film title/);
 assert.ok(replies.at(-1).text.includes('/lock followed') && replies.at(-1).text.includes('/pass to skip'));
 assert.equal(replies.at(-1).reply_markup.force_reply, true);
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
assert.match(replies.at(-1).text, /couldn’t confirm/);
const afterError = replies.length;
await route(update(command), services('unexpected'));
assert.equal(replies.length, afterError);
const beforeInvalid = entries.length;
for (const text of ['/lock', '/lock 1', '/lock 1   ', '/lock 1answer', '/lock 7 text', '/lock 11 text',
 '/lock 1 /pass 1', '/pass 2 extra', '/lock 1 ' + 'x'.repeat(257), '/lock 1 x\0y']) {
 const before = replies.length;
 assert.equal(await route(update(text), services()), true);
 assert.equal(replies.length, before + 1);
 assert.match(replies.at(-1).text, /Nothing changed/);
 assert.equal(replies.at(-1).reply_markup.force_reply, true);
 assert.equal(entries.length, beforeInvalid);
}

// Replay a private conversation with a fresh update ID per message.
const send = (id, text, result, extra) => route({ ...update(text, extra), update_id:id }, services(result));
t = config.opensAt + config.stepMs + 9000;
await send(100, '/start pine_lock_2');
const quote = { chat: { id:91, type:'private' }, from:{ is_bot:true, username:'PineappleLoungeBot' },
 date: Math.floor(t / 1000), text: replies.at(-1).text };
await send(101, '/lock home alone', 'locked');
assert.deepEqual(entries.at(-1), { eventId:'telegram:101', playerId:91, clue:2, sentAt:t, guess:'home alone' });
assert.match(replies.at(-1).text, /Answer locked on clue 2/);
const previous = entries.length;
for (const change of [{from:{is_bot:false,username:'PineappleLoungeBot'}}, {from:{is_bot:true,username:'OtherBot'}},
 {date:99}, {date:quote.date+1}, {text:'Other game'}, {forward_origin:{}}, {chat:{id:100,type:'private'}}]) {
 assert.equal(await send(102, 'Home alone', 'locked', {reply_to_message:{...quote,...change}}), false);
}
assert.equal(await send(103, '/menu', 'locked', {reply_to_message:quote}), false);
assert.equal(entries.length, previous);
for (const [id, title] of [[104,'Home alone'],[105,'2 Fast 2 Furious'],[106,'1917']]) {
 await send(id, title, 'locked', {reply_to_message:quote});
 assert.deepEqual(entries.at(-1), {eventId:'telegram:'+id,playerId:91,clue:2,sentAt:t,guess:title.toLowerCase()});
 assert.match(replies.at(-1).text,/locked on clue 2/);
}
await send(107, '/pass', 'passed');
assert.deepEqual(entries.at(-1),{eventId:'telegram:107', playerId:91,clue:2,sentAt:t,guess:null});
await send(108, '/lock 2 HOME   ALONE', 'locked');
assert.equal(entries.at(-1).guess,'home alone');
t += 3 * config.stepMs;
await send(109, '/start pine_lock_5');
await send(110, '/lock home alone', 'already');
assert.equal(entries.at(-1).clue, 5);
assert.match(replies.at(-1).text,/already locked/);
const afterRetry = entries.length;
for (const [text,extra] of [['Home Alone',{reply_to_message:quote}],['/lock 2 home alone',{}],
 ['/lock home alone',{date:quote.date}],['/pass 2',{}]]) {
 await send(111,text,'locked',extra);
 assert.equal(entries.length, afterRetry);
 assert.match(replies.at(-1).text,/isn’t open/);
}
for (const body of lookups) assert.deepEqual(body, { chat_id: -1003721235759, user_id: 91 });
for (const reply of replies) {
 const { reply_markup, ...rest } = reply;
 assert.deepEqual(rest, { method: 'sendMessage', chat_id: 91, text: reply.text, disable_notification: true });
 if (reply_markup) assert.ok(reply_markup.force_reply && reply.text.includes('Reply here'));
 assert.doesNotMatch(reply.text, /secret|cinema|correct|wrong|private|home alone|furious/i);
}
console.log('PASS automatic and numbered commands, prompt replies, timestamps, verified members, retry guidance and spoiler-free receipts');

for (const game of ['__proto__','constructor','',null,[],'lock-in-unapproved']) {
 assert.throws(() => createLockInPrivate({ config: { ...config, game }, now }), /Unsupported/);
}
const scheduled = { ...config, closesAt:config.opensAt+config.stepMs*6, until:config.opensAt+config.stepMs*6+300000 };
const tag = scheduled.opensAt.toString(36);
for (const [game,variant] of Object.entries(lockGames)) {
 const handle = createLockInPrivate({config:{...scheduled,game},now});
 t=scheduled.opensAt;
 const before = entries.length;
 for (const start of ['/start pine_lock_1','/start pine_lock_1_'+(scheduled.opensAt-1000).toString(36),'/start pine_lock_3_'+tag]) {
  await handle(update(start),services());
  assert.match(replies.at(-1).text,/isn’t open/);
  assert.equal(replies.at(-1).reply_markup,undefined);
 }
 const current='/start pine_lock_1_'+tag;
 await handle(update(current),services('locked',{...member,status:'left'}));
 assert.match(replies.at(-1).text,/isn’t open/);
 assert.equal(entries.length,before);
 await handle(update(current),services());
 const help=replies.at(-1);
 assert.ok(help.text.includes(variant.title));
 assert.ok(help.text.includes(variant.answerLabel));
 assert.equal(help.reply_markup.force_reply,true);
 assert.ok(help.reply_markup.input_field_placeholder.length<=64);
 const thisPrompt={...quote,text:help.text,date:t/1000};
 await handle(update('Fixture  Answer',{reply_to_message:thisPrompt}),services());
 assert.equal(entries.at(-1).guess,'fixture answer');
 assert.equal(entries.at(-1).clue,1);
 assert.match(replies.at(-1).text,/locked on clue 1/);
 assert.doesNotMatch(replies.at(-1).text,/fixture|correct|wrong/i);
 const oldPrompt={...thisPrompt,date:t/1000-1};
 for(const text of ['/lock Another','/pass']){
  await handle(update(text,{reply_to_message:oldPrompt}),services());
  assert.match(replies.at(-1).text,/isn’t open/);
 }
 assert.equal(entries.length,before+1);
 assert.equal(await handle(update('Another',{reply_to_message:oldPrompt}),services()),false);
 t+=scheduled.stepMs;
 await handle(update('Too late',{reply_to_message:thisPrompt}),services());
 assert.match(replies.at(-1).text,/isn’t open/);
 assert.equal(entries.length,before+1);
}
console.log('PASS scheduled game prompts, member checks, stale round links and old replies across all variants');
