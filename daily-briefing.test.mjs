import test from 'node:test';
import assert from 'node:assert/strict';
import {buildBriefing} from './daily-briefing.mjs';
import {issueDate,edition} from './daily-pineapple.mjs';

const now = Date.parse('2026-07-10T22:45:00Z');
const finished = {kind:'teaser',phase:'revealed',opensAt:now-60000,closesAt:now,players:2,correct:1};
const sources = {
  theme:'Silly socks',events:'Saturday social',polls:'2 polls open',quickie:'Quickie · Winner announced'
};
const keys = ['news','theme','games','recent','socials','coming','joke'];
const field = (result,key)=>result.fields.find(f=>f.key===key);
const joke = timestamp=>field(buildBriefing([],Date.parse(timestamp),{}),'joke').text;

test('preview and published body use the same ordered fields and UK date',()=>{
  const rounds = [finished,...[5,15].map(mins=>({
    ...finished,kind:'lock',game:'lock-in-song',phase:'draft',
    opensAt:now+mins*60000,closesAt:now+(mins+5)*60000
  }))];
  const r=buildBriefing(rounds,now,sources);
  assert.deepEqual(r.fields.map(f=>f.key),keys);
  assert.ok(r.fields.every(f=>f.heading && f.hint && f.enabled && typeof f.text==='string'));
  assert.equal(r.body,edition(now,r.fields));
  assert.ok(r.body.startsWith('🍍 THE DAILY PINEAPPLE\n'+issueDate(now)+'\n\n📸 Photo theme\nSilly socks'));
  assert.equal(field(r,'games').text,'23:50 · Guess the Song');
  assert.equal(field(r,'recent').text,'Morning Glory — 2 players · 1 correct\nQuickie · Winner announced');
  assert.equal(field(r,'socials').text,'Saturday social\n2 polls open');
  assert.match(field(r,'coming').text,/00:00 · Guess the Song/);
  assert.equal(r.body,buildBriefing(rounds,now,sources).body);
});

test('daily joke changes at UK midnight, including long and short UK days',()=>{
  assert.notEqual(joke('2026-07-10T22:59:59Z'),joke('2026-07-10T23:00:00Z'));
  assert.equal(joke('2026-03-29T00:00:00Z'),joke('2026-03-29T22:59:59Z'));
  assert.equal(joke('2026-10-24T23:00:00Z'),joke('2026-10-25T23:59:59Z'));
  assert.notEqual(joke('2026-10-25T23:59:59Z'),joke('2026-10-26T00:00:00Z'));
});

test('manual overrides include clearing defaults and hiding editable text',()=>{
  const edits=Object.freeze({theme:'',news:'Fancy a game?',socials:'Only today’s poll',recent:'Private draft'});
  const r=buildBriefing([finished],now,sources,edits,['recent','joke']);
  assert.equal(field(r,'recent').text,'Private draft');
  assert.equal(field(r,'recent').enabled,false);
  assert.equal(field(r,'theme').text,'');
  assert.ok(r.body.endsWith('📣 Announcements\nFancy a game?\n\n📅 Socials & polls\nOnly today’s poll'));
  assert.equal(buildBriefing([],now,sources,{},keys).body,'');
  assert.equal(buildBriefing([],now,{}, {}, ['joke']).body,'');
  const long='🍍'.repeat(4100);
  assert.ok(buildBriefing([],now,{}, {news:long}).body.includes(long));
});

test('raw identifiers, private details, non-string sources and unverified results stay out',()=>{
  const secret='do-not-share';
  const raw={...finished,player_id:secret,answer:secret,chat:secret,name:secret,roundId:secret};
  const rounds=[raw,null,{...raw,players:secret},{...raw,correct:secret},{...raw,closesAt:Infinity},
    {...raw,kind:'hot',phase:'paused'},{...raw,kind:'hot',phase:'revealed',closesAt:now+1}];
  const input={...sources,news:secret,raw,theme:raw,events:[secret],polls:null,quickie:1};
  const r=buildBriefing(rounds,now,input,{extra:secret,news:[secret]});
  assert.equal(field(r,'recent').text,'Morning Glory — 2 players · 1 correct');
  assert.ok(!JSON.stringify(r).includes(secret));
  assert.throws(()=>buildBriefing(null,now,sources));
  assert.throws(()=>buildBriefing([],NaN,sources));
});
