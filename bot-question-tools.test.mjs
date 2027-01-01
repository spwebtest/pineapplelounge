import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  parseRows,checkRows,validate,item,draft,duplicate,contentItem,csv,example
} from './bot-question-tools.mjs';

const original={
  id:'test-1',revision:4,stage:'approved',usage:'used',day:'2027-01-01',
  engines:['puzzle'],difficulty:'medium',category:'Numbers',
  question:'How many sides does a triangle have?',answer:'Three',
  hint:'One more than two.',variants:['3','Three sides']
};
const clean=(...changes)=>item(Object.assign({},original,...changes));

test('copying makes a fresh draft while editing retains identity and revision',()=>{
  assert.deepEqual(draft({...original,category:'  ',answer:' Three ',variants:[' 3 ','','Three sides']}),
    clean({id:'',revision:0,stage:'draft',engines:[],category:'General'}));
  assert.deepEqual(item(original),{
    id:original.id,revision:4,question:original.question,answer:'Three',variants:original.variants,
    hint:original.hint,difficulty:'medium',category:'Numbers',engines:['puzzle'],stage:'approved'
  });
  const saved=contentItem(original,'quickie');
  assert.equal(saved.bank,'quickie');
  assert.equal(saved.id,original.id);
  for(const field of ['engines','usage','day','stage','revision'])assert.ok(!(field in saved));
});

test('pipe template and headerless input support defaults, empty hints and alternatives',()=>{
  const template=parseRows(example);
  assert.equal(template.length,1);
  assert.deepEqual(template[0].row.variants,['A clock','Watch']);
  assert.equal(template[0].row.category,'Riddles');
  assert.equal(template[0].row.stage,'draft');
  assert.equal(checkRows(template,'teaser',[])[0].issue,'');
  const simple=parseRows(' \nWhat is 2 + 2? | Four\n\nHard | Pick blue | Sky || Sea / Ocean | Colours',
    {difficulty:'easy',category:'Maths'});
  assert.deepEqual(simple.map(x=>x.line),[2,4]);
  assert.deepEqual(simple[0].row,draft({question:'What is 2 + 2?',answer:'Four',difficulty:'easy',category:'Maths'}));
  assert.equal(simple[1].row.category,'Colours');
  assert.equal(simple[1].row.difficulty,'hard');
  assert.equal(simple[1].row.hint,'');
  assert.deepEqual(simple[1].row.variants,['Sea','Ocean']);
  assert.deepEqual(parseRows('Cat?,Feline')[0].row,draft({question:'Cat?',answer:'Feline',category:'General',difficulty:'medium'}));
});

test('UTF-8 CSV accepts reordered headings, doubled quotes, commas, multiline fields and physical line numbers',()=>{
  const source='\ufeffSolution,Prompt,Clue,Level,Topic,Aliases\r\n'+
    'Paris,"Where is ""La Tour"",\r\nin France?","A city,\r\nin Europe",Easy,Places,"City of Light;The French capital"\r\n'+
    '"Tokyo","Capital of Japan?",,Hard,Places,\r\n';
  const rows=parseRows(source);
  assert.deepEqual(rows.map(x=>x.line),[2,5]);
  assert.equal(rows[0].row.question,'Where is "La Tour",\nin France?');
  assert.equal(rows[0].row.hint,'A city,\nin Europe');
  assert.deepEqual(rows[0].row.variants,['City of Light','The French capital']);
  assert.deepEqual(rows[1].row.variants,[]);
  assert.ok(checkRows(rows,'quickie',[]).every(r=>!r.issue));
});

test('TSV keeps quoted separators and multiline hints, semicolon files support quoted pipes',()=>{
  const tsv='Question\tAnswer\tHint\tOther accepted answers\n'+
    '"Name the tool\nwith a\thandle."\tHammer\t"Metal | head,\nwooden handle"\t"Mallet\nA hammer"';
  const [t]=parseRows(tsv);
  assert.equal(t.row.question,'Name the tool\nwith a\thandle.');
  assert.equal(t.row.hint,'Metal | head,\nwooden handle');
  assert.deepEqual(t.row.variants,['Mallet','A hammer']);
  const [s]=parseRows('Question;Answer;Aliases\n"Pick A | B";A;"Alpha;First"');
  assert.equal(s.row.question,'Pick A | B');
  assert.deepEqual(s.row.variants,['Alpha','First']);
});

