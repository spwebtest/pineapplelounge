// Synthetic questions only. No database, messaging, persistent storage or network.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  formats,presets,empty,fresh,builtIn,libraryRound,changeFormat,applyTemplate,insertQuestions,
  payload,roundIssue,check,move,duration,handoffKey,startBuilder
} from './mixed-game-kit.mjs';

const open=(q='Name the shape?',a='Triangle',s=60)=>({...empty('open',s),question:q,answer:a});
const poll=(answer='Triangle')=>({
  type:'poll',question:'Pick the shape.',answer,options:['Circle','Triangle','Square'],seconds:120
});
const truth=()=>({...empty('true-false',30),question:'A square has four sides.',answer:'True'});
const game=(...rounds)=>({...fresh(),title:'Test game',rounds});

test('six presets create separate games with the advertised round counts, formats and timings',()=>{
  assert.deepEqual(Object.keys(formats).sort(),['open','poll','true-false']);
  assert.equal(presets.length,6);
  const sets=presets.map((_,n)=>builtIn(n,27));
  assert.deepEqual(sets.map(s=>s.rounds.length),[1,5,10,15,10,27]);
  for(const s of sets){
    assert.equal(check(s,true),null);
    assert.equal(s.kind,'template');
    assert.equal(s.mode,'manual');
    assert.ok(check(s));
  }
  assert.equal(sets[0].rounds[0].seconds,60);
  const mixed=sets[4].rounds;
  assert.deepEqual(mixed.map(r=>r.type),[...Array(5).fill('open'),...Array(4).fill('poll'),'true-false']);
  assert.deepEqual(mixed.map(r=>r.seconds),[60,60,60,60,60,120,120,120,120,60]);
  mixed[5].options[0]='Choice';
  assert.deepEqual(mixed[6].options,['','']);
  assert.deepEqual(builtIn(4).rounds[5].options,['','']);
});

test('open → poll → true/false → open retains each answer and poll choices during editing',()=>{
  const r=open('Pick a shape','Triangle',78);
  const p=changeFormat(r,'poll');
  assert.deepEqual(p.options,['Triangle','']);
  assert.equal(p.answer,'Triangle');
  assert.ok(roundIssue(p));
  p.options[1]='Circle';p.answer='Circle';
  const t=changeFormat(p,'true-false');
  assert.deepEqual(t.options,['True','False']);assert.equal(t.answer,'');
  t.answer='False';
  const back=changeFormat(t,'open');
  assert.equal(back.answer,'Triangle');assert.deepEqual(back.options,[]);
  assert.equal(back.seconds,78);assert.equal(back.question,r.question);
  const restored=changeFormat(back,'poll');
  assert.deepEqual(restored.options,['Triangle','Circle']);assert.equal(restored.answer,'Circle');
  assert.equal(changeFormat(restored,'true-false').answer,'False');
  restored.options[0]='Edited';assert.equal(p.options[0],'Triangle');
  assert.deepEqual(r,open('Pick a shape','Triangle',78));
  for(const name of ['open','bogus','constructor','__proto__'])assert.deepEqual(changeFormat(r,name),r);
  assert.equal(changeFormat(open('Statement','tRUe'),'true-false').answer,'True');
  assert.deepEqual(changeFormat(truth(),'poll').options,['True','False']);
});

test('library polls copy options, normalise matches, preserve unmatched source notes for open questions',()=>{
  const row={...poll('  tRiAnGlE  '),id:'sample',options:[' Circle ',' Triangle ',' Square ']};
  const p=libraryRound(row,97);
  assert.deepEqual(p,{...poll(),seconds:97});
  p.options[0]='Elsewhere';assert.equal(row.options[0],' Circle ');
  const note=libraryRound(poll('Check the answer after the vote'));
  assert.equal(note.answer,'');
  assert.equal(changeFormat(note,'open').answer,'Check the answer after the vote');
  assert.equal(payload(game(note)).rounds[0].answer,'');
  assert.ok(!JSON.stringify(payload(game(note))).includes('Check the answer'));
  assert.deepEqual(libraryRound({...open(),options:undefined}),open());
});

test('game copies strip private library metadata and editor memory, keeping round details and order',()=>{
  const p=changeFormat(open(' Original? ','Old private answer'),'poll');
  p.options=[' First ',' Second '];p.answer=' Second ';
  const g={...game({...open(),id:'old',variants:['alias'],hint:'secret'},p,truth()),id:'old-id',revision:4,extra:'ignored'};
  const clean=payload(g,{title:'  Copy  ',id:'',revision:0});
  assert.deepEqual(clean,{...game(open(),{type:'poll',seconds:60,question:'Original?',answer:'Second',options:['First','Second']},truth()),title:'Copy'});
  assert.equal(payload(g).revision,4);assert.equal(payload(g).id,'old-id');
  clean.rounds[1].options[0]='Changed';assert.equal(p.options[0],' First ');
});

