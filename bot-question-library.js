import {questionRequest} from './bot-calendar-session.js?v=questions1';
import {banks,limits,levels,uses,statuses,normal,item,draft,contentItem,validate,duplicate,parseRows,checkRows,example,csv} from './bot-question-tools.mjs?v=2';
import {engines,questionKey,contentUrl,openQuestionHost,quizData} from './question-engines.mjs?v=1';

const $=id=>document.getElementById(id);
const node=(tag,text='',cls='')=>{
 const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;
};
function button(text,run,cls='secondary'){
 const n=node('button',text,cls);n.type='button';n.onclick=run;return n;
}
function link(text,href){
 const n=node('a',text);n.href=href;return n;
}
const cap=s=>s.charAt(0).toUpperCase()+s.slice(1);
const words={used:'Played',scheduled:'Scheduled',unused:'Unused',cancelled:'Cancelled',approved:'Approved',draft:'Draft',archived:'Archived'};
const title=v=>words[v]||cap(v);
const engineMap=new Map(engines.map(e=>[e.id,e.name]));
const ordered=engines.map(e=>[e.id,e.name]).sort((a,b)=>a[1].localeCompare(b[1],'en'));
const params=new URLSearchParams(location.search);
let bank=Object.hasOwn(banks,params.get('bank'))?params.get('bank'):params.has('engine')?'content':'teaser';
const pageSize=24;
const quantity=(n,noun)=>n+' '+noun+(n===1?'':'s');
const latestBatches=new Map(); // Keep just the IDs of this tab’s last addition per bank.
let db={},links=new Map(),chosen=new Set(),visible=[],page=0,busy=false,stale=false,version=0,submitFn,returnFn;
let firstEngine=engineMap.has(params.get('engine'))?params.get('engine'):'';
const own=()=>bank!=='content';
const ids=['search','difficulty','category','usage','stage','engine','sort'];
const list=()=>db[bank]||[];
const selected=()=>list().filter(r=>chosen.has(r.id));
const ready=r=>r.stage==='approved'&&r.usage==='unused';
const enginesFor=r=>links.get(questionKey(r))||[];
function options(control,items,placeholder=null,prefer=''){
 control.replaceChildren();
 if(placeholder!==null)control.add(new Option(placeholder,''));
 for(const choice of items){
  const [id,label]=Array.isArray(choice)?choice:[choice,title(choice)];
  control.add(new Option(label,id));
 }
 if(Array.from(control.options).some(o=>o.value===prefer))control.value=prefer;
}
function status(text,tone=''){
 $('status').textContent=text;$('status').dataset.tone=tone;
}
function lock(on){
 busy=on;$('workspace').inert=on||stale;$('refresh').disabled=on;
 $('tool').inert=on;$('submit').disabled=on||stale;
 $('access').setAttribute('aria-busy',String(on));
}
function dismiss(){
 $('panel').close();$('fields').replaceChildren();$('problem').hidden=true;$('problem').textContent='';
 $('dialogTitle').textContent='';submitFn=returnFn=null;
}
function scrub(signin=false){
 version++;stale=false;dismiss();db={};links.clear();latestBatches.clear();$('batchOnly').checked=false;$('latest').hidden=true;visible=[];chosen.clear();page=0;
 $('workspace').hidden=true;$('login').hidden=!signin;
 for(const id of ['resultsList','stock','banks','category','resultCount','selected','bankInfo'])$(id).replaceChildren();
 $('search').value='';$('reveal').checked=false;lock(false);
 status(signin?'Sign in as owner to manage these private questions.':'Refresh to check your access.','bad');
}
const authError=e=>['denied','signin'].includes(e?.message);
function unpack(result,source){
 if(!result?.ok||!Array.isArray(result.rows))throw Error('unavailable');
 const seen=new Set();
 for(const r of result.rows){
  if(!r||typeof r.id!=='string'||!r.id||seen.has(r.id)||typeof r.question!=='string'||typeof r.answer!=='string'||
    !Array.isArray(r.variants)||!r.variants.every(x=>typeof x==='string')||!Array.isArray(r.engines)||typeof r.hint!=='string'||typeof r.category!=='string'||
    !levels.includes(r.difficulty)||!uses.includes(r.usage)||!statuses.includes(r.stage)||
    (source!=='content'&&(!Number.isSafeInteger(r.revision)||r.revision<1)))throw Error('unavailable');
  seen.add(r.id);
 }
 return result.rows;
}
function indexContent(){
 links.clear();
 for(const row of db.content||[]){
  const key=questionKey(row);
  links.set(key,[...new Set([...(links.get(key)||[]),...row.engines])]);
 }
}
async function refresh(){
 if(busy)return;
 const id=++version;lock(true);status('Checking your question banks…');
 const next={},missed=[];
 try{
  for(const key of ['quickie','teaser','content']){
   try{next[key]=unpack(await questionRequest(key,{action:'list'}),key);}
   catch(e){if(authError(e))throw e;missed.push(banks[key]);}
   if(version!==id)return;
  }
  if(!Object.keys(next).length)throw Error('unavailable');
  db=next;indexContent();stale=false;chosen.clear();$('login').hidden=true;
  $('workspace').hidden=false;
  const fallback=!db[bank];if(fallback)bank=Object.keys(db)[0];
  setBank(bank,false);
  status(missed.length?'Couldn’t load '+missed.join(' or ')+'. Refresh to retry.':'Private library · Changes here never start a game.',missed.length?'bad':'');
 }catch(e){if(id===version){scrub(authError(e));if(!authError(e))status('Couldn’t load the library. Please try again.','bad');}}
 finally{if(id===version)lock(false);}
}
function setBank(name,move=true){
 if(!db[name])return;
 bank=name;chosen.clear();page=0;
 $('banks').replaceChildren();
 for(const [key,label] of Object.entries(banks)){
  const tab=button(label,()=>setBank(key),'');
  tab.append(node('span',db[key]?String(db[key].length):'Offline'));
  tab.disabled=!db[key];tab.dataset.bank=key;tab.setAttribute('aria-pressed',String(key===bank));$('banks').append(tab);
 }
 $('bankHeading').textContent=banks[bank];
 $('bankInfo').textContent=({teaser:'Scott’s Daily Teaser · 07:00–10:00 UK · Optional hints. Scheduled includes saved dates.',quickie:'60 seconds · The bot chooses a card when a round opens. Played cards can return.',content:'Questions from Creative → Content. Copy to a bot bank as drafts or organise by engine.'})[bank];
 $('advice').textContent=bank==='teaser'?'Only approved, unused questions can be picked automatically. A saved round keeps its own wording.':
 bank==='quickie'?'Keep at least two questions approved. The category appears on the poster. Hints are for reuse in other games.':
 'Editing a copy leaves the original question unchanged. Open Saved Content to edit the original or assign it to a particular game.';
 $('createActions').hidden=!own();$('manageContent').hidden=own();
 options($('difficulty'),levels,'All levels');options($('stage'),statuses,'All statuses');
 options($('usage'),uses,'All uses');
 options($('engine'),[['none','Unassigned'],...ordered],'All engines',firstEngine);
 $('engine').disabled=!db.content;firstEngine='';
 $('sort').value='default';$('search').value='';$('reveal').checked=false;
 $('batchOnly').checked=false;$('category').value='';resetCategories();filter();
 if(move){
  const url=new URL(location.href);url.searchParams.set('bank',bank);url.searchParams.delete('engine');
  history.replaceState(null,'',url);
 }
}
function resetCategories(){
 const all=[...new Set(list().map(q=>q.category||'General'))].sort((a,b)=>a.localeCompare(b,'en'));
 options($('category'),all.map(s=>[s,s]),'All categories',$('category').value);
}
function clear(){
 $('batchOnly').checked=false;
 for(const id of ids)$(id).value=id==='sort'?'default':'';
}
function stock(){
 const stats=[
  ['all','Total',list().length],['stock','Ready & unused',list().filter(ready).length],
  ['draft','Drafts',list().filter(r=>r.stage==='draft').length],
  ['used','Played',list().filter(r=>r.usage==='used').length],
  ['scheduled','Scheduled',list().filter(r=>r.usage==='scheduled').length],
  ['archived','Archived',list().filter(r=>r.stage==='archived').length]
 ];
 const area=$('stock');area.replaceChildren();
 for(const [key,label,n] of stats){
  const b=button('',()=>{
   clear();
   if(key==='stock'){$('usage').value='unused';$('stage').value='approved';}
   else if(uses.includes(key))$('usage').value=key;
   else if(statuses.includes(key))$('stage').value=key;
   filter();
  },'');
  b.dataset.filter=key;
  const u=$('usage').value,s=$('stage').value;
  b.setAttribute('aria-pressed',String(key==='stock'?u==='unused'&&s==='approved':key==='all'?!s&&!u&&!$('batchOnly').checked:uses.includes(key)?u===key&&!s:s===key&&!u));
  b.append(node('strong',String(n)),document.createTextNode(label));area.append(b);
 }
}
function filter(reset=true){
 if(reset){page=0;chosen.clear();}
 const latest=latestBatches.get(bank);
 $('latest').hidden=!latest?.size;
 $('batchCount').textContent=latest?.size?'('+latest.size+')':'';
 const batch=$('batchOnly').checked&&latest;
 const values=Object.fromEntries(ids.map(k=>[k,$(k).value]));
 const query=normal(values.search);
 visible=list().filter(r=>{
  if(batch&&!batch.has(r.id))return false;
  const tags=enginesFor(r);
  return (!query||normal([r.category,r.question,r.answer,r.hint,...r.variants,...tags.map(x=>engineMap.get(x))].join(' ')).includes(query))
   &&(!values.difficulty||r.difficulty===values.difficulty)
   &&(!values.category||(r.category||'General')===values.category)
   &&(!values.usage||r.usage===values.usage)&&(!values.stage||r.stage===values.stage)
   &&(!values.engine||(values.engine==='none'?!tags.length:tags.includes(values.engine)));
 });
 const sort={az:(a,b)=>a.question.localeCompare(b.question,'en'),date:(a,b)=>(b.day||'').localeCompare(a.day||''),level:(a,b)=>levels.indexOf(a.difficulty)-levels.indexOf(b.difficulty)};
 if(sort[values.sort])visible.sort(sort[values.sort]);
 page=Math.max(0,Math.min(page,Math.ceil(visible.length/pageSize)-1));
 stock();paint();
}
function dateLabel(day){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day||''))return '';
 return new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeZone:'Europe/London'}).format(new Date(day+'T12:00:00Z'));
}
function paint(){
 const root=$('resultsList');root.replaceChildren();
 if(!visible.length)root.append(node('p',list().length?'No matches. Try clearing the filters.':'This bank has no questions yet.','empty'));
 for(const r of visible.slice(page*pageSize,(page+1)*pageSize)){
  const row=node('div','','question'),body=node('div'),actions=node('div','','actions');
  const tick=node('input');tick.type='checkbox';tick.checked=chosen.has(r.id);
  tick.setAttribute('aria-label','Select '+r.question.slice(0,75));tick.dataset.id=r.id;
  tick.onchange=()=>{if(tick.checked)chosen.add(r.id);else chosen.delete(r.id);selection();};
  const tags=node('div','','pills');
  for(const [name,cls] of [[r.category||'General',''],[title(r.difficulty),''],[title(r.stage),r.stage],
     [[title(r.usage),dateLabel(r.day)].filter(Boolean).join(' · '),r.usage],
     ...enginesFor(r).map(e=>[engineMap.get(e)||e,'engine'])])tags.append(node('span',name,'pill '+cls));
  const details=node('details');details.open=$('reveal').checked;
  details.append(node('summary','Answer and hint'));const box=node('div','','info');
  for(const [key,value] of [['Answer',r.answer],['Also accepted',r.variants.join(' · ')],['Hint',r.hint]]){
   if(!value)continue;
   const line=node('div');line.append(node('b',key+'  '),document.createTextNode(value));box.append(line);
  }
  if(bank==='teaser'&&ready(r))box.append(link('Use in morning planner →','bot-teaser-week.html?question='+encodeURIComponent(r.id)));
  if(db.content&&enginesFor(r).length)box.append(link('View in Content →',contentUrl(enginesFor(r)[0])));
  details.append(box);body.append(node('h3',r.question),tags,details);
  if(own())actions.append(button('Edit',()=>edit(r)));
  else actions.append(button('Copy to…',()=>copy([r])));
  if(db.content)actions.append(button('Assign',()=>assign([r]),'quiet'));
  row.append(tick,body,actions);root.append(row);
 }
 $('pager').hidden=visible.length<=pageSize;$('prev').disabled=page===0;
 $('next').disabled=(page+1)*pageSize>=visible.length;
 $('page').textContent=(page+1)+' / '+Math.ceil(visible.length/pageSize);
 $('resultCount').textContent=visible.length+' of '+quantity(list().length,'question');selection();
}
function selection(){
 const n=chosen.size;
 $('selected').textContent=n+' selected';
 $('selection').hidden=!n;
 $('all').disabled=!visible.length;
 $('all').checked=n>0&&n===visible.length;$('all').indeterminate=n>0&&n<visible.length;
 $('export').disabled=!visible.length;$('export').textContent=n?'Export selected':'Export CSV';
 $('assign').disabled=!db.content;
 for(const id of ['approve','archive','classify'])$(id).hidden=!own();
}

