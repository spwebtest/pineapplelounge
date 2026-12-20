import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Load the browser ES module without changing package type for the website.
const script = await readFile(new URL('../bot-calendar-session.js', import.meta.url));
const { calendarRequest } = await import('data:text/javascript;base64,' + script.toString('base64'));
const origin = 'https://thepineapplelounge.co.uk';
const authUrl = 'https://gbmsovbnvokdqxvihyek.supabase.co/auth/v1/token?grant_type=refresh_token';
const ownerUrl = 'https://iiykbpyfgqnzuhapvubp.supabase.co/functions/v1/pineapple-calendar-owner';
const key = 'pineapple.community.auth.v1';
const payload = { op: 'fixture', entries: ['test only'] };
const stored = refreshToken => JSON.stringify({ refreshToken });
const result = { ok: true, saved: 1 };
const rotated = { refresh_token: 'rotated', access_token: 'test.access.only', user: { private: 'not saved' } };
const reply = (data, status = 200) => ({ status, ok: status >= 200 && status < 300, json: async () => data });
const fail = code => assert.rejects(calendarRequest(payload), e => e.message === code && !e.cause);

let value, calls, writes, locks, auth, owner, onLock;
function reset() {
  value = stored('initial');
  calls = [];
  writes = [];
  locks = [];
  auth = async () => reply(rotated);
  owner = async () => reply(result);
  onLock = () => {};
  globalThis.location = { origin };
  globalThis.localStorage = {
    getItem: name => { assert.equal(name, key); return value; },
    setItem(name, data) { writes.push([name, data]); value = data; }
  };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
    locks: { async request(name, fn) { locks.push(name); onLock(); return fn(); } }
  } });
  globalThis.fetch = async (url, options) => {
    calls.push({ url, ...options });
    if (url === authUrl) return auth();
    if (url === ownerUrl) return owner();
    throw Error('Unrecognised URL');
  };
}

for (const trusted of [origin, 'https://www.thepineapplelounge.co.uk']) {
  reset();
  location.origin = trusted;
  assert.deepEqual(await calendarRequest(payload), result);
  assert.deepEqual(locks, [key]);
  assert.deepEqual(calls.map(c => c.url), [authUrl, ownerUrl]);
  for (const c of calls) {
    assert.equal(c.method, 'POST');
    assert.equal(c.redirect, 'error');
    assert.equal(c.credentials, 'omit');
    assert.equal(c.cache, 'no-store');
    assert.equal(c.referrerPolicy, 'no-referrer');
  }
  assert.match(calls[0].headers.apikey, /^sb_publishable_/);
  assert.deepEqual(JSON.parse(calls[0].body), { refresh_token: 'initial' });
  assert.deepEqual(calls[1].headers, { 'Content-Type': 'application/json', Authorization: 'Bearer test.access.only' });
  assert.deepEqual(JSON.parse(calls[1].body), payload);
  assert.deepEqual(writes, [[key, stored('rotated')]]);
}
for (const wrong of ['http://thepineapplelounge.co.uk', origin + '.example.org', 'null', origin + ':8443']) {
  reset();
  location.origin = wrong;
  await fail('denied');
  assert.equal(calls.length, 0);
}
for (const empty of [null, '{', '{}', stored('')]) {
  reset();
  value = empty;
  await fail('signin');
  assert.equal(calls.length, 0);
}
for (const change of [null, stored('different')]) {
  reset();
  onLock = () => { value = change; };
  await fail('signin');
  assert.equal(calls.length, 0);
  reset();
  auth = async () => { value = change; return reply(rotated); };
  await fail('signin');
  assert.equal(calls.length, 1);
  assert.equal(writes.length, 0);
  reset();
  owner = async () => { value = change; return reply(result); };
  await fail('signin');
  assert.equal(calls.length, 2);
  assert.equal(value, change);
}
for (const [status, code] of [[400, 'signin'], [401, 'signin'], [403, 'denied'], [503, 'unavailable']]) {
  reset();
  auth = async () => reply({ error: 'private' }, status);
  await fail(code);
  assert.equal(calls.length, 1);
  assert.equal(writes.length, 0);
  reset();
  owner = async () => reply({ error: 'private' }, status);
  await fail(status === 400 ? 'unavailable' : code);
  assert.equal(calls.length, 2);
}
reset();
auth = async () => reply({ ...rotated, expires_at: 1000 });
await fail('signin');
assert.equal(writes.length, 0);
reset();
auth = async () => { throw Error('private network failure'); };
await fail('unavailable');
reset();
owner = async () => { throw Error('private transport failure'); };
await fail('unavailable');
assert.equal(calls.length, 2);
reset();
delete navigator.locks;
assert.deepEqual(await Promise.all([calendarRequest(payload), calendarRequest(payload)]), [result, result]);
assert.deepEqual(calls.map(c => c.url), [authUrl, ownerUrl, ownerUrl]);
assert.equal(writes.length, 1);
console.log('PASS mocked Bot Hub owner session refresh, origin checks, isolated bearer, logout races and sanitised errors');
