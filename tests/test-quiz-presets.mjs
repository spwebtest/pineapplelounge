import assert from 'node:assert/strict';
import {listQuizPresets,createPresetQuiz} from '../components/server/quiz-presets.mjs';
const roster=[{playerId:'fixture-a',alias:'Pine Star'},{playerId:'fixture-b',alias:'Pine Rocket'}];
const rounds=[{id:'r1',clues:['Yellow fruit'],answer:'banana'}];
assert.equal(listQuizPresets().length,4);
assert.throws(()=>listQuizPresets()[0].durationMs=10);
for (const preset of listQuizPresets()) {
 const {session,scoring}=createPresetQuiz(preset.id,{rounds,roster});
 const start=session.start(100);
 assert.equal(start.round.remainingMs,preset.durationMs);
 assert.equal(Object.hasOwn(start.round,'suspense'),preset.suspense);
 assert.equal(Object.hasOwn(start.round,'answer'),false);
 session.submit({roundId:'r1',playerId:'fixture-a',eventId:'1',guess:'banana',now:101});
 assert.equal(scoring.leaderboard().rows.length,0);
 if(preset.durationMs!==null){
   const expired=session.publicView(100+preset.durationMs);
   assert.equal(expired.round.phase,'closed');
   assert.equal(Object.hasOwn(expired.round,'answer'),false);
 }else session.close('r1',102);
 session.reveal('r1',102+(preset.durationMs??0));
 assert.equal(scoring.leaderboard().rows[0].points,preset.correctPoints+preset.speedBonus);
}
const clues=[{...rounds[0],clues:['First clue','Second clue']}];
assert.throws(()=>createPresetQuiz('classic',{rounds:clues,roster}));
const {session}=createPresetQuiz('clue-lock-in',{rounds:clues,roster});
assert.deepEqual(session.start(0).round.clues,['First clue']);
assert.deepEqual(session.nextClue('r1',1).round.clues,['First clue','Second clue']);
for(const preset of ['__proto__','teams','unknown'])assert.throws(()=>createPresetQuiz(preset,{rounds,roster}));
assert.throws(()=>createPresetQuiz('classic',{rounds:[{...rounds[0],attemptLimit:20}],roster}));
assert.throws(()=>createPresetQuiz('classic',{rounds,roster,doubleRounds:['missing']}));
console.log('PASS: four presets, suggested defaults, private reveal, timeouts, clue progression, strict content and score rules');
// Match the fictional browser demo: both correct twice, alternate fastest, joint winners.
const demoRoster=[{playerId:'r',alias:'Pine Rocket'},{playerId:'s',alias:'Pine Star'},{playerId:'c',alias:'Pine Comet'}];
const demo=createPresetQuiz('quick-fire',{rounds:[{id:'first',clues:['Fruit'],answer:'pear'},{id:'second',clues:['Colour'],answer:'blue'}],roster:demoRoster});
demo.session.start(0);
demo.session.submit({roundId:'first',playerId:'r',eventId:'1',guess:'pear',now:1});
demo.session.submit({roundId:'first',playerId:'s',eventId:'2',guess:'pear',now:2});
demo.session.close('first',3);demo.session.reveal('first',3);
assert.deepEqual(demo.scoring.leaderboard().rows.map(r=>r.points),[2,1,0]);
demo.session.advance('first',4);
demo.session.submit({roundId:'second',playerId:'s',eventId:'3',guess:'blue',now:5});
demo.session.submit({roundId:'second',playerId:'r',eventId:'4',guess:'blue',now:6});
demo.session.close('second',7);demo.session.reveal('second',7);
assert.deepEqual(demo.scoring.leaderboard().rows.map(r=>[r.alias,r.rank,r.points]),[['Pine Rocket',1,3],['Pine Star',1,3],['Pine Comet',3,0]]);
