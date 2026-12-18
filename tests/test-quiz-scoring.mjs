import assert from 'node:assert/strict';
import { SecretQuizSession } from '../components/server/quiz-session.mjs';
import { QuizScoring } from '../components/server/quiz-scoring.mjs';
const quiz = new SecretQuizSession({rounds:[
  {id:'one',clues:['Fruit'],answer:'pear',variants:['pears'],attemptLimit:2},
  {id:'two',clues:['Colour'],answer:'blue'},
  {id:'three',clues:['Number'],answer:'three'},
]});
const roster=[{playerId:'private-a',alias:'Captain'},{playerId:'private-b',alias:'Star'},
  {playerId:'private-c',alias:'Rocket'},{playerId:'private-d',alias:'Comet'}];
const score=new QuizScoring(quiz,{roster,correctPoints:10,speedBonus:3,doubleRounds:['two']});
const classic=new QuizScoring(quiz,{roster});
assert.throws(()=>new QuizScoring({}, {roster}));
assert.throws(()=>new QuizScoring(quiz,{roster,correctPoints:-1}));
assert.throws(()=>new QuizScoring(quiz,{roster:[...roster,{playerId:'other',alias:'STAR'}]}));
assert.throws(()=>new QuizScoring(quiz,{roster,doubleRounds:['two','two']}));
const submit=(roundId,playerId,eventId,now,answer)=>quiz.submit({roundId,playerId,eventId,now,...(answer===null?{pass:true}:{guess:answer})});
quiz.start(100);
submit('one','unregistered','u',101,'pear');
submit('one','private-a','a1',102,'wrong');
submit('one','private-b','b1',103,'pear');
submit('one','private-a','a2',103,'pears');
submit('one','private-b','b1',104,'pear');
submit('one','private-c','c1',105,'pear');
submit('one','private-d','d1',106,null);
assert.deepEqual(score.leaderboard(),{revealedRounds:0,rows:[]});
quiz.close('one',107);
assert.deepEqual(score.leaderboard(),{revealedRounds:0,rows:[]});
quiz.reveal('one',108);
const first=score.leaderboard();
assert.deepEqual(first.rows.map(r=>[r.alias,r.rank,r.points]),[['Captain',1,13],['Star',1,13],['Rocket',3,10],['Comet',4,0]]);
assert.deepEqual(score.leaderboard(),first);
assert.equal(classic.leaderboard().rows[0].points,1);
assert.ok(!JSON.stringify(first).includes('private-'));
assert.ok(!JSON.stringify(first).includes('firstCorrectAt'));
assert.throws(()=>first.rows.push({}));
quiz.advance('one',109);
submit('two','private-c','c2',110,'blue');
submit('two','private-b','b2',111,'blue');
assert.deepEqual(score.leaderboard(),first);
quiz.close('two',112); quiz.reveal('two',113); quiz.reveal('two',114);
assert.deepEqual(score.leaderboard().rows.map(r=>[r.alias,r.rank,r.points]),[['Rocket',1,36],['Star',2,33],['Captain',3,13],['Comet',4,0]]);
quiz.advance('two',115);quiz.close('three',116);quiz.reveal('three',117);quiz.advance('three',118);
assert.equal(score.leaderboard().revealedRounds,3);
assert.equal(score.leaderboard().rows[0].correct,2);
assert.equal(score.leaderboard().rows[0].points,36);
console.log('PASS: reveal-only scoring, roster privacy, retry safety, tied speed bonus, double points, ranking and empty round');
