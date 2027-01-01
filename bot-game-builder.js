import {mixedLibrary,mixedRunner,questionRequest} from './bot-calendar-session.js?v=mixed1';
import {formats,presets,builtIn,empty,fresh,changeFormat,applyTemplate,insertQuestions,payload,
 check,roundIssue,move,duration,handoffKey} from './mixed-game-kit.mjs?v=1';
import {openMixedHost} from './mixed-host.mjs?v=1';

const $=id=>document.getElementById(id);
const el=(tag,text='',cls='')=>{
 const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n;
};
function btn(text,onclick,cls='soft'){
 const b=el('button',text,cls);b.type='button';b.onclick=onclick;return b;
}
function label(name,n,cls='block'){
 const l=el('label',name,cls);l.append(n);return l;
}
function input(id,value='',type='text'){
 const n=el('input');n.id=id;n.type=type;n.autocomplete='off';n.value=value;
 if(type==='number')n.inputMode='numeric';return n;
}
function options(control,entries,value=''){
 control.replaceChildren();for(const [k,v] of entries)control.add(new Option(v,k));
 if([...control.options].some(o=>o.value===value))control.value=value;
}
function select(id,entries,value=''){
 const n=el('select');n.id=id;options(n,entries,value);return n;
}
const bankNames={teaser:'Morning Glory',quickie:'Scotty’s Quickie',content:'Saved Content',polls:'Saved polls'};
const qty=(n,noun)=>n+' '+noun+(n===1?'':'s');
const norm=t=>String(t??'').trim().replace(/\s+/gu,' ').toLowerCase();
const summary=rounds=>{
 const count=rounds.filter(r=>r.type!=='open').length;
 return qty(rounds.length,'round')+' · '+qty(count,'poll')+' · '+duration(rounds)+' play time';
};
const sheet=$('sheet'),body=$('sheetBody');
let game=fresh(),index=0,saved=[],dirty=false,epoch=0,busy=false,submitJob,closeHost,runStatus=null,statusTimer=null,dragFrom=-1;
const current=()=>game.rounds[index];
const list=kind=>saved.filter(s=>s.kind===kind&&!s.archived);
const validResponse=r=>r?.ok===true&&Array.isArray(r.rows);
function message(t,tone='',jump=false){
 $('feedback').textContent=t;$('feedback').dataset.tone=tone;
 if(jump)$('gate').scrollIntoView({block:'nearest'});
}
function hide(){
 sheet.close();body.replaceChildren();$('sheetTitle').textContent='';submitJob=null;problem('');
}
function problem(t){
 $('sheetError').textContent=t;$('sheetError').hidden=!t;
 if(t)$('sheetError').scrollIntoView({block:'nearest'});
}
function modal(title,caption,job){
 submitJob=job;body.replaceChildren();problem('');
 $('sheetTitle').textContent=title;$('submit').hidden=!caption;$('submit').textContent=caption||'Continue';
 $('submit').disabled=false;$('cancel').textContent=caption?'Cancel':'Close';
 if(!sheet.open)sheet.showModal();sheet.scrollTop=0;
}
function lock(on){
 busy=on;$('reload').disabled=on;$('work').inert=on;$('sheetForm').inert=on;
 $('gate').setAttribute('aria-busy',String(on));
}
function scrub(signin){
 epoch++;clearTimeout(statusTimer);runStatus=null;
 closeHost?.();closeHost=null;hide();dirty=false;saved=[];game=fresh();index=0;
 $('work').hidden=true;$('live').hidden=true;$('signIn').hidden=!signin;
 for(const id of ['lineItems','answerArea','myPresets','presetGrid','liveTitle','liveInfo','summary','issue','state'])$(id).replaceChildren();
 for(const id of ['question','title','seconds'])$(id).value='';
 lock(false);message(signin?'Sign in as owner to manage your games.':'Refresh to load your games.',signin?'bad':'');
}
function auth(e){return e?.message==='denied'||e?.message==='signin';}
function errorText(r){
 const reason={
  invalid:'Check the game name, question text, timers and choices.',
  conflict:'This has changed since you opened it. Save a copy or refresh to see the latest version.',
  unavailable:'This item is no longer available. Refresh the list.',
  blocked:'Games Test is paused, busy or unavailable for this time slot. Check the Bot Hub before trying again.',
  busy:'Another game is active. Check its status first.'
 }[r?.error]||'The action could not be confirmed. Check the latest status before trying again.';
 return (Number.isInteger(r?.row)?'Round '+r.row+' · ':'')+reason;
}
function fail(text){
 if(sheet.open)problem(text);else message(text,'bad',true);
}
async function task(work,uncertain='Couldn’t load this. Please try again.'){
 if(busy)return;
 const stamp=epoch;lock(true);
 try{await work(()=>epoch===stamp);}
 catch(e){
  if(stamp!==epoch)return;
  if(auth(e))scrub(true);
  else fail(uncertain);
 }finally{if(stamp===epoch)lock(false);}
}
$('sheetForm').onsubmit=e=>{e.preventDefault();if(!busy&&!$('submit').disabled&&submitJob)submitJob();};
$('x').onclick=$('cancel').onclick=()=>{if(!busy)hide();};
sheet.oncancel=e=>{e.preventDefault();if(!busy)hide();};
function applyGame(next,edited=false,pos=0){
 game=next;dirty=edited;index=Math.max(0,Math.min(pos,game.rounds.length-1));dragFrom=-1;
 $('title').value=game.title;$('mode').value=game.mode;
 render();
}
function mark(){
 dirty=true;state();
}
function state(){
 $('state').textContent=dirty?'Unsaved changes':game.id?'Saved':'New game';
 $('saveAs').hidden=!game.id;
 $('play').textContent=game.mode==='bot'?'Review Test launch':'Host game';
 $('modeHint').textContent=game.mode==='bot'?
  'Pineapple Games Test only. The bot posts timed questions and named polls, then reveals the answers. Saving never starts a game.':
  'You control the timer, answer reveals and scoring. Preview and manual hosting never post to Telegram.';
 $('modeHint').classList.toggle('testOnly',game.mode==='bot');
 const none=!game.rounds.length;
 for(const id of ['save','saveTemplate','previewGame','play','assignGame'])$(id).disabled=none;
 $('welcome').hidden=!none;$('gameBody').hidden=none;
 $('add').disabled=$('copyRound').disabled=game.rounds.length>=100;
 $('saved').textContent='Saved games'+(list('game').length?' ('+list('game').length+')':'');
}
function confirmReplace(){return !dirty||confirm('Discard your unsaved changes and open a different game?');}
function selectRound(i,scroll=true){
 index=Math.max(0,Math.min(i,game.rounds.length-1));render();
 if(scroll&&innerWidth<=790)$('roundEditor').scrollIntoView({block:'start'});
}
function reorder(from,to){
 if(!game.rounds[from]||!game.rounds[to]||from===to)return;
 game.rounds=move(game.rounds,from,to);mark();selectRound(to,false);
}
function updateLine(i){
 const r=game.rounds[i],line=$('lineItems').children[i];if(!line||!r)return;
 const issue=roundIssue(r,game.mode),name=r.question.trim()||'Add a question';
 const span=el('span');span.append(el('span',name,'lineText'),el('em',formats[r.type]+' · '+(r.seconds||0)+'s'));
 line.replaceChildren(el('b',i+1),span);
 if(issue)line.append(el('span','Edit','incomplete'));
 line.setAttribute('aria-label','Round '+(i+1)+' · '+name+(issue?' · Needs editing':''));
 line.title=issue||name;
}
function lineup(){
 const list=$('lineItems');
 list.replaceChildren();$('summary').textContent=summary(game.rounds);
 game.rounds.forEach((r,i)=>{
  const line=btn('',()=>selectRound(i),'roundLine');
  line.setAttribute('aria-current',String(i===index));line.draggable=true;
  line.ondragstart=e=>{dragFrom=i;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',String(i+1));};
  line.ondragover=e=>{if(dragFrom>=0){e.preventDefault();line.classList.add('drop');}};
  line.ondragleave=()=>line.classList.remove('drop');
  line.ondragend=()=>{dragFrom=-1;for(const n of list.children)n.classList.remove('drop');};
  line.ondrop=e=>{e.preventDefault();const from=dragFrom;dragFrom=-1;line.classList.remove('drop');reorder(from,i);};
  list.append(line);updateLine(i);
 });
 const line=list.children[index];
 if(line){
  const dy=line.getBoundingClientRect().top-list.getBoundingClientRect().top;
  if(dy<0||dy+line.offsetHeight>list.clientHeight)list.scrollTop+=dy-10;
 }
}
function issue(){
 const r=current();$('issue').textContent=r?roundIssue(r,game.mode):'';
 updateLine(index);$('summary').textContent=summary(game.rounds);
}
function render(){
 state();lineup();showPresets();
 const r=current();$('answerArea').replaceChildren();$('question').value='';
 if(!r)return;
 $('roundNumber').textContent='Round '+(index+1)+' of '+game.rounds.length;
 $('up').disabled=$('prev').disabled=index===0;
 $('down').disabled=$('next').disabled=index===game.rounds.length-1;
 $('seconds').value=r.seconds||'';$('format').value=r.type;
 $('question').value=r.question;$('question').placeholder=r.type==='true-false'?'Write a statement to judge true or false.':'What would you like to ask?';
 answers();issue();
}
$('title').oninput=()=>{game.title=$('title').value;mark();};
$('mode').onchange=()=>{game.mode=$('mode').value;mark();lineup();issue();};
$('question').oninput=()=>{current().question=$('question').value;mark();issue();};
$('seconds').oninput=()=>{current().seconds=Number($('seconds').value);mark();issue();};
$('format').onchange=()=>{game.rounds[index]=changeFormat(current(),$('format').value);mark();render();};
$('up').onclick=()=>reorder(index,index-1);$('down').onclick=()=>reorder(index,index+1);
$('prev').onclick=()=>selectRound(index-1);$('next').onclick=()=>selectRound(index+1);
$('newGame').onclick=()=>{if(confirmReplace()){applyGame(fresh());message('Choose a starting point below.');}};
$('add').onclick=$('firstRound').onclick=()=>{
 if(game.rounds.length>=100)return;
 game.rounds.push(empty());mark();selectRound(game.rounds.length-1);$('question').focus();
};
$('copyRound').onclick=()=>{
 if(game.rounds.length>=100)return;
 game.rounds.splice(index+1,0,structuredClone(current()));mark();selectRound(index+1);
};
$('remove').onclick=()=>{
 if(!confirm('Remove round '+(index+1)+' from this game? Library originals will be kept.'))return;
 game.rounds.splice(index,1);mark();selectRound(index,false);
};

function answers(){
 const r=current(),box=$('answerArea');box.replaceChildren();
 if(r.type==='open'){
  const a=input('answer',r.answer);a.placeholder='Private until the reveal';
  a.oninput=()=>{r.answer=a.value;mark();issue();};
  box.append(label('Answer',a));return;
 }
 if(r.type==='true-false'){
  const truth=select('truth',[['','Choose the correct answer'],['True','True'],['False','False']],r.answer);
  truth.onchange=()=>{r.answer=truth.value;mark();issue();};
  if(r.memory?.open?.answer)box.append(el('p','Original answer · '+r.memory.open.answer,'explain'));
  box.append(label('Correct answer',truth),el('p','Check that the wording is a statement players can judge true or false.','explain'));return;
 }
 box.append(el('h3','Poll choices'),el('p','Mark the correct answer with the circle, or choose an opinion poll. Use 2–12 different choices.','explain'));
 if(r.originalAnswer)box.append(el('p','Original answer to review · '+r.originalAnswer,'explain'));
 const correct=r.answer?r.options.indexOf(r.answer):-1;
 const opinion=input('opinion','','radio');opinion.name='correct';opinion.checked=correct<0&&!r.needsChoice;
 opinion.onchange=()=>{r.needsChoice=false;r.answer='';mark();answers();issue();};
 const noAnswer=el('label','','radio');noAnswer.append(opinion,document.createTextNode('Opinion poll · no correct answer'));
 r.options.forEach((value,i)=>{
  const row=el('div','','pickLine'+(i===correct?' correct':''));
  const radio=input('correct'+i,'','radio');radio.name='correct';radio.checked=i===correct;radio.disabled=!value.trim();
  const radioLabel=label('',radio,'');radio.setAttribute('aria-label','Mark choice '+(i+1)+' correct');
  const opt=input('option'+i,value);opt.placeholder='Choice '+(i+1);opt.setAttribute('aria-label',opt.placeholder);
  radio.onchange=()=>{r.needsChoice=false;r.answer=opt.value;mark();answers();issue();};
  opt.oninput=()=>{
   r.options[i]=opt.value;radio.disabled=!opt.value.trim();
   if(radio.checked){
    r.answer=opt.value;
    if(!opt.value.trim()){radio.checked=false;r.needsChoice=true;row.classList.remove('correct');}
   }
   mark();issue();
  };
  const remove=btn('−',()=>{
   if(radio.checked){r.answer='';r.needsChoice=true;}
   r.options.splice(i,1);mark();answers();issue();
  },'danger');
  remove.setAttribute('aria-label','Remove choice '+(i+1));remove.disabled=r.options.length<=2;
  row.append(radioLabel,opt,remove);box.append(row);
 });
 box.append(noAnswer);
 const tools=el('div','','actions');
 const plus=btn('+ Choice',()=>{
  r.options.push('');mark();answers();issue();$('option'+(r.options.length-1)).focus();
 });
 plus.disabled=r.options.length>=12;
 const shuffle=btn('Shuffle choices',()=>{
  for(let i=r.options.length-1;i>0;i--){
   const j=Math.floor(Math.random()*(i+1));[r.options[i],r.options[j]]=[r.options[j],r.options[i]];
  }
  mark();answers();issue();
 });
 tools.append(plus,shuffle);box.append(tools);
}
function batch(){
 modal('Edit all rounds','Apply to all',()=>{
  if(!type.value&&!time.value)return problem('Choose a format or a timer.');
  if(time.value&&(!Number.isInteger(Number(time.value))||time.value<15||time.value>600))return problem('Set a whole number of seconds from 15 to 600.');
  game.rounds=game.rounds.map(r=>{
   const next=type.value?changeFormat(r,type.value):r;
   if(time.value)next.seconds=Number(time.value);return next;
  });
  hide();mark();render();message('Round settings updated. Review any rounds marked Edit before saving.','good',true);
 });
 const type=select('allFormats',[['','Keep current formats'],...Object.entries(formats)]);
 const time=input('allSeconds','','number');time.min=15;time.max=600;time.placeholder='Keep current timers';
 body.append(el('p',summary(game.rounds)),label('Format',type),label('Seconds per round · 15–600',time),
  el('p','Switching to a poll uses the current answer as a choice. Add alternatives for each poll. Saving the game keeps only the chosen format.','warning'));
}
$('batch').onclick=batch;
function validate(g=game){
 const issue=check(g);
 if(!issue)return true;
 hide();if(Number.isInteger(issue.index)){selectRound(issue.index);$('roundEditor').scrollIntoView({block:'nearest'});}
 else $('title').focus();
 message(issue.message,'bad',true);return false;
}
function showPresets(){
 const grid=$('presetGrid'),mine=$('myPresets');
 grid.replaceChildren();mine.replaceChildren();
 if(game.rounds.length)return;
 presetCards(grid);
 for(const t of list('template').slice(0,6))mine.append(preset(t.title,summary(t.rounds),()=>use(t)));
 if(!mine.children.length)mine.append(el('p','Save the order, formats and timers of any game here for next time.','explain'));
}
function preset(name,info,onPress){
 const b=btn('',onPress,'preset');b.append(el('b',name),el('small',info));return b;
}
function presetCards(root){
 presets.forEach(([name,n,info],i)=>root.append(preset(name,info,()=>{
  if(n)return use(builtIn(i));
  modal('Custom template','Use template',()=>{
   const n=Number(count.value);
   if(!Number.isInteger(n)||n<1||n>100)return problem('Choose 1–100 rounds.');
   if(!Number.isInteger(+timer.value)||timer.value<15||timer.value>600)return problem('Choose 15–600 whole seconds.');
   const t=builtIn(i,n);
   t.rounds=t.rounds.map(()=>empty(format.value,+timer.value));t.mode=game.mode;
   use(t);
  });
  const count=input('roundCount',game.rounds.length||10,'number'),timer=input('defaultTimer',60,'number');
  const format=select('defaultType',Object.entries(formats));
  body.append(label('Rounds · 1–100',count),label('Format',format),label('Seconds per round · 15–600',timer));
 })));
}
function use(t){
 const n=game.rounds.length;
 if(n&&!confirm('Apply “'+t.title+'” to this game? It sets the formats, timers and hosting mode. Your questions and any extra rounds stay in place.'))return;
 const next=applyTemplate(game,t);
 hide();applyGame(next,true);
 message(t.title+' applied. '+(n>t.rounds.length?'Extra rounds kept. ':'')+'Add from library fills empty rounds in order. Review polls before saving.','good',true);
}
function saveTemplate(){
 if(!game.rounds.length)return;
 const possible=list('template');
 modal('Save a reusable template','Save template',()=>{
  const existing=possible.find(x=>x.id===replace.value);
  const data=payload(game,{template:true,title:name.value,id:existing?.id||'',revision:existing?.revision||0});
  const issue=check(data,true);if(issue)return problem(issue.message);
  if(existing&&!confirm('Replace the template “'+existing.title+'”? Games you already saved will stay unchanged.'))return;
  saveDocument(data);
 });
 const replace=select('templateTarget',[['','New template'],...possible.map(t=>[t.id,t.title])]);
 const name=input('templateName',game.title);name.maxLength=100;
 replace.onchange=()=>{name.value=possible.find(t=>t.id===replace.value)?.title||game.title;};
 body.append(el('p',summary(game.rounds)),label('Save as',replace),label('Template name',name),
  el('p','Stores the round order, formats, timers and hosting mode. Use Save game to keep questions, poll choices and answers.','explain'));
 name.focus();
}
$('saveTemplate').onclick=saveTemplate;
function saveDocument(data){
 return task(async active=>{
  const res=await mixedLibrary({action:'save',game:data});
  if(!active())return;
  if(!validResponse(res))return fail(errorText(res));
  const result=res.rows.find(x=>x.id===res.id&&x.kind===data.kind&&x.revision===data.revision+1);
  if(!result)throw Error();
  saved=res.rows;hide();
  if(data.kind==='game'){
   applyGame(payload(result),false,index);message('Game saved privately. You can host it or assign a copy to a game in Content.','good',true);
  }else{
   showPresets();message('Template saved. The questions and answers stay in the current game.','good',true);
  }
 },'Save unconfirmed. Check Saved games or Templates before retrying.');
}
function saveGame(asCopy=false){
 if(asCopy){
  modal('Save a new copy','Save copy',()=>{
   const data=payload(game,{id:'',revision:0,title:name.value});
   const issue=check({...game,title:data.title});
   if(issue)return problem(issue.message);
   saveDocument(data);
  });
  const name=input('copyName',('Copy of '+game.title).slice(0,100));name.maxLength=100;
  body.append(label('New game name',name));return;
 }
 if(validate())saveDocument(payload(game));
}
$('save').onclick=()=>saveGame();$('saveAs').onclick=()=>saveGame(true);
function archive(row){
 const action=row.archived?'restore':'archive';
 if(!confirm((row.archived?'Restore':'Archive')+' “'+row.title+'”?'+(row.id===game.id?' Your open version becomes a separate unsaved copy.':'')))return;
 return task(async active=>{
  const next=await mixedLibrary({action,id:row.id,revision:row.revision});
  if(!active())return;
  if(!validResponse(next))return problem(errorText(next));
  saved=next.rows;
  if(game.id===row.id){game.id='';game.revision=0;mark();}
  state();showPresets();collection(row.kind,!row.archived);
 },'Change unconfirmed. Refresh before trying again.');
}
function collection(kind,archived=false){
 const template=kind==='template';
 modal(template?'Templates':'Saved games','',null);
 if(template&&!archived){
  const grid=el('div','','presetGrid');presetCards(grid);
  body.append(grid,el('p','Templates set formats, timers and hosting mode. Apply one to your selection or start empty.','explain'));
 }
 const nav=el('div','','bar'),filter=input('findSaved','','search');
 filter.placeholder='Search by name';filter.setAttribute('aria-label','Search by name');
 nav.append(el('h3',archived?'Archived':template?'My templates':'My games'),
   btn(archived?'Show current':'Show archived',()=>collection(kind,!archived),'quiet'));
 const items=el('div','','collection');body.append(nav,filter,items);
 function draw(){
  items.replaceChildren();
  for(const row of saved.filter(g=>g.kind===kind&&!!g.archived===archived&&norm(g.title).includes(norm(filter.value)))){
   const item=el('div','','entry'),actions=el('div','','actions');
   item.append(el('strong',row.title),el('small',summary(row.rounds)+' · '+(row.mode==='bot'?'Games Test':'Manual')));
   if(!archived){
    if(template)actions.append(btn('Use template',()=>use(row)));
    else{
     const load=copy=>{
      if(!confirmReplace())return;
      hide();applyGame(payload(row,copy?{title:('Copy of '+row.title).slice(0,100),id:'',revision:0}:{}),copy);
      message(copy?'Editing a new copy.':'Saved game opened.','good',true);
     };
     actions.append(btn('Open',()=>load(false)),btn('Duplicate',()=>load(true)));
    }
   }
   actions.append(btn(archived?'Restore':'Archive',()=>archive(row),'quiet'));item.append(actions);items.append(item);
  }
  if(!items.children.length)items.append(el('p','No matching '+(template?'templates.':'games.'),'explain'));
 }
 filter.oninput=draw;draw();
}
$('saved').onclick=()=>collection('game');
$('templates').onclick=$('allTemplates').onclick=()=>collection('template');


async function getBank(key){
 const result=key==='polls'?await mixedLibrary({action:'polls'}):await questionRequest(key,{action:'list'});
 if(!validResponse(result))throw Error('unavailable');
 return result.rows.filter(r=>r.stage!=='archived'&&typeof r.id==='string'&&typeof r.question==='string'&&typeof r.answer==='string');
}
function library(replace=false){
 const selected=new Map(),loaded=new Map();
 let matching=[],available=[],change=0;
 modal(replace?'Replace this round':'Add from library',replace?'Replace round':'Add selected',()=>{
  if(!selected.size)return problem('Tick at least one question.');
  try{
   const rows=[...selected.values()];
   const result=insertQuestions(game,rows,{replace:replace?index:-1,append:!replace&&position.value==='append'});
   if(replace&&!confirm('Replace this question and its answer? The timer stays the same.'))return;
   hide();game.rounds=result.rounds;mark();selectRound(result.first);
   message(qty(rows.length,'round')+(replace?' replaced.':' added.')+' The originals are unchanged.','good');
  }catch(e){problem(e.message);}
 });
 const filters=el('div','','settings'),source=select('bank',Object.entries(bankNames));
 const search=input('searchBank','','search');search.placeholder='Question, category or answer';
 filters.append(label('Search',search,''),label('Library',source,''));
 body.append(filters);
 const position=select('placement',[['fill','Fill empty rounds first'],['append','Add at the end']]);
 if(!replace&&game.rounds.length)body.append(label('Placement',position));
 const tools=el('div','','bar'),total=el('strong'),list=el('div','','collection');
 const all=btn('Select matching',()=>{
  const next=new Map(selected);for(const row of matching)next.set(id(row),row);
  if(next.size>100)return problem('Select up to 100 items. Narrow the search to pick fewer.');
  for(const [key,row] of next)selected.set(key,row);draw();
 },'quiet');
 const clear=btn('Clear selection',()=>{selected.clear();draw();},'quiet');
 tools.append(total);if(!replace)tools.append(all,clear);
 body.append(tools,list);
 const id=row=>source.value+'|'+row.id;
 function count(){
  total.textContent=selected.size+' selected · '+matching.length+' matches';
  $('submit').disabled=!selected.size;
 }
 function draw(){
  problem('');list.replaceChildren();
  const query=norm(search.value);
  matching=available.filter(row=>[row.question,row.answer,row.category].some(t=>norm(t).includes(query)));
  for(const row of matching){
   const l=el('label','','choice'),c=el('input'),text=el('span',row.question);
   text.append(el('small',[row.category,row.stage==='draft'?'Draft':'',row.usage,row.options?.length?qty(row.options.length,'choice'):''].filter(Boolean).join(' · ')));
   c.type=replace?'radio':'checkbox';c.name='pickQuestion';c.checked=selected.has(id(row));
   c.onchange=()=>{
    problem('');if(replace)selected.clear();
    if(c.checked&&selected.size>=100){c.checked=false;return problem('Select up to 100 items.');}
    if(c.checked)selected.set(id(row),row);else selected.delete(id(row));count();
   };
   l.append(c,text);list.append(l);
  }
  if(!matching.length)list.append(el('p',source.value==='polls'&&!available.length?
   'No single-answer polls saved yet. You can switch any question to Poll in the editor.':'No matching questions.','explain'));
  count();
 }
 async function loadBank(){
  const key=source.value,call=++change;
  available=[];matching=[];count();problem('');list.replaceChildren(el('p','Loading…'));
  try{
   if(!loaded.has(key))loaded.set(key,await getBank(key));
   if(call!==change||!source.isConnected)return;
   available=loaded.get(key);draw();
  }catch(e){
   if(!source.isConnected||call!==change)return;
   if(auth(e))return scrub(true);
   list.replaceChildren(el('p','Couldn’t load that bank.'),btn('Retry',loadBank));
  }
 }
 source.onchange=()=>{search.value='';if(replace)selected.clear();loadBank();};
 search.oninput=draw;loadBank();
}
$('firstLibrary').onclick=$('pick').onclick=()=>library();
$('swap').onclick=()=>library(true);
function needsSave(){
 if(!game.id||dirty){message('Save this game first so the current questions and timers are included.','bad',true);$('save').focus();return true;}
 return false;
}
$('assignGame').onclick=()=>{
 if(!validate()||needsSave())return;
 task(async active=>{
  const catalogue=await mixedLibrary({action:'catalogue'});
  if(!active())return;if(!validResponse(catalogue))throw Error();
  modal('Assign to a game in Content','Assign drafts',()=>{
   if(!dest.value)return problem('Choose a game first.');
   return task(async current=>{
    const result=await mixedLibrary({action:'assign',id:game.id,revision:game.revision,gameId:dest.value});
    if(!current())return;
    if(!result?.ok)return problem(errorText(result));
    const name=dest.selectedOptions[0].text;
    hide();message(qty(result.added,'draft')+' added to '+name+'. '+result.skipped+' unchanged. No games started.','good',true);
   },'Assignment unconfirmed. Check Saved Content before retrying.');
  });
  const search=input('findGame','','search'),dest=select('destination',[]);
  function filter(){options(dest,[['','Choose a game'],...catalogue.rows.filter(g=>norm(g.name).includes(norm(search.value))).map(g=>[g.id,g.name])]);}
  search.oninput=filter;filter();
  body.append(el('strong',game.title),el('p',summary(game.rounds)),label('Search games',search),label('Destination',dest),
   el('p','Append independent drafts in round order. Existing rounds stay in place. The destination may need extra setup for its own game format.','explain'));
 });
};
function manual(preview){
 if(!validate())return;
 closeHost=openMixedHost(payload(game),{preview,onClose:()=>{closeHost=null;}});
}
$('previewGame').onclick=()=>manual(true);
$('play').onclick=()=>{
 if(game.mode==='manual')return manual(false);
 if(!validate()||needsSave())return;
 if(runStatus?.active)return message('There is already a game running in Games Test.','bad',true);
 modal('Start in Pineapple Games Test?','Start in Games Test',()=>{
  if(!confirmTest.checked)return problem('Confirm the Test destination before starting.');
  runCommand({action:'start',id:game.id,revision:game.revision,confirm:'games-test'});
 });
 const confirmTest=input('confirmTest','','checkbox'),line=el('label','','choice');
 line.append(confirmTest,document.createTextNode('Post this saved game to Pineapple Games Test now.'));
 body.append(el('strong',game.title),el('p',summary(game.rounds)),
  el('p','The bot posts timed questions and named polls, closes each poll and reveals answers. Votes are visible. Open answers go in chat. There is no automatic scoring.','warning'),
  el('p','This runs on the server even if you close the page. There is a short pause between rounds. You can stop it from this page.'),line);
};
const phases={idle:'Idle',waiting:'Waiting for next round',opening:'Opening',open:'Taking answers',revealing:'Revealing',stopping:'Stopping',stopped:'Stopped',finished:'Finished',failed:'Delivery uncertain · check the topic',blocked:'Stopped by Test availability checks'};
function displayRun(r){
 runStatus=r;clearTimeout(statusTimer);
 $('live').hidden=r?.phase==='idle';
 $('stop').hidden=!r?.active||r.phase==='stopping';
 $('liveTitle').textContent='Games Test · '+(r?.title||'Mixed game');
 $('liveInfo').textContent=r?[phases[r.phase]||r.phase,r.count?'Round '+r.round+' of '+r.count:'',
   r.due?'Next check around '+new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',timeStyle:'medium'}).format(new Date(r.due))+' UK':''].filter(Boolean).join(' · '):
   'Status unavailable. Check again before launching a game.';
 if(r?.active)statusTimer=setTimeout(()=>readStatus(),15000);
}
let sequence=0;
async function readStatus(){
 const request=++sequence,stamp=epoch;
 try{
  const r=await mixedRunner({action:'status'});
  if(request===sequence&&epoch===stamp)displayRun(r?.ok?r:null);
 }catch(e){
  if(request!==sequence||stamp!==epoch)return;
  if(auth(e))return scrub(true);
  displayRun(null);
 }
}
$('checkLive').onclick=readStatus;
$('stop').onclick=()=>{
 if(!runStatus?.active)return;
 const run=runStatus.run;
 modal('Stop this Test game?','Stop game',()=>runCommand({action:'stop',run}));
 body.append(el('p','Stop “'+runStatus.title+'” in Pineapple Games Test. Posts already sent will stay in the topic. The bot will close an open poll if possible.'));
};
function runCommand(req){
 clearTimeout(statusTimer);sequence++;
 return task(async active=>{
  let result;
  try{result=await mixedRunner(req);}
  catch(e){if(active()&&!auth(e)){hide();displayRun(null);readStatus();}throw e;}
  if(!active())return;
  if(!result?.ok){hide();fail(errorText(result));readStatus();return;}
  hide();displayRun(result);message(req.action==='start'?'Test launch requested. The bot will check availability before posting.':'Stop request received.','good',true);
 },'The bot response was unclear. Check status and the Test topic before retrying.');
}
function handoff(){
 if(new URLSearchParams(location.search).get('from')!=='selection')return null;
 let data;try{data=JSON.parse(sessionStorage.getItem(handoffKey));}catch{}
 if(!data||!Number.isFinite(data.time)||Date.now()-data.time>15*60*1000||!Array.isArray(data.rows)||data.rows.length<1||data.rows.length>100||
  !data.rows.every(x=>Object.hasOwn(bankNames,x?.bank)&&typeof x.id==='string'))return [];
 return data.rows;
}
function load(){
 if(busy||!confirmReplace())return;
 const transfer=handoff();
 scrub(false);message('Loading your saved games…');
 task(async active=>{
  const result=await mixedLibrary({action:'list'});
  if(!active())return;
  if(!validResponse(result))throw Error();
  saved=result.rows;
  const next=fresh();
  let missing=0;
  if(transfer){
   const banks=new Map();
   for(const {bank} of transfer){
    if(banks.has(bank))continue;
    const rows=await getBank(bank);if(!active())return;
    banks.set(bank,new Map(rows.map(x=>[x.id,x])));
   }
   const rows=transfer.map(x=>banks.get(x.bank).get(x.id)).filter(Boolean);
   missing=transfer.length-rows.length;
   if(rows.length)next.rounds=insertQuestions(next,rows).rounds;
   try{sessionStorage.removeItem(handoffKey);}catch{}
   const url=new URL(location.href);url.searchParams.delete('from');history.replaceState(null,'',url);
  }
  $('signIn').hidden=true;$('work').hidden=false;
  applyGame(next,!!next.rounds.length);
  if(transfer&&!transfer.length)message('Your selection expired. Use Add from library to choose questions again.','bad');
  else if(missing)message(missing+' unavailable or archived. Check the remaining selection.','bad');
  else if(next.rounds.length)message(qty(next.rounds.length,'round')+' loaded. Change a format below or apply a template.','good');
  else message('Private workspace · No Telegram posts until you confirm a Test launch.');
  readStatus();
 },'Couldn’t load the game builder. Refresh to try again.');
}
$('reload').onclick=load;
addEventListener('storage',event=>{
 if(event.key===null||(event.key==='pineapple.community.auth.v1'&&!event.newValue)){
  try{sessionStorage.removeItem(handoffKey);}catch{}
  scrub(true);
 }
});
addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
addEventListener('pagehide',()=>scrub(false));
addEventListener('pageshow',e=>{if(e.persisted)load();});
load();

