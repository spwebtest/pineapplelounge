import test from 'node:test';
import assert from 'node:assert/strict';
import {libraryCard} from './quickie-library-card.mjs';
const old={id:'q01',prompt:'Original',type:'Quiz',answer:'old',aliases:[]};
const fresh={...old,prompt:'Replacement',answer:'new',aliases:['another']};
const id='q-00000000-0000-0000-0000-000000000101';
test('legacy cards work before the migration only when there is no content field',()=>{
 assert.deepEqual(libraryCard({card:'q01'},[old]),old);
 assert.deepEqual(libraryCard({card:'q01',content:fresh},[old]),fresh);
 assert.equal(libraryCard({card:'q01',content:null},[old]),null);
 assert.equal(libraryCard({card:'q01',content:{...fresh,id:'q02'}},[old]),null);
});
test('newly approved Quickie rows match by stable ID and retain alternate answers',()=>{
 const body={...fresh,id};
 assert.deepEqual(libraryCard({card:id,content:body},[old]),body);
 assert.deepEqual(libraryCard({card:id,content:{...body,hint:'hidden',category:'hidden'}},[]),body);
 for(const invalid of [{id:'bad'},{prompt:' '},{prompt:'a'.repeat(481)},{type:''},{answer:' '},
     {aliases:null},{aliases:new Array(21).fill('alt')},{aliases:[3]},{aliases:['']},{aliases:['a'.repeat(129)]}]){
   assert.equal(libraryCard({card:id,content:{...body,...invalid}},[]),null);
 }
});
