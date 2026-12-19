import assert from 'node:assert/strict';
import {buildQuizRoster,buildQuizTeams} from '../components/server/quiz-roster.mjs';
import {createPresetQuiz} from '../components/server/quiz-presets.mjs';
const roster=[{playerId:'private-a',alias:'Pine Star'},{playerId:'private-b',alias:'Pine Rocket'},
  {playerId:'private-c',alias:'Pine Comet'},{playerId:'private-d',alias:'Pine Cloud'}];
const teams=[{teamId:'private-red',alias:'Ruby',playerIds:['private-a','private-b']},
  {teamId:'private-blue',alias:'Sapphire',playerIds:['private-c','private-d']}];
assert.throws(()=>buildQuizRoster([...roster,{playerId:'duplicate',alias:'PINE STAR'}]));
assert.throws(()=>buildQuizRoster([{alias:'Name only'}]));
assert.throws(()=>buildQuizTeams(roster,[teams[0]]));
assert.throws(()=>buildQuizTeams(roster,[teams[0],{...teams[1],playerIds:['private-c']}]));
assert.throws(()=>buildQuizTeams(roster,[teams[0],{...teams[1],playerIds:['private-c','private-a']}]));
assert.throws(()=>buildQuizTeams(roster,[teams[0],{...teams[1],playerIds:['private-c','unknown']}]));
assert.throws(()=>buildQuizTeams(roster,[{...teams[0],playerIds:['private-a']},{...teams[1],playerIds:['private-c']}]));
assert.throws(()=>buildQuizTeams(roster,[teams[0],{...teams[1],alias:'RUBY'}]));
assert.throws(()=>buildQuizTeams(roster,teams)[0].playerIds.push('another'));
const rounds=[{id:'one',clues:['Fruit'],answer:'pear'},{id:'two',clues:['Colour'],answer:'blue'}];
assert.equal(createPresetQuiz('classic',{rounds,roster}).teamScoring,undefined);
const {session,scoring,teamScoring}=createPresetQuiz('quick-fire',{rounds,roster,teams,doubleRounds:['two']});
// Immutable copy: edits to the host's original assignment cannot change active scoring.
teams[0].playerIds.reverse();roster[0].alias='Changed';
const submit=(roundId,playerId,eventId,now,guess)=>session.submit({roundId,playerId,eventId,now,guess});
session.start(0);
submit('one','private-a','a',1,'pear');
submit('one','private-c','c',1,'pear');
submit('one','private-b','b',2,'pear');
submit('one','private-d','d',3,'wrong');
assert.deepEqual(teamScoring.leaderboard(),{revealedRounds:0,rows:[]});
session.close('one',4);assert.equal(teamScoring.leaderboard().rows.length,0);
session.reveal('one',4);
const first=teamScoring.leaderboard();
assert.deepEqual(first.rows,[{rank:1,alias:'Ruby',points:3,correctAnswers:2,players:2},
{rank:2,alias:'Sapphire',points:2,correctAnswers:1,players:2}]);
assert.equal(scoring.leaderboard().rows.find(r=>r.alias==='Pine Star').points,2);
session.advance('one',5);
submit('two','private-d','d2',6,'blue');submit('two','private-a','a2',7,'blue');
submit('two','private-b','b2',8,'blue');submit('two','private-c','c2',8,'blue');
assert.deepEqual(teamScoring.leaderboard(),first);
session.close('two',9);session.reveal('two',9);session.reveal('two',9);
const final=teamScoring.leaderboard();
assert.deepEqual(final.rows,[{rank:1,alias:'Sapphire',points:8,correctAnswers:3,players:2},
{rank:2,alias:'Ruby',points:7,correctAnswers:4,players:2}]);
assert.ok(!JSON.stringify(final).includes('private-'));
assert.ok(!JSON.stringify(final).includes('Pine Star'));
assert.deepEqual(teamScoring.leaderboard(),final);
console.log('PASS: immutable roster, optional equal-size team assignment, reveal-only team aggregation, speed/double points, no identities or duplicate awards');
