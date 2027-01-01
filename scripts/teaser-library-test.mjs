// Offline checks using an isolated document and owner request mock.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const raw=readFileSync(new URL('../bot-teaser-week.js',import.meta.url),'utf8');
const source=raw.replace(/^import[^\n]*\n/,'').replace(/\nconnect\(\);\s*$/,'\nglobalThis.ready=connect();');
const date=i=>new Date(Date.UTC(2030,0,1+i)).toISOString().slice(0,10);
class FixedDate extends Date{static now(){return Date.UTC(2030,0,1,12);}}
const sample={id:'sample-1',stage:'approved',usage:'unused',question:'Which fixture?',answer:'Sample',
 variants:['A sample'],hint:'',difficulty:'medium'};
async function open({query='?question=sample-1',card=sample,full=false,denied=false,offline=false}={}){
 const calls=[],els={};
 function element(){
  return {classList:{toggle(){}},replaceChildren(){},setAttribute(){},append(){},scrollIntoView(){},
   value:'',checked:false,textContent:'',hidden:false};
 }
 const context=vm.createContext({window:{addEventListener(){}},document:{createElement:element,
  getElementById:id=>els[id]??=element()},location:{search:query},URLSearchParams,Date:FixedDate,
  calendarRequest:async p=>{
   calls.push(p.op);
   if(denied)throw Error('denied');
   if(p.op==='dates')return {ok:true,dates:Array.from({length:full?31:2},(_,i)=>({date:date(i+1),locked:i!==1,revision:1}))};
   if(p.op==='drafts')return {ok:true,entries:[{date:date(2),revision:1,question:'Existing draft',answer:'Draft',hints:[],
       hintTimes:[],variants:[],release:'07:00',close:'10:00',suspense:true}]};
   if(p.op==='questions'){
     if(offline)throw Error('offline');
     assert.equal(p.request.action,'list');return {ok:true,rows:[card]};
   }
   if(p.op==='generate')return {ok:true,suggestions:[{...sample,date:p.dates[0]}]};
   throw Error('Unexpected request');
  }});
 vm.runInContext(source,context);await context.ready;
 return {calls,els,read:s=>vm.runInContext(s,context)};
}
test('only owner-approved unused questions load as a single unsaved draft on the first free day',async()=>{
 const {calls,els,read}=await open();
 assert.deepEqual(calls,['dates','drafts','questions']);
 assert.equal(read('selected'),date(3));assert.equal(read('dirty.size'),1);
 assert.equal(read('saved.get("2030-01-03").question'),'Existing draft');
 assert.equal(els.question.value,sample.question);assert.equal(els.hint.value,'');
 assert.equal(els.variants.value,sample.variants[0]);assert.match(els.status.textContent,/4 January.*unsaved/);
 await read('dirty.clear();connect()');assert.deepEqual(calls,['dates','drafts','questions','dates','drafts']);
 assert.equal(read('dirty.size'),0);
});
test('mistyped, archived, scheduled and used cards never replace a saved question',async()=>{
 for(const opt of [{card:{...sample,stage:'draft'}},{card:{...sample,stage:'archived'}},{card:{...sample,usage:'scheduled'}},
  {card:{...sample,usage:'used'}},{card:{...sample,usage:'cancelled'}},{query:'?question=absent'},{full:true},{offline:true}]){
  const {calls,read,els}=await open(opt);
  assert.equal(read('dirty.size'),0);assert.equal(read('saved.size'),1);
  assert.ok(els.status.textContent);assert.ok(calls.every(x=>['dates','drafts','questions'].includes(x)));
 }
});
test('regular planner works without a handoff and accepts generated teasers with no hint',async()=>{
 const {calls,read}=await open({query:''});
 assert.deepEqual(calls,['dates','drafts']);
 await read('$("difficulty").value="mixed";select("2030-01-04");generate(true)');
 assert.deepEqual(calls,['dates','drafts','generate']);assert.equal(read('dirty.size'),1);
});
test('owner denial never requests a question',async()=>{
 const {calls,els}=await open({denied:true});
 assert.deepEqual(calls,['dates']);assert.equal(els.planner.hidden,true);
});
