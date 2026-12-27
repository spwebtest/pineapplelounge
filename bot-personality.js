import {voices,settings,pickVoice,decide,choose,validateLines,moods,library} from './bot-personality.mjs?v=1';
import {studioDraft} from './personality-voices.mjs';
const $=id=>document.getElementById(id);
const localKey='pineapple.studio.v1';
let saved;
try{saved=JSON.parse(localStorage.getItem(localKey));}catch{$('storage').textContent='This visit only';}
let prefs=settings(saved),custom=library(saved?.custom),voice=pickVoice(prefs);
let mode='chat',draftIndex=0,history=[],recent=[],editorBase='';
let turn=null;
const samples=[
  ['Compliment','You’re a wee star, Pineapple! 💛'],['Banter','Shut up, Pineapple 😂'],
  ['Impatient','You’re taking too long!'],['Scott','Scott says he’s funnier than you.'],
  ['Concern','That wasn’t funny. I’m genuinely upset.'],['Apology','Sorry, I went too far.'],
  ['Stop','Please stop replying.']
];
function persist(){
  try{
    localStorage.setItem(localKey,JSON.stringify({...prefs,custom}));
    $('storage').textContent='Saved on this device';
    return true;
  }catch{
    $('storage').textContent='This visit only';
    return false;
  }
}
function editorDirty(){return $('lines').value!==editorBase;}
function mayLeave(){return !editorDirty()||confirm('Discard your unsaved reply edits?');}
function lineList(){return $('lines').value.split('\n').map(s=>s.trim()).filter(Boolean);}
function validate(){
  const err=validateLines(lineList());
  $('problem').textContent=err;
  $('save').disabled=!!err||!editorDirty();
  $('restore').disabled=$('lines').value===voices[voice][$('kind').value].join('\n');
  $('lines').setAttribute('aria-invalid',String(!!err));
}
function updateEditor(){
  const group=$('kind').value;
  const defaults=voices[voice][group];
  const lines=custom[voice]?.[group]||defaults;
  $('name').textContent=voices[voice].label;
  $('lines').value=editorBase=lines.join('\n');
  $('kind').dataset.loaded=group;
  $('notice').textContent='';
  validate();
}
function sync(){
  voice=pickVoice(prefs);
  $('voice').value=prefs.voice;
  $('description').textContent=(prefs.voice==='daily'?'Today’s voice is '+voices[voice].label+'. ':'')+voices[voice].description;
  $('level').value=prefs.level;
  $('expand').textContent='Banter settings · '+prefs.level+'/10';
  $('amount').textContent=prefs.level+' / 10';
  $('match').checked=prefs.match;
  $('cheek').hidden=!prefs.match||voice==='classic';
  $('jokes').disabled=prefs.level<=2;
  $('jokes').checked=prefs.level>2&&prefs.jokes;
  $('guidance').textContent=voice==='classic'?'Classic keeps things polite and direct.':
    !prefs.match?'Keep replies gentle, even when someone teases.':
    prefs.level<=2?'Stay warm and take the sting out of a dig.':
    prefs.level<6?'Return compliments and keep the teasing light.':
    prefs.level<9?'Warm for praise, cheeky for banter.':'Sharper jokes, still no personal attacks.';
  $('level').setAttribute('aria-valuetext',prefs.level+' of 10. '+$('guidance').textContent);
}
function bubble(text,side){
  const el=document.createElement('div');
  if(side==='aside'){
    el.className='aside';el.textContent=text;
  }else{
    el.className='bubble '+side;
    const who=document.createElement('b');
    who.textContent=side==='member'?'You':'🍍 Pineapple';
    el.append(who,text);
  }
  $('conversation').append(el);
}
function caption(label,why){
  const title=document.createElement('strong');title.textContent=label;
  $('reason').replaceChildren(title,why);
}
function drawChat(){
  $('conversation').replaceChildren();
  for(const entry of [...history,...(turn?[turn]:[])]){
    bubble(entry.text,'member');
    bubble(entry.answer||'No reply',entry.answer?'bot':'aside');
  }
  if(turn){
    caption(turn.result.label,turn.result.why);
    $('another').disabled=turn.result.lines.length<2;
  }else{
    bubble('Try an example or write a message.','aside');
    caption('Fresh start','Pineapple will only answer a mention or direct reply.');
    $('another').disabled=true;
  }
  $('scene').scrollTop=$('scene').scrollHeight;
}
function respond(text){
  const result=decide({text,options:{...prefs,voice},custom,via:$('via').value,previous:history.at(-1)?.result.key});
  const answer=choose(result.lines,recent);
  turn={text,result,answer};
  if(answer)recent=[...recent,answer].slice(-20);
  drawChat();
}
function start(text){
  if(turn)history=[...history,turn].slice(-3);
  respond(text);
}
function drawDraft(){
  const stage=mode==='games'?$('stage').value:'welcome';
  const hash='#studio/'+voice+'/'+stage+'/'+draftIndex+'/'+$('slot').value;
  const draft=studioDraft(hash);
  $('conversation').replaceChildren();
  bubble(draft.value.replace('{name}','New PinePal'),'bot');
  $('scene').scrollTop=0;
  $('another').disabled=false;
  $('review').href='bot-messages.html'+hash;
  caption(voices[voice].label,stage==='welcome'?'New member greeting':stage==='winner'?'A single winner':'Introducing the first clue');
  $('reviewHint').textContent=mode==='games'?'Review this line alongside your '+$('slot').value+' game replies. You choose whether to add it.':
    'Review this greeting beside your saved welcome. Nothing changes until you save in the editor.';
}
function refresh(){
  if(mode!=='chat')drawDraft();
  else if(turn)respond(turn.text);
  else drawChat();
}
function setMode(next){
  if(!mayLeave())return;
  mode=next;draftIndex=0;
  for(const btn of $('modes').children)btn.setAttribute('aria-pressed',String(btn.dataset.mode===mode));
  for(const id of ['address','chatTools','matching','clear','library'])$(id).hidden=mode!=='chat';
  $('pickStage').hidden=mode!=='games';
  $('greetInfo').hidden=mode!=='welcome';
  $('draftTools').hidden=mode==='chat';
  $('tryTitle').textContent={chat:'Practice chat',games:'Game preview',welcome:'Welcome preview'}[mode];
  $('another').textContent=mode==='chat'?'Another reply':'Another line';
  updateEditor();
  refresh();
}
for(const [id,v] of Object.entries(voices))$('voice').add(new Option(v.label,id));
$('voice').add(new Option('Surprise me daily','daily'));
for(const [key,label] of Object.entries(moods))$('kind').add(new Option(label,key));
$('kind').value='bold';
for(const btn of $('modes').children)btn.onclick=()=>setMode(btn.dataset.mode);
for(const [label,text] of samples){
  const b=document.createElement('button');
  b.type='button';b.textContent=label;
  b.onclick=()=>start(text);
  $('examples').append(b);
}
function changeVoice(next){
  if(!mayLeave()){$('voice').value=prefs.voice;return;}
  prefs=settings(next);sync();draftIndex=0;
  $('slot').value=['friendly','classic'].includes(voice)?'friendly':'cheeky';
  updateEditor();persist();refresh();
}
$('voice').onchange=()=>changeVoice({...prefs,voice:$('voice').value});
$('reset').onclick=()=>changeVoice({});
for(const id of ['match','jokes','level'])$(id).oninput=()=>{
  prefs[id]=id==='level'?Number($(id).value):$(id).checked;
  sync();persist();refresh();
};
$('expand').onclick=()=>$('expand').setAttribute('aria-expanded',String($('expand').getAttribute('aria-expanded')!=='true'));
$('via').onchange=refresh;
$('stage').onchange=()=>{draftIndex=0;drawDraft();};
$('slot').onchange=drawDraft;
$('another').onclick=()=>{
  if(mode!=='chat'){draftIndex=1-draftIndex;drawDraft();}
  else if(turn)respond(turn.text);
};
$('try').onsubmit=e=>{
  e.preventDefault();
  const message=$('input').value.trim();
  if(!message)return;
  start(message);$('input').value='';$('input').focus();
};
$('clear').onclick=()=>{history=[];recent=[];turn=null;$('input').value='';drawChat();};
$('kind').onchange=()=>{
  if(mayLeave())updateEditor();
  else $('kind').value=$('kind').dataset.loaded;
};
$('lines').oninput=()=>{$('notice').textContent='';validate();};
$('restore').onclick=()=>{
  $('lines').value=voices[voice][$('kind').value].join('\n');
  validate();
  $('notice').textContent=editorDirty()?'Review the original lines, then save to keep them.':'Already using the original lines.';
};
$('save').onclick=()=>{
  const lines=lineList(),key=$('kind').value;
  if(validateLines(lines))return;
  if(JSON.stringify(lines)===JSON.stringify(voices[voice][key])) {
    if(custom[voice])delete custom[voice][key];
  }else (custom[voice]??={})[key]=lines;
  updateEditor();
  $('notice').textContent=persist()?'Saved for practice on this device.':'Storage unavailable. Using these lines for this visit.';
  if(turn?.result.key===key)refresh();
};
window.addEventListener('beforeunload',e=>{if(editorDirty()){e.preventDefault();e.returnValue=true;}});
window.addEventListener('pagehide',()=>{
  turn=null;history=[];recent=[];$('input').value='';$('conversation').replaceChildren();
});
window.addEventListener('pageshow',e=>{if(e.persisted)refresh();});
sync();
$('slot').value=['friendly','classic'].includes(voice)?'friendly':'cheeky';
updateEditor();
start(samples[1][1]);