test('template saves only structure and can be filled with fresh questions or existing polls',()=>{
  const base={...game(open(),poll(),truth()),mode:'bot',id:'existing',revision:2};
  const template=payload(base,{template:true,title:'Layout',id:'',revision:0});
  assert.deepEqual(template,{id:'',revision:0,kind:'template',title:'Layout',mode:'bot',
    rounds:base.rounds.map(({type,seconds})=>({type,seconds,question:'',answer:'',options:[]}))});
  assert.equal(check(template,true),null);
  const layout=applyTemplate(game(),template);
  assert.equal(layout.kind,'game');assert.equal(layout.title,'Test game');assert.equal(layout.mode,'bot');
  assert.deepEqual(layout.rounds,[empty('open',60),empty('poll',120),empty('true-false',30)]);
  const rows=[open('Item one','One'),poll(''),open('Two is even','True')];
  const filled=insertQuestions(layout,rows);
  assert.equal(filled.first,0);
  assert.deepEqual(payload({...layout,rounds:filled.rounds}).rounds,[rows[0],rows[1],{...truth(),question:'Two is even'}]);
  assert.equal(check({...layout,rounds:filled.rounds}),null);
  assert.deepEqual(layout.rounds[1],empty('poll',120));
  assert.deepEqual(template.rounds[1].options,[]);
});

test('a shorter template never cuts the tail, a longer template adds editable blank slots',()=>{
  const existing=game(open(),poll(),truth());
  const short=applyTemplate(existing,{mode:'bot',rounds:[empty('poll',75)]});
  assert.equal(short.rounds.length,3);
  assert.equal(short.rounds[0].seconds,75);
  assert.deepEqual(short.rounds[0].options,['Triangle','']);
  assert.deepEqual(short.rounds.slice(1),existing.rounds.slice(1));
  assert.equal(existing.rounds[0].type,'open');
  const longer=applyTemplate(short,builtIn(1));
  assert.equal(longer.rounds.length,5);
  assert.equal(longer.rounds[0].answer,'Triangle');
  assert.deepEqual(longer.rounds.slice(-2),[empty(),empty()]);
  assert.equal(changeFormat(longer.rounds[1],'poll').answer,'Triangle');
  assert.deepEqual(changeFormat(longer.rounds[1],'poll').options,poll().options);
});

test('adding questions fills blank slots and skips partly edited rounds unless explicitly replaced',()=>{
  const halfPoll={...empty('poll',80),options:['First','']};
  const g=game(open('Existing'),empty('open',42),halfPoll,empty('poll',94),open('','Saved answer'),truth());
  const src=structuredClone(g);
  const {first,rounds}=insertQuestions(g,[poll(),open('New','Second'),open('Third','3')]);
  assert.equal(first,1);assert.equal(rounds.length,7);
  assert.deepEqual(rounds[1],{...poll(),seconds:42});
  assert.deepEqual(rounds[2],halfPoll);assert.equal(rounds[3].type,'poll');
  assert.deepEqual(rounds[3].options,['Second','']);assert.equal(rounds[3].seconds,94);
  assert.equal(rounds[4].answer,'Saved answer');assert.deepEqual(rounds[5],truth());
  assert.deepEqual(rounds[6],open('Third','3'));
  const replace=insertQuestions(g,[poll('')],{replace:2});
  assert.equal(replace.first,2);assert.equal(replace.rounds.length,6);
  assert.deepEqual(replace.rounds[2],{...poll(''),seconds:80});
  const append=insertQuestions(g,[open('At the end')],{append:true});
  assert.equal(append.first,6);assert.equal(append.rounds.at(-1).question,'At the end');
  assert.deepEqual(g,src);
});

test('up to 100 questions fit, and a failed oversized addition leaves the game untouched',()=>{
  const g=builtIn(5,100);
  const rows=Array.from({length:100},(_,i)=>open('Example '+i));
  assert.deepEqual(insertQuestions(g,rows).rounds,rows);
  assert.throws(()=>insertQuestions(g,[...rows,open()]),/100/);
  assert.throws(()=>insertQuestions(g,[open()],{append:true}),/100/);
  assert.ok(g.rounds.every(r=>r.question===''));
  assert.equal(check(game(...rows)),null);assert.ok(check(game(...rows,open())));
  assert.ok(check(game()));assert.ok(check(game(),true));
});

