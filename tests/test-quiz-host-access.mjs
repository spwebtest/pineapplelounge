import assert from 'node:assert/strict';
import {createQuizHostAccess} from '../components/server/quiz-host-access.mjs';
let enabled=true;
const calls=[];
const params={sessionId:'quiz-a',quizScope:'clue-lock-in',
 authorize:async (credential,cap,scope)=>{
  calls.push([credential,cap,scope]);
  return ['Bearer a','Bearer b'].includes(credential)?{allowed:true,owner:credential.slice(-1)}:{allowed:false};
 },
 lookupSessionGrant:async ({sessionId,owner})=>enabled&&sessionId==='quiz-a'&&owner==='a'};
const verify=createQuizHostAccess(params);
assert.equal(await verify('Bearer a'),true);
assert.equal(await verify('Bearer b'),false);
assert.equal(await verify('Bearer unknown'),false);
assert.equal(await verify({owner:'a'}),false);
assert.deepEqual(calls[0],['Bearer a','host-quiz','clue-lock-in']);
enabled=false;assert.equal(await verify('Bearer a'),false);enabled=true;
assert.equal(await createQuizHostAccess({...params,sessionId:'quiz-b'})('Bearer a'),false);
assert.equal(await createQuizHostAccess({...params,lookupSessionGrant:()=>1})('Bearer a'),false);
assert.equal(await createQuizHostAccess({...params,lookupSessionGrant:()=>{throw Error('offline')}})('Bearer a'),false);
assert.equal(await createQuizHostAccess({...params,authorize:()=>{throw Error('offline')}})('Bearer a'),false);
for(const bad of [{sessionId:'../bad'},{quizScope:''},{lookupSessionGrant:null}])assert.throws(()=>createQuizHostAccess({...params,...bad}));
console.log('PASS quiz host access: trusted session and format, separate account assignment, revoked grant, dependency failures');
