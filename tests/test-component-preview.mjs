import assert from 'node:assert/strict';
import {previewTestComponents} from '../components/server/component-preview.mjs';
const manifest={version:1,mode:'explicit-test-preview',gameId:'polo-game',components:['outro','intro']};
const valid={environment:'isolated-test',gameId:'polo-game',manifest};
assert.deepEqual(previewTestComponents(valid),{status:'preview-only',gameId:'polo-game',components:['intro','outro']});
for(const environment of [undefined,'production','test','local'])assert.equal(previewTestComponents({...valid,environment}).status,'legacy-unchanged');
for(const gameId of ['concept-toybox','catalogue:Other','deal-or-no-deal','wheel-of-misfortune','horse-race','__proto__'])assert.equal(previewTestComponents({...valid,gameId}).status,'legacy-unchanged');
for(const bad of [null,{version:1,assignments:{'polo-game':['intro']}},{...manifest,gameId:'pineapple-fortunes'},
  {...manifest,components:['intro','score-manager']},{...manifest,components:['intro','intro']},
  {...manifest,components:[]},{...manifest,version:2},{...manifest,mode:'published'}]){
  const result=previewTestComponents({...valid,manifest:bad});
  assert.equal(result.status,'legacy-unchanged');assert.deepEqual(result.components,[]);
}
assert.throws(()=>previewTestComponents(valid).components.push('poll'));
console.log('PASS: strict test-only preview; no draft, production, unverified game/component or partial activation');