test('timer boundaries and whole game duration apply to templates and games',()=>{
  for(const seconds of [15,60,600]){
    for(const structure of [false,true])assert.equal(roundIssue({...open(),seconds},'bot',structure),'');
  }
  for(const seconds of [0,-4,14,15.5,601,'60',null,undefined,NaN,Infinity]){
    for(const structure of [false,true])assert.match(roundIssue({...open(),seconds},'manual',structure),/timer|seconds/i);
  }
  assert.equal(duration([]),'0s');assert.equal(duration([truth()]),'30s');
  assert.equal(duration([open(),poll()]),'3m');assert.equal(duration([open(),poll(),truth()]),'3m 30s');
});

test('game, question and answer limits identify the specific invalid round',()=>{
  const valid=game(open('Q'.repeat(1000),'A'.repeat(256)));
  assert.equal(check({...valid,title:'T'.repeat(100)}),null);
  for(const title of ['   ','T'.repeat(101),'Two\nlines'])assert.ok(check({...valid,title}));
  for(const item of [open(''),open('Question',' '),open('a\u0000b'),open('Q'.repeat(1001)),open('Q','A'.repeat(257)),open('Q','A\nB'),{...open(),type:'toString'}]){
    const bad=check(game(truth(),item,poll()));
    assert.equal(bad.index,1);assert.match(bad.message,/Round 2/);
  }
  assert.ok(roundIssue({...truth(),answer:'Maybe'}));
  assert.equal(roundIssue({...truth(),answer:'False'}),'');
  assert.ok(roundIssue({...truth(),type:'other'},'manual',true));
  assert.equal(roundIssue(empty('poll'),'bot',true),'');
});

test('opinion and scored polls enforce option counts, choice identity, uniqueness and Telegram length',()=>{
  const choices=Array.from({length:12},(_,i)=>'Option '+i);
  assert.equal(roundIssue({...poll(''),options:choices}),'');
  assert.equal(roundIssue({...poll(''),options:['X'.repeat(100),'Y']}),'');
  assert.equal(roundIssue(poll()),'');
  assert.ok(roundIssue(poll('Missing')));
  for(const options of [[],['Only'],[...choices,'Extra'],['A','  '],['One   two','ONE two'],['A','B\nC'],['A','X'.repeat(101)]]){
    assert.ok(roundIssue({...poll(''),options}));
  }
  for(const r of [poll(),truth()]){
    assert.equal(roundIssue({...r,question:'Q'.repeat(300)},'bot'),'');
    assert.ok(roundIssue({...r,question:'Q'.repeat(301)},'bot'));
    assert.equal(roundIssue({...r,question:'Q'.repeat(301)},'manual'),'');
  }
  assert.equal(roundIssue(open('Q'.repeat(301)),'bot'),'');
});

test('reordering preserves each round with its options, time and correct answer',()=>{
  const a=open(),b=poll(),c=truth(),rows=[a,b,c];
  assert.deepEqual(move(rows,0,2),[b,c,a]);
  assert.deepEqual(move(rows,2,0),[c,a,b]);
  for(const [from,to] of [[1,1],[-1,1],[1,-1],[3,0],[2,3],[1.5,2],['2',1]])assert.deepEqual(move(rows,from,to),rows);
  assert.deepEqual(rows,[a,b,c]);
});

test('handoff stores only bank and ID in the current tab and never sends answers in a URL',t=>{
  const fake=(k,value)=>{
    const previous=Object.getOwnPropertyDescriptor(globalThis,k);
    Object.defineProperty(globalThis,k,{value,writable:true,configurable:true});
    t.after(()=>{if(previous)Object.defineProperty(globalThis,k,previous);else delete globalThis[k];});
  };
  const calls=[];
  fake('sessionStorage',{setItem:(k,v)=>calls.push([k,JSON.parse(v)])});
  fake('location',{href:'about:blank'});
  const rows=['teaser','quickie','content','polls'].map((bank,n)=>({bank,id:'row-'+n,answer:'Private value',question:'Private question',options:['secret']}));
  startBuilder(rows);
  assert.equal(calls.length,1);assert.equal(calls[0][0],handoffKey);
  assert.ok(Number.isFinite(calls[0][1].time));
  assert.deepEqual(calls[0][1],{time:calls[0][1].time,rows:rows.map(({bank,id})=>({bank,id}))});
  assert.equal(location.href,'bot-game-builder.html?from=selection');
  location.href='about:blank';
  for(const bad of [[],Array(101).fill(rows[0]),[{bank:'other',id:'a'}],[{bank:'quickie',id:''}],[{bank:'content',id:7}]])assert.throws(()=>startBuilder(bad));
  assert.equal(calls.length,1);assert.equal(location.href,'about:blank');
  sessionStorage.setItem=()=>{throw Error('Storage denied');};
  assert.throws(()=>startBuilder(rows),/storage/i);
  assert.equal(location.href,'about:blank');
});
