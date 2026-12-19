import assert from 'node:assert/strict';
import { SecretQuizSession } from '../components/server/quiz-session.mjs';
const q=new SecretQuizSession({rounds:[
 {id:'one',clues:['First clue','Second clue','Final clue'],answer:'Private Answer One',variants:['alt'],durationMs:100},
 {id:'two',clues:['Another public clue'],answer:'Private Answer Two',suspense:false}
]});
assert.deepEqual(q.publicView(100),{phase:'ready',roundNumber:0,totalRounds:2,round:null});
let v=q.start(100);
assert.equal(v.round.remainingMs,100);
assert.deepEqual(v.round.clues,['First clue']);
assert(!JSON.stringify(v).includes('Second clue'));
assert(!JSON.stringify(v).includes('Private'));
assert(!JSON.stringify(v).includes('Another public clue'));
assert.throws(()=>q.start(100),/already/);
assert.throws(()=>q.advance('one',101),/Reveal/);
assert.throws(()=>q.reveal('one',101),/Close/);
assert.deepEqual(q.nextClue('one',120).round.clues,['First clue','Second clue']);
assert.equal(q.publicView(110).round.remainingMs,80); // older timestamp cannot extend timer
const input={roundId:'one',playerId:'synthetic',eventId:'1',guess:'alt',now:130};
assert.deepEqual(q.submit(input),{status:'recorded'});
assert(q.publicView(140).round.suspense);
assert(!JSON.stringify(q.publicView(140)).includes('synthetic'));
assert.deepEqual(q.hostCounts('one',140),{answered:1,passed:0,correct:1,attempts:1});
assert.deepEqual(q.revealedResults(),[]);
v=q.publicView(200);
assert.equal(v.round.phase,'closed'); assert.equal(v.round.remainingMs,0);
assert(!('answer' in v.round));
assert.deepEqual(q.submit({...input,now:200}),{status:'recorded'});
assert.deepEqual(q.submit({...input,eventId:'2',playerId:'another',now:200}),{status:'closed'});
assert.throws(()=>q.nextClue('one',200),/closed/);
assert.equal(q.reveal('one',200).round.answer,'Private Answer One');
assert.equal(q.reveal('one',200).round.answer,'Private Answer One');
assert.equal(q.revealedResults().length,1);
v=q.advance('one',210); assert.equal(v.roundNumber,2); assert.equal(v.round.remainingMs,null);
assert(!('suspense' in v.round)); assert(!JSON.stringify(v).includes('Private Answer One'));
assert.deepEqual(q.submit({...input,now:220}),{status:'wrong-round'});
assert.throws(()=>q.close('one',220),/not current/);
assert.throws(()=>q.advance('two',220),/Reveal/);
q.close('two',230); q.reveal('two',230); v=q.advance('two',230);
assert.deepEqual(v,{phase:'complete',roundNumber:2,totalRounds:2,round:null});
assert.equal(q.revealedResults().length,2); assert.equal(JSON.stringify(q),'{}');
assert.throws(()=>new SecretQuizSession({rounds:[{id:'x',clues:['c'],answer:'a',durationMs:0}]}),/duration/);
assert.throws(()=>new SecretQuizSession({rounds:[{id:'x',clues:['c'],answer:'a'},{id:'x',clues:['c'],answer:'b'}]}),/Duplicate/);
console.log('PASS: multi-round quiz, progressive clues, monotonic countdown, timeout without reveal, explicit advance, stale event/control isolation, private projections and results');
