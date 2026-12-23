import assert from 'node:assert/strict';
import test from 'node:test';
import planner from './bot-posting-plan.js';

test('Morning Glory uses the same stored key and UK morning limits',()=>{
  const draft=planner.makeDefault();
  const morning=planner.workflows.find(w=>w.id==='teaser');
  assert.equal(morning.title,'Morning Glory');
  assert.match(morning.description,/08:30/);
  assert.equal(draft.rows.teaser.time,'07:00');
  assert.equal(draft.rows.teaser.reveal,'10:00');
  for(const [time,reveal,valid] of [
    ['07:00','10:00',true],['07:00','07:01',true],['09:59','10:00',true],
    ['06:59','10:00',false],['07:00','10:01',false],['07:00','20:00',false],
    ['09:00','09:00',false],['09:01','09:00',false],['7:15','09:45',false]
  ]){
    Object.assign(draft.rows.teaser,{time,reveal});
    assert.equal(Boolean(planner.validate(draft)),valid,time+'–'+reveal);
  }
});

test('loading a legacy draft preserves valid times and all unrelated preferences',()=>{
  const draft=planner.makeDefault();
  draft.paused=true;
  Object.assign(draft.rows.games,{enabled:true,time:'21:00'});
  Object.assign(draft.rows.teaser,{enabled:true,frequency:'weekly',day:4});
  for(const [time,reveal,start,end] of [
    ['07:00','20:00','07:00','10:00'],['08:15','20:00','08:15','10:00'],
    ['06:00','09:45','07:00','09:45'],['12:00','19:00','07:00','10:00'],
    ['06:00','07:00','07:00','10:00'],['07:45','09:00','07:45','09:00']
  ]){
    Object.assign(draft.rows.teaser,{time,reveal});
    const loaded=planner.load(JSON.stringify(draft));
    Object.assign(draft.rows.teaser,{time:start,reveal:end});
    assert.deepEqual(loaded,draft);
    assert.deepEqual(planner.load(JSON.stringify(loaded)),loaded);
  }
});

test('the next morning stays at 07:00 UK across both clock changes',()=>{
  const draft=planner.makeDefault();
  draft.rows.teaser.enabled=true;
  for(const [date,utc] of [['2026-03-29','06:00'],['2026-10-25','07:00']]){
    assert.equal(planner.nextRun(draft,'teaser',Date.parse(date+'T00:00Z')),Date.parse(date+'T'+utc+'Z'));
  }
});
