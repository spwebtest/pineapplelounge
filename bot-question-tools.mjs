// Client-side checks provide a preview only. The owner services validate the
// whole change against the latest bank again before committing it.
export const banks={teaser:'Morning Glory',quickie:'Scotty’s Quickie',content:'Saved Content'};
export const limits={teaser:{question:1000,answer:256},quickie:{question:480,answer:128}};
export const levels=['easy','medium','hard'];
export const statuses=['draft','approved','archived'];
export const uses=['unused','scheduled','used','cancelled'];
export const normal=s=>String(s??'').normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase();
const signature=(s,bank)=>{
 const t=normal(s);
 // Different emoji clues can share all their words.
 return bank==='quickie'?t.replace(/[\s\p{P}\uFE0F]/gu,''):t.replace(/[^\p{L}\p{N}]/gu,'');
};
const string=v=>typeof v==='string'?v.trim():'';
const safe=(v,n)=>v&&v.length<=n&&!/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u.test(v);
export function item(row){
 const {id,revision,question,answer,variants,hint,difficulty,category,engines,stage}=row;
 return {id:id||'',revision:revision||0,question:string(question),answer:string(answer),
  variants:(variants||[]).map(string).filter(Boolean),hint:string(hint),category:string(category),
  difficulty:string(difficulty).toLowerCase(),engines:engines||[],stage:stage||'draft'};
}
export function draft(row){
 return item({...row,id:'',revision:0,engines:[],stage:'draft',category:string(row.category)||'General'});
}
export function contentItem(row,bank){
 const {id,question,answer,variants,hint,category,difficulty}=item(row);
 return {id:String(id),bank,question,answer,variants,hint,category,difficulty};
}
export function validate(row,bank){
 const l=limits[bank];
 if(!l||!statuses.includes(row.stage))return 'Select a bank and status.';
 if(!safe(row.category,60)||/[\t\r\n]/.test(row.category))return 'Use a category of 1–60 characters on one line.';
 if(!levels.includes(row.difficulty))return 'Choose Easy, Medium or Hard.';
 if(!row.question)return 'Add a question.';
 if(!row.answer)return 'Add an answer.';
 if(!safe(row.question,l.question)||!signature(row.question,bank))return 'Enter a question of up to '+l.question+' characters.';
 if(!safe(row.answer,l.answer)||/[\t\r\n]/.test(row.answer)||normal(row.answer).startsWith('/')||normal(row.answer).length>l.answer)
  return 'Use one answer of up to '+l.answer+' characters without a leading slash.';
 if(bank==='quickie'&&[row.answer,...row.variants].some(v=>!/[^\s"'“”‘’!?,.…]/u.test(v)))return 'Use an answer and alternatives that contain more than punctuation.';
 if(bank==='teaser'&&/[\t\r\n]/.test(row.hint))return 'Keep Morning Glory hints on a single line.';
 if(row.hint&&!safe(row.hint,1000))return 'Hints can contain up to 1,000 characters.';
 if(row.variants.length>20||row.variants.some(v=>!safe(v,l.answer)||/[\t\r\n]/.test(v)||normal(v).startsWith('/')||normal(v).length>l.answer))
  return 'Use up to 20 alternatives, each up to '+l.answer+' characters without a leading slash.';
 if(new Set([row.answer,...row.variants].map(normal)).size!==1+row.variants.length)
  return 'Remove repeated answers from this question.';
 return '';
}
export function duplicate(row,others,bank) {
 const key=signature(row.question,bank);
 return others.find(x=>x.id!==row.id&&key===signature(x.question,bank));
}
const aliases={difficulty:'difficulty',level:'difficulty',question:'question',prompt:'question',answer:'answer',solution:'answer',
 hint:'hint',clue:'hint',category:'category',topic:'category',otheracceptedanswers:'variants',alternatives:'variants',
 acceptedanswers:'variants',alternativeanswers:'variants',variants:'variants',aliases:'variants'};
const standard=['difficulty','question','answer','hint','variants','category'];
const label=name=>aliases[normal(name).replace(/[^a-z]/g,'')]||'';
export const example='Difficulty | Question | Answer | Hint | Other accepted answers | Category\nEasy | What has hands and a face but no arms? | Clock | It tells the time | A clock / Watch | Riddles';
function splitTable(text,sep){
 const rows=[];
 let fields=[],value='',quoted=false,finish=false,line=1,start=1;
 const add=()=>{fields.push(value.trim());finish=false;value='';};
 const emit=()=>{add();if(fields.some(Boolean))rows.push({line:start,fields});fields=[];start=line+1;};
 for(let i=0;i<text.length;i++){
  const ch=text[i];
  if(quoted){
   if(ch==='"'&&text[i+1]==='"'){value+='"';i++;}
   else if(ch==='"'){quoted=false;finish=true;}
   else {value+=ch;if(ch==='\n')line++;}
  }else if(ch===sep)add();
  else if(ch==='\n'){emit();line++;}
  else if(finish&&!/\s/.test(ch))throw Error('Unexpected text after a quote on line '+line+'.');
  else if(ch==='"'&&!value.trim()&&!finish){quoted=true;value='';}
  else value+=ch;
  if(fields.length>12||rows.length>102)throw Error('Check the columns and keep each batch to 100 questions.');
 }
 if(quoted)throw Error('An opening quote on line '+start+' needs a closing quote.');
 emit();return rows;
}
export function parseRows(input,defaults={}){
 if(typeof input!=='string'||input.length>1000000)throw Error('Choose a UTF-8 text file under 1 MB.');
 const text=input.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
 if(!text.trim())throw Error('Paste your questions or choose a file first.');
 if(text.includes('\0')||text.includes('\uFFFD'))throw Error('Use a UTF-8 CSV, TSV or text file.');
 const head=text.split('\n').find(l=>l.trim());
 const sep=head.includes('\t')?'\t':head.includes('|')?'|':head.includes(';')&&!head.includes(',')?';':',';
 const rows=splitTable(text,sep);
 if(!rows.length)throw Error('No questions found.');
 let columns=standard,headers=false;
 const names=rows[0].fields.map(label);
 if(names.includes('question')&&names.includes('answer')){
  if(names.some(x=>!x)||new Set(names).size!==names.length)throw Error('The header has an unknown or repeated column. Use the template headings.');
  columns=names;headers=true;rows.shift();
 }
 if(!rows.length||rows.length>100)throw Error('Add between 1 and 100 questions in a batch.');
 return rows.map(({fields,line})=>{
  const hasLevel=levels.includes(normal(fields[0]));
  const order=!headers&&!hasLevel&&fields.length===2?['question','answer']:columns;
  const x={};
  for(let i=0;i<Math.min(fields.length,order.length);i++)x[order[i]]=fields[i];
  const question=x.question||'';
  let error=fields.length>order.length||fields.length<2?'Check the column count. Quote any field containing the separator.':'';
  let variants=[];
  if(x.variants){
   if(x.variants.startsWith('[')){
    try{variants=JSON.parse(x.variants);if(!Array.isArray(variants)||!variants.every(v=>typeof v==='string'))throw Error();}
    catch{variants=[];error='Check the alternative answers.';}
   }else variants=x.variants.split(/\s+\/\s+|;|\n/);
  }
  return {line,error,row:draft({...x,question,variants,difficulty:x.difficulty||defaults.difficulty||'medium',
   category:x.category||defaults.category||'General'})};
 });
}
export function checkRows(entries,bank,existing) {
 if(!limits[bank]||!entries.length||entries.length>100)throw Error('Select 1–100 questions for one bank.');
 const known=new Map(existing.map(row=>[signature(row.question,bank),row]));
 const seen=new Map();
 return entries.map(({line,row,error})=>{
  const key=signature(row.question,bank),other=known.get(key);
  const issue=error||validate(row,bank)||(other?'Already in '+banks[bank]+' ('+other.stage+').':
    seen.has(key)?'Repeated from line '+seen.get(key)+'.':'');
  if(!issue)seen.set(key,line);
  return {line,row,issue};
 });
}
// Spreadsheet-safe export. Escape leading formula characters and quote
// every field, including alternatives with commas, slashes or newlines.
export function csv(rows){
 const quote=value=>{
  let s=String(value??'');
  if(/^\s*[=+@-]/.test(s))s="'"+s;
  return '"'+s.replaceAll('"','""')+'"';
 };
 const all=[['Difficulty','Question','Answer','Hint','Other accepted answers','Category'],
  ...rows.map(r=>[r.difficulty,r.question,r.answer,r.hint,r.variants?.length?JSON.stringify(r.variants):'',r.category])];
 return '\uFEFF'+all.map(r=>r.map(quote).join(',')).join('\r\n')+'\r\n';
}