// Dialogs build labels and text nodes even for data originating in a paste,
// a private file, or another content editor.
const fields=$('fields');
function form(titleText,action,onSubmit,back=null){
 $('dialogTitle').textContent=titleText;fields.replaceChildren();problem('');
 $('submit').textContent=action;$('submit').disabled=stale;$('back').textContent=back?'Back':'Cancel';
 submitFn=onSubmit;returnFn=back;
 if(!$('panel').open)$('panel').showModal();
 $('panel').scrollTop=0;
}
function field(id,label,value='',kind='input',parent=fields){
 const l=node('label',label);l.htmlFor=id;
 const el=node(kind);el.id=id;el.name=id;
 if(kind==='textarea')el.rows=3;
 if(kind!=='select')el.value=value;
 l.append(el);parent.append(l);return el;
}
function choice(id,label,items,value,parent=fields,placeholder=null){
 const c=field(id,label,'','select',parent);options(c,items,placeholder,value);return c;
}
function pair(){const p=node('div','','pair');fields.append(p);return p;}
function note(text,cls='notice'){const n=node('p',text,cls);fields.append(n);return n;}
function problem(msg){
 $('problem').hidden=!msg;$('problem').textContent=msg;
 if(msg)requestAnimationFrame(()=>$('problem').scrollIntoView({block:'nearest'}));
}
function rowSummary(rows,showAnswers=false){
 const box=node('div','','review-list');
 for(const r of rows)box.append(node('div',r.question+(showAnswers?'\n'+r.answer:'')));
 fields.append(box);return box;
}
function failed(result,source){
 const msg={
  duplicate:'This question is already saved. Check archived questions too.',
  invalid:'Check the wording, answer and lengths. No changes saved.',
  conflict:'Changed elsewhere. Copy any unsaved text, close and refresh before trying again.',
  locked:'This question is in use. Its saved wording or status is protected.',
  limit:source==='quickie'?'Keep at least two approved Quickies.':'Save up to 100 questions at a time.'
 };
 const error=Error((Number.isInteger(result?.row)?'Row '+result.row+' · ':'')+
  (msg[result?.error]||(source==='content'&&typeof result?.error==='string'?result.error:'Changes were rejected. Check the selection.')));
 error.confirmed=true;return error;
}
async function write(target,request,message){
 if(busy||stale)return;
 const id=version;
 lock(true);problem('');
 try{
  const r=await questionRequest(target,request);
  if(id!==version)return;
  if(r?.ok===false)throw failed(r,target);
  let added=null;
  if(target==='content'){
   if(!r?.ok||!Number.isInteger(r.skipped)||!Number.isInteger(r.added??r.removed))throw Error();
   const next=await questionRequest('content',{action:'list'});
   if(id!==version)return;
   db.content=unpack(next,'content');indexContent();
   message=(request.action==='remove'?quantity(r.removed,'assignment')+' removed.':r.added+' saved to Content.')+
    (r.skipped?' '+r.skipped+' unchanged.':'')+' No games started.';
  }else{
   const data=unpack(r,target);
   const saved=new Map(data.map(row=>[row.id,row]));
   if(request.rows.some(x=>x.id&&saved.get(x.id)?.revision!==x.revision+1))throw Error();
   const inserted=request.rows.filter(x=>!x.id);
   if(inserted.length){
    // Ignore simultaneous additions made from another tab. Match only
    // newly allocated IDs whose question and answer were in this save.
    const known=new Set(db[target].map(x=>x.id));
    const expected=new Set(inserted.map(questionKey));
    added=new Set(data.filter(x=>!known.has(x.id)&&expected.has(questionKey(x))).map(x=>x.id));
    if(added.size!==inserted.length)throw Error();
    latestBatches.set(target,added);
   }
   db[target]=data;
  }
  dismiss();chosen.clear();
  const preserve=bank===target||target==='content';
  if(preserve){
   resetCategories();
   for(const b of $('banks').children)b.querySelector('span').textContent=db[b.dataset.bank]?String(db[b.dataset.bank].length):'Offline';
  }else setBank(target);
  if(added){
   clear();$('batchOnly').checked=true;message+=' Showing the latest batch only.';
  }
  filter(Boolean(added));
  if(!visible.length&&list().length)message+=' Clear the filters to see other questions.';
  status(message,'good');
  $('access').scrollIntoView({block:'nearest'});
 }catch(e){
  if(id!==version)return;
  if(authError(e))return scrub(true);
  if(e.confirmed){problem(e.message);return;}
  if(['conflict','invalid','duplicate'].includes(e.message)){problem(failed({error:e.message},target).message);return;}
  stale=true;problem('Couldn’t confirm the save. Keep a copy of your changes and refresh before retrying.');
  status('Save unconfirmed. Close the dialog and refresh.','bad');
 }finally{if(id===version)lock(false);}
}
function save(target,rows,msg){
 if(!rows.length||rows.length>100)return problem('Choose between 1 and 100 questions.');
 if(target==='quickie'){
  const changes=new Map(rows.filter(r=>r.id).map(r=>[r.id,r.stage]));
  const n=db.quickie.filter(r=>(changes.get(r.id)||r.stage)==='approved').length+rows.filter(r=>!r.id&&r.stage==='approved').length;
  if(n<2)return problem('Keep at least two approved Quickies so the bot can choose a card.');
 }
 return write(target,{action:'save',rows:rows.map(item)},msg);
}
function edit(source){
 const row=source||draft({difficulty:'medium',category:'General'});
 const fixed=source&&row.usage!=='unused',active=row.usage==='scheduled';
 const l=limits[bank];
 form((source?'Edit question':'New question')+' · '+banks[bank],source?'Save changes':'Save question',()=>{
  const next=item({...row,question:question.value,answer:answer.value,variants:variants.value.split('\n'),hint:hint.value,category:category.value,
    difficulty:level.value,stage:stage.value});
  const issue=validate(next,bank);
  if(issue)return problem(issue);
  const repeated=duplicate(next,list(),bank);
  if(repeated)return problem('This question already exists ('+repeated.stage+'). Edit or restore it instead.');
  return save(bank,[next],'Question saved · '+title(next.stage)+'.');
 });
 if(fixed)note(active?'This question is reserved. The current round is protected.':'The original wording and answers are kept with the round history.','warning');
 const top=pair(),level=choice('level','Difficulty',levels,row.difficulty,top);
 const category=field('topic','Category',row.category,'input',top);category.maxLength=60;
 const suggestions=node('datalist');suggestions.id='categories';
 for(const name of new Set(list().map(x=>x.category)))suggestions.append(new Option(name,name));
 fields.append(suggestions);category.setAttribute('list',suggestions.id);
 const question=field('prompt','Question',row.question,'textarea');question.maxLength=l.question;
 const answer=field('answer','Answer',row.answer);answer.maxLength=l.answer;
 const variants=field('variants','Other accepted answers · one per line',row.variants.join('\n'),'textarea');variants.rows=2;
 const hint=field('hint',bank==='quickie'?'Optional hint · for reuse only':'Optional hint',row.hint,bank==='quickie'?'textarea':'input');hint.maxLength=1000;hint.rows=2;
 const stage=choice('newStage','Status',source?statuses:['draft','approved'],row.stage);
 question.disabled=answer.disabled=variants.disabled=Boolean(fixed);
 hint.disabled=Boolean(fixed&&bank==='teaser');
 category.disabled=active&&bank==='quickie';level.disabled=active&&bank==='teaser';stage.disabled=active;
 note('Approved questions can be picked for future games. Archiving removes them from selection and keeps a restorable copy.');
 if(source&&enginesFor(source).length)note('This question also has a saved Content copy. Editing the wording here leaves that copy and its assignments unchanged.');
 (question.disabled?$('close'):question).focus();
}
function bulk(state={}){
 form('Bulk add · '+banks[bank],'Preview batch',()=>{
  const state={raw:input.value,category:category.value,difficulty:level.value};
  try{preview(parseRows(input.value,state),bank,()=>bulk(state));}catch(e){problem(e.message);}
 });
 note('Paste up to 100 questions or choose a CSV, TSV or text file. Each question gets its own row.');
 const help=node('details');help.open=!state.raw;help.append(node('summary','Format and example'),node('pre',example),
   node('small','Use a header for reordered columns. Two columns for question and answer also work. Separate alternatives with space / space. Quote fields containing a comma in CSV.'));
 const buttons=node('div','','actions');
 buttons.append(button('Download CSV template',()=>download('question-template.csv',csv([]),'text/csv')));
 help.append(buttons);fields.append(help);
 const file=field('importFile','Choose a file');file.type='file';file.accept='.csv,.tsv,.txt';
 const input=field('paste','Paste questions',state.raw||'','textarea');input.rows=6;input.placeholder='Question | Answer';
 const section=pair(),level=choice('defaultLevel','Default difficulty',levels,state.difficulty||'medium',section);
 const category=field('defaultCategory','Default category',state.category||'General','input',section);category.maxLength=60;
 file.onchange=async()=>{
  const f=file.files[0];if(!f)return;
  if(f.size>1000000||!/\.(csv|tsv|txt)$/i.test(f.name))return problem('Choose a .csv, .tsv or .txt file under 1 MB.');
  if(input.value.trim()&&!confirm('Replace the pasted text with the contents of this file?')){file.value='';return;}
  $('submit').disabled=true;
  try{const text=await f.text();if(file.isConnected&&file.files[0]===f){input.value=text;problem('');}}
  catch{if(file.isConnected)problem('Couldn’t read that file. Paste the questions instead.');}
  finally{if(file.isConnected&&!busy)$('submit').disabled=stale;}
 };
}
function preview(entries,target,back){
 const rows=checkRows(entries,target,db[target]);
 const accepted=rows.filter(r=>!r.issue).map(r=>r.row),skipped=rows.length-accepted.length;
 form('Review · '+banks[target],'Save '+quantity(accepted.length,'draft'),()=>save(target,accepted,
  quantity(accepted.length,'draft')+' saved to '+banks[target]+'. '+(skipped?skipped+' skipped. ':'')+'Review before approving.'),back);
 note(accepted.length+' valid · '+skipped+' skipped. Only valid questions will be saved. Nothing will be scheduled.',skipped?'warning':'notice');
 const review=node('div','','review-list');
 for(const {line,row,issue} of rows){
  const el=node('div','',''+(issue?'issue':''));
  el.append(node('b','Line '+line+' · '+(issue||title(row.difficulty)+' · '+row.category)),node('div',row.question||'Missing question'));
  if(!issue)el.append(node('small',[row.answer,...row.variants].join(' / ')+(row.hint?' · Hint — '+row.hint:'')));
  review.append(el);
 }
 fields.append(review);$('submit').disabled=!accepted.length;
}
function download(name,content,type){
 const url=URL.createObjectURL(new Blob([content],{type:type+';charset=utf-8'}));
 const a=link(name,url);a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
function copy(rows){
 const available=Object.keys(banks).filter(x=>x!==bank&&db[x]);
 if(!available.length)return status('Refresh to load another bank first.','bad');
 form('Copy '+quantity(rows.length,'question'),'Review copies',()=>{
  if(to.value==='content')return assign(rows,true);
  preview(rows.map((v,i)=>({row:draft(v),line:i+1})),to.value,()=>copy(rows));
 });
 const to=choice('to','Destination',available.map(k=>[k,banks[k]]),available[0]);
 note('Copies start as drafts. Existing questions are kept and duplicates are skipped. The original questions, bookings and game history stay in place.');
 rowSummary(rows);
}

function assign(rows,onlyCopy=false){
 if(!db.content)return status('Refresh to reconnect to Saved Content.','bad');
 let pick,mode;
 form(onlyCopy?'Copy to Saved Content':'Assign to a game engine',onlyCopy?'Save to Content':'Assign',()=>{
  const engine=onlyCopy?'unassigned-content':pick.value;
  const action=onlyCopy?'assign':mode.value;
  if(!engine)return problem('Choose a game engine.');
  return write('content',{action,engine,rows:rows.map(r=>contentItem(r,bank))},'');
 },onlyCopy?()=>copy(rows):null);
 if(!onlyCopy){
  pick=choice('pickEngine','Game engine',ordered,$('engine').value!=='none'&&$('engine').value||'quiz');
  mode=choice('changeEngine','Action',[['assign','Assign'],['remove','Remove assignment']],'assign');
  const help=note('');
  function describe(){
   const remove=mode.value==='remove';
   $('submit').textContent=remove?'Remove assignment':'Assign';
   help.textContent=remove?'This only removes the engine label in Saved Content. All questions and games stay in place.':
    'This adds an engine label in Saved Content. Matching questions are reused and new copies start as drafts. '+
    (['quiz','puzzle'].includes(pick.value)?'To load questions into setup, choose Use in host.':'Finish setting up the format in the game’s own builder.');
  }
  mode.onchange=pick.onchange=describe;describe();
 }else note('Matches are skipped. New questions go into Creative → Content as drafts, with no game assigned.');
 rowSummary(rows);
}
function host(rows){
 form('Use in host','Open setup',()=>openQuestionHost(pick.value,rows));
 const pick=choice('hostEngine','Open with',[['quiz','Quiz · up to 100'],['puzzle','Pineapple Puzzles · up to 8']],$('engine').value==='puzzle'?'puzzle':'quiz');
 note('Opens setup in this tab with the questions and main answers in library order. Review them there before playing. No Telegram posts or changes to Saved Content.');
 fields.append(button('Download Quiz file',()=>download('question-library-quiz.json',JSON.stringify(quizData(rows),null,2),'application/json')));
 rowSummary(rows,true);
}
function stageChange(rows,stage){
 const archive=stage==='archived',eligible=rows.filter(r=>r.usage!=='scheduled'&&r.stage!==stage);
 const action=archive?'Archive':'Approve';
 form(action+' '+quantity(eligible.length,'question'),action+' '+eligible.length,()=>save(bank,eligible.map(r=>({...r,stage})),
  eligible.length+(archive?' archived. Use Edit to restore as a draft.':' approved.')));
 note(archive?'Archived questions are kept for reference and left out of future picks. You can restore them later.':
  'Approved questions become eligible for future picks under the bank’s usual rules. Existing rounds stay in place.');
 if(eligible.length<rows.length)note((rows.length-eligible.length)+' skipped because they are scheduled or already '+title(stage).toLowerCase()+'.','warning');
 rowSummary(eligible,!archive);
 $('submit').disabled=!eligible.length;
}
function classify(rows){
 const eligible=rows.filter(r=>r.usage!=='scheduled');
 form('Edit batch','Save changes',()=>{
  const cat=category.value.trim();
  const next=eligible.map(r=>({...r,category:cat||r.category,difficulty:level.value||r.difficulty})).filter((r,i)=>
   r.category!==eligible[i].category||r.difficulty!==eligible[i].difficulty);
  if(!next.length)return problem('Choose a new category or difficulty.');
  for(const row of next){const issue=validate(row,bank);if(issue)return problem(issue);}
  return save(bank,next,quantity(next.length,'question')+' updated.');
 });
 const level=choice('batchLevel','Difficulty',levels,'',fields,'Keep current levels');
 const category=field('batchCategory','Category');category.placeholder='Keep current categories';category.maxLength=60;
 if(bank==='quickie')note('The category appears on the Quickie poster.');
 if(eligible.length<rows.length)note(quantity(rows.length-eligible.length,'scheduled question')+' will stay unchanged.','warning');
 rowSummary(eligible);$('submit').disabled=!eligible.length;
}
async function buildGame(rows){
 if(rows.some(x=>x.stage==='archived')){$('selected').textContent='Restore or deselect archived questions before creating a game.';return;}
 const source=bank;
 try{
  const {startBuilder}=await import('./mixed-game-kit.mjs?v=1');
  if(source===bank&&!$('workspace').hidden)startBuilder(rows.map(row=>({id:row.id,bank:source})));
 }catch(e){status(e.message,'bad');$('access').scrollIntoView({block:'nearest'});}
}
const actions={buildGame,assign,copy,approve:r=>stageChange(r,'approved'),archive:r=>stageChange(r,'archived'),classify,host};
for(const [id,fn] of Object.entries(actions))$(id).onclick=()=>{
 const rows=selected();if(!rows.length||busy||stale)return;
 if(rows.length>100){
  $('selected').textContent=rows.length+' selected · Choose up to 100 for this action. You can export them all.';
  return;
 }
 fn(rows);
};
$('create').onclick=()=>edit();
$('bulk').onclick=()=>bulk();
$('export').onclick=()=>{
 const rows=chosen.size?selected():visible;
 if(rows.length&&confirm('This CSV includes private answers and hints for '+quantity(rows.length,'question')+'. Download it?'))
  download(bank+'-questions.csv',csv(rows),'text/csv');
};
$('all').onchange=()=>{chosen=new Set($('all').checked?visible.map(r=>r.id):[]);paint();};
$('deselect').onclick=()=>{chosen.clear();paint();};
$('reveal').onchange=()=>{for(const d of $('resultsList').querySelectorAll('details'))d.open=$('reveal').checked;};
$('batchOnly').onchange=()=>filter();
$('clear').onclick=()=>{clear();filter();};
for(const id of ids)$(id)[id==='search'?'oninput':'onchange']=()=>filter();
for(const [id,step] of [['prev',-1],['next',1]])$(id).onclick=()=>{
 page+=step;paint();$('results').scrollIntoView({block:'start'});
};
$('tool').onsubmit=async e=>{
 e.preventDefault();
 if(busy||stale||$('submit').disabled||!submitFn)return;
 try{problem('');await submitFn();}catch(error){problem(error.message||'Check these questions and try again.');}
};
$('back').onclick=()=>{if(!busy){if(returnFn&&!stale)returnFn();else dismiss();}};
$('close').onclick=()=>{if(!busy)dismiss();};
$('panel').oncancel=e=>{e.preventDefault();if(!busy)dismiss();};
$('refresh').onclick=refresh;
addEventListener('storage',e=>{
 if(e.key===null||(e.key==='pineapple.community.auth.v1'&&!e.newValue))scrub(true);
});
addEventListener('pagehide',()=>scrub());
addEventListener('pageshow',e=>{if(e.persisted)refresh();});
refresh();
