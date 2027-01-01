// No network or browser storage. Question, poll and template copies are independent.
export const formats={open:'Open question',poll:'Poll','true-false':'True or false'};
export const presets=[
 ['Quickie',1,'One question · 60 seconds'],
 ['Mini Quiz',5,'5 open questions'],
 ['Standard Quiz',10,'10 open questions'],
 ['Big Quiz',15,'15 questions · add more anytime'],
 ['Mixed Game',10,'5 open questions, 4 polls and a true or false'],
 ['Custom',0,'Choose your round count and timers']
];
const trim=s=>typeof s==='string'?s.trim():'';
const key=s=>trim(s).replace(/\s+/gu,' ').toLowerCase();
const ctrl=s=>/[\u0000-\u001f\u007f]/u.test(s);
const truth=['True','False'];
export function empty(type='open',seconds=60){
 return {type,seconds,question:'',answer:'',options:type==='open'?[]:type==='poll'?['','']:[...truth]};
}
export function fresh(){
 return {id:'',revision:0,title:'',kind:'game',mode:'manual',rounds:[]};
}
export function builtIn(index,count=1){
 const [title,n]=presets[index];
 return {...fresh(),kind:'template',title,rounds:Array.from({length:n||count},(_,i)=>
  empty(index===4&&i>=5?(i===9?'true-false':'poll'):'open',index===4&&i>=5&&i<9?120:60))};
}
function restore(row){
 const r=empty(row.type,row.seconds);
 r.question=trim(row.question);r.answer=trim(row.answer);
 if(row.type==='poll')r.options=row.options.map(trim);
 return r;
}
export function libraryRound(row,seconds=60){
 const r=empty(Array.isArray(row.options)&&row.options.length?'poll':'open',seconds);
 r.question=trim(row.question);r.answer=trim(row.answer);
 if(r.type==='poll'){
  r.options=row.options.map(trim);
  const match=r.options.find(o=>key(o)===key(r.answer));
  if(match)r.answer=match;
  if(!match&&r.answer){r.originalAnswer=r.answer;r.answer='';r.needsChoice=true;}
 }
 return r;
}
// Remember the choices for each format in this editor session only. Switching
// back restores the previous answer, including the original open response.
export function changeFormat(r,type){
 if(type===r.type||!Object.hasOwn(formats,type))return r;
 const memory={...r.memory,[r.type]:{answer:r.answer,options:[...r.options]}};
 const known=memory[type];
 const next={...r,type,memory,options:[],answer:''};
 if(known){next.options=[...known.options];next.answer=known.answer;return next;}
 const answer=trim(r.answer);
 if(type==='open')next.answer=answer||r.originalAnswer||'';
 if(type==='true-false'){
  next.options=[...truth];next.answer=truth.find(s=>key(s)===key(answer))||'';
 }
 if(type==='poll'){
  next.options=r.type==='true-false'?[...truth]:[answer,''];
  next.answer=answer;
 }
 return next;
}
export function applyTemplate(game,template){
 // A short template never silently drops additional questions.
 const rounds=Array.from({length:Math.max(game.rounds.length,template.rounds.length)},(_,i)=>{
  const source=game.rounds[i],target=template.rounds[i];
  if(!target)return source;
  if(!source)return empty(target.type,target.seconds);
  return {...changeFormat(source,target.type),seconds:target.seconds};
 });
 return {...game,mode:template.mode,rounds};
}
export function insertQuestions(game,rows,{replace=-1,append=false}={}){
 if(!Number.isInteger(replace)||replace< -1||replace>=game.rounds.length||replace>=0&&rows.length!==1)throw Error('Choose a single round to replace.');
 const rounds=[...game.rounds];
 let first=-1,at=0;
 for(const row of rows){
  if(replace===-1&&!append)while(at<rounds.length&&(trim(rounds[at].question)||trim(rounds[at].answer)||rounds[at].type==='poll'&&rounds[at].options.some(trim)))at++;
  const pos=replace>=0?replace:append?rounds.length:at++;
  if(pos>99)throw Error('A game can have up to 100 rounds. Select fewer questions.');
  const slot=rounds[pos],r=libraryRound(row,slot?.seconds||60);
  rounds[pos]=slot&&!(r.type==='poll'&&slot.type==='open')?changeFormat(r,slot.type):r;
  if(first<0)first=pos;
 }
 return {rounds,first};
}
export function payload(game,{template=false,title=game.title,id=game.id,revision=game.revision}={}){
 return {id,revision,kind:template?'template':'game',title:trim(title),mode:game.mode,
  rounds:game.rounds.map(r=>template?{type:r.type,seconds:r.seconds,question:'',answer:'',options:[]}:restore(r))};
}
export function roundIssue(r,mode='manual',structure=false){
 if(!Object.hasOwn(formats,r.type))return 'Choose a round format.';
 if(!Number.isInteger(r.seconds)||r.seconds<15||r.seconds>600)return 'Set the timer to 15–600 whole seconds.';
 if(structure)return '';
 const q=trim(r.question),a=trim(r.answer);
 if(!q)return 'Add a question.';
 if(q.length>1000||/[\u0000-\u0008\u000b-\u001f\u007f]/u.test(q))return 'Use a question of up to 1,000 characters.';
 if(a.length>256||ctrl(a))return 'Use an answer of up to 256 characters on one line.';
 if(r.type==='open')return a?'':'Add the answer to reveal.';
 if(mode==='bot'&&q.length>300)return 'Shorten this question to 300 characters for a Telegram poll.';
 if(r.type==='true-false')return truth.includes(a)?'':'Choose True or False.';
 const options=r.options.map(trim);
 if(options.length<2||options.length>12)return 'Use 2–12 poll choices.';
 if(options.some(o=>!o))return 'Fill in every choice or remove empty ones.';
 if(options.some(o=>o.length>100||ctrl(o)))return 'Each choice must fit on one line with up to 100 characters.';
 if(new Set(options.map(key)).size!==options.length)return 'Give each choice different wording.';
 if(r.needsChoice||a&&!options.includes(a))return 'Select a correct choice or choose an opinion poll.';
 return '';
}
export function check(game,structure=false){
 if(!['manual','bot'].includes(game.mode))return {message:'Choose a hosting mode.'};
 if(!trim(game.title)||trim(game.title).length>100||ctrl(trim(game.title)))return {message:'Enter a name of up to 100 characters.'};
 if(!game.rounds.length||game.rounds.length>100)return {message:'Choose between 1 and 100 rounds.'};
 for(const [index,r] of game.rounds.entries()){
  const message=roundIssue(r,game.mode,structure);
  if(message)return {index,message:'Round '+(index+1)+' · '+message};
 }
 return null;
}
export function move(rounds,from,to){
 const next=[...rounds];
 if(Number.isInteger(from)&&Number.isInteger(to)&&from>=0&&to>=0&&from<next.length&&to<next.length){
  next.splice(to,0,next.splice(from,1)[0]);
 }
 return next;
}
export function duration(rounds){
 const total=rounds.reduce((n,r)=>n+(Number.isFinite(r.seconds)?Math.max(0,Math.trunc(r.seconds)):0),0);
 return [total>=60?Math.floor(total/60)+'m':'',total%60||total<60?total%60+'s':''].filter(Boolean).join(' ');
}
export const handoffKey='pineapple.builder.selection.v1';
export function startBuilder(selections){
 if(!selections.length||selections.length>100)throw Error('Choose between 1 and 100 questions or polls.');
 const rows=selections.map(({bank,id})=>({bank,id}));
 if(!rows.every(r=>['teaser','quickie','content','polls'].includes(r.bank)&&typeof r.id==='string'&&r.id.trim()&&r.id.length<=128))
  throw Error('Choose saved questions or polls only.');
 try{sessionStorage.setItem(handoffKey,JSON.stringify({time:Date.now(),rows}));}
 catch{throw Error('Allow session storage in this tab or open the builder and choose Add from library.');}
 location.href='bot-game-builder.html?from=selection';
}