test('a rejected source or malformed row cannot silently change the column layout',()=>{
  for(const input of ['', '  ', '\u0000', '\ufffd', 'a'.repeat(1_000_001), 'question,answer',
    'question,answer,stage\nQ,A,approved', 'Question,Answer,Solution\nQ,A,A',
    'Question,Answer\n"open,A', 'Question,Answer\n"test"oops,A'])assert.throws(()=>parseRows(input));
  const malformed=parseRows('Question|Answer|Variants\nQ|A|[1]\nQ2|A2|[broken\nQ3|A3|ok|extra\nQ4');
  assert.ok(checkRows(malformed,'quickie',[]).every(r=>r.issue));
});

test('within-batch duplicates use the first valid source line and existing archived questions still match',()=>{
  const entries=parseRows('Question|Answer\nChoose 1?|\nChoose 1|One\n\n CHOOSE   １! |Other\nNew choice?|No');
  const old=clean({question:'NEW choice',stage:'archived'});
  const result=checkRows(entries,'teaser',[old]);
  assert.ok(result[0].issue);
  assert.equal(result[1].issue,'');
  assert.match(result[2].issue,/line 3/i);
  assert.match(result[3].issue,/archived/i);
  assert.equal(duplicate(old,[old],'teaser'),undefined);
  assert.equal(duplicate(draft({...old,question:'New choice!'}),[old],'teaser'),old);
});

test('the same emoji clue is a duplicate but distinct Quickie clues retain their symbols',()=>{
  const entries=parseRows('Question|Answer\nName it · ⛵|Boat\nName it · 🦋|Butterfly\nName it! ⛵️|Sailing boat');
  const result=checkRows(entries,'quickie',[]);
  assert.deepEqual(result.slice(0,2).map(r=>r.issue),['','']);
  assert.match(result[2].issue,/line 2/i);
});

test('both preview and parser enforce the 100-row boundary',()=>{
  const input=Array.from({length:100},(_,i)=>'Puzzle '+i+'|Answer '+i).join('\n');
  const rows=parseRows(input);
  assert.equal(checkRows(rows,'quickie',[]).filter(r=>!r.issue).length,100);
  assert.throws(()=>parseRows(input+'\nExtra|Answer'));
  assert.throws(()=>checkRows([...rows,rows[0]],'teaser',[]));
  assert.throws(()=>checkRows([],'teaser',[]));
  assert.throws(()=>checkRows(rows,'content',[]));
});

for(const [bank,maxQ,maxA] of [['quickie',480,128],['teaser',1000,256]]){
  test(bank+' accepts exact limits and rejects invalid fields or repeated normalised answers',()=>{
    const variants=Array.from({length:20},(_,n)=>String(n).padStart(maxA,'v'));
    const max=clean({question:'Q'.repeat(maxQ),answer:'A'.repeat(maxA),variants,hint:'h'.repeat(1000),category:'T'.repeat(60)});
    assert.equal(validate(max,bank),'');
    for(const changes of [
      {question:'Q'.repeat(maxQ+1)}, {question:'\u0001x'}, {answer:'A'.repeat(maxA+1)},
      {answer:'/help'}, {answer:'a\nb'}, {hint:'h'.repeat(1001)}, {category:'T'.repeat(61)},
      {category:'a\nb'}, {variants:[...variants,'extra']}, {variants:['A'.repeat(maxA+1)]},
      {variants:['THREE']}, {variants:['New   Answer','Ｎew answer']}, {variants:['/start']},
      {stage:'published'}, {difficulty:'intermediate'}
    ]) assert.ok(validate(clean(changes),bank),Object.keys(changes).join(','));
  });
}

test('CSV preserves delimiters, punctuation, emoji and alternatives without sharing internal fields',()=>{
  const source=clean({question:'What is "A, B" or C?\n🎈',hint:'First | second',variants:['One / two','Three, four','A;B','Say "hi"']});
  const file=csv([source]);
  assert.ok(file.startsWith('\ufeff'));
  assert.ok(!file.includes(original.id));
  assert.ok(!file.includes('"approved"'));
  assert.deepEqual(parseRows(file)[0].row,draft(source));
});

test('spreadsheet exports neutralise formula prefixes in every text column',()=>{
  for(const sign of ['=','+','-','@']){
    const value=sign+'COMMAND(1)';
    const [entry]=parseRows(csv([clean({question:value,answer:value,hint:value,category:'  '+value,variants:[value]})]));
    for(const field of ['question','answer','hint','category'])assert.equal(entry.row[field],"'"+value);
    // Variants are JSON inside one cell. Its first character is always an opening bracket.
    assert.deepEqual(entry.row.variants,[value]);
  }
});
