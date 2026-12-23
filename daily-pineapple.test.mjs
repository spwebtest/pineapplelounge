import test from 'node:test';
import assert from 'node:assert/strict';
import {digest,edition,issueDate} from './daily-pineapple.mjs';
const now = Date.parse('2026-07-10T22:45:00Z');
const round = {kind:'teaser',phase:'revealed',opensAt:now-90000000,closesAt:now,players:3,correct:2,answer:'hidden',player_id:'private'};
test('rolling 24 hours excludes unfinished, cancelled and older games',()=>{
  const result = digest([round,{...round,closesAt:now-86400000},{...round,closesAt:now+1},
    {...round,phase:'held'},{...round,phase:'cancelled'},{...round,kind:'showdown'}],now);
  assert.equal(result.stats[2][1],2);
  assert.equal(result.fields[3][1],'Morning Glory — 3 players · 2 correct\nShowdown Saturday — poll closed');
  assert.doesNotMatch(JSON.stringify(result),/hidden|private/);
});
test('UK summer midnight divides games, including the next seven days only',()=>{
  const result = digest([5,15,11000].map(m=>({...round,phase:'draft',opensAt:now+m*60000})),now);
  assert.match(result.fields[2][1],/23:50/);
  assert.match(result.fields[5][1],/00:00/);
  assert.equal(result.activity.length,2);
  assert.equal(issueDate(now+900000),'Saturday, 11 July 2026');
});
test('no empty headings or disabled content',()=>{
  assert.equal(edition(now,[{enabled:false,text:'private'},{enabled:true,text:' '}]),'');
});
