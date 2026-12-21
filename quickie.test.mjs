import test from 'node:test';
import assert from 'node:assert/strict';
import {cards,pick,suggestion} from './quickie.mjs';
test('random draw excludes previous card',()=>{
  for(const i of cards.keys())for(let j=0;j<100;j++){
    const next=pick(i,()=>j/100);
    assert.ok(cards[next]);
    assert.notEqual(next,i);
  }
});
test('suggestions respect UK days, with at least one day off',()=>{
  const t=Date.parse('2026-07-01T00:00:00Z');
  const days=Array.from({length:60},(_,i)=>suggestion(t+i*86400000,123));
  assert.ok(Math.abs(days.filter(Boolean).length-15)<=1);
  days.forEach((v,i)=>{
    assert.ok(!(v&&days[i+1]));
    assert.equal(v,suggestion(t+i*86400000-1800000,123));
  });
});
