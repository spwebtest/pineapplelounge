import {personalityRequest} from './bot-calendar-session.js?v=personality1';
import {voices,settings,pickVoice,decide,choose,validateLines,moods,library} from './bot-personality.mjs?v=4';
import {studioDraft} from './personality-voices.mjs';
const $=id=>document.getElementById(id);
const localKey='pineapple.studio.v1';
let saved;
try{saved=JSON.parse(localStorage.getItem(localKey));}catch{$('storage').textContent='This visit only';}
let prefs=settings(saved),custom={},voice=pickVoice(prefs);
let mode='chat',draftIndex=0,history=[],recent=[],editorBase='';
saved=null;
let turn=null;
const samples=[
  ['Compliment','You’re a wee star, Pineapple! 💛'],['Banter','Shut up, Pineapple 😂'],
  ['Impatient','You’re taking too long!'],['Scott','Scott says he’s funnier than you.'],
  ['Concern','That wasn’t funny. I’m genuinely upset.'],['Apology','Sorry, I went too far.'],
  ['Stop','Please stop replying.']
];
const rows=new Map();
const keyFor=(v,k)=>v+'/'+k;
let busy=false,generation=0,blocked=false,comparison=null;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const current=()=>rows.get(keyFor(voice,$('kind').value));
// Telegram settings are kept separate from the local practice controls. Only
// an explicit owner save can move a draft into the test group's Main Chat.
let testSaved=null,testBlocked=false;
const testKeys=['enabled','voice','match','level','jokes','useLibrary'];
const sameTest=(a,b)=>testKeys.every(k=>a[k]===b[k]);
function validTest(s){
  return s&&Number.isSafeInteger(s.revision)&&s.revision>=0&&
    typeof s.enabled==='boolean'&&typeof s.useLibrary==='boolean'&&
    sameTest(s,{...settings(s),enabled:s.enabled,useLibrary:s.useLibrary});
}
function testDraft(){
  return {enabled:$('testEnabled').checked,voice:$('testVoice').value,match:$('testMatch').checked,
    level:Number($('testLevel').value),jokes:$('testJokes').checked,useLibrary:$('testLibrary').checked};
}
const testDirty=()=>!!testSaved&&!sameTest(testSaved,testDraft());
function setTestTone(s){
  $('testVoice').value=s.voice;$('testMatch').checked=s.match;
  $('testLevel').value=s.level;$('testJokes').checked=s.jokes;
}
function testNote(text,state=''){
  $('testNotice').textContent=text;$('testNotice').dataset.state=state;
}
function testControls(){
  const draft=testDraft(),locked=busy||!testSaved||testBlocked;
  $('testControls').hidden=$('testSave').hidden=!testSaved;
  const info=$('contextInfo');
  info.hidden=!Number.isInteger(testSaved?.ai_remaining);
  info.textContent=info.hidden?'':'Pineapple remembers the topic and reply number for up to ten minutes. '+
    (testSaved.ai_remaining>0?'AI test allowance at last refresh: '+testSaved.ai_remaining+' replies. Only configured testers are eligible.':
    'AI is off. Replies use the built-in conversation topics and your selected voice.');
  $('testSave').disabled=locked||!testDirty();
  $('testRefresh').hidden=!testBlocked;
  $('testRefresh').disabled=busy;
  $('testState').textContent=!testSaved||testBlocked?'Check settings':testSaved.enabled?'Replies on':'Replies off';
  $('testState').dataset.state=testSaved?.enabled&&!testBlocked?'ready':'';
  for(const el of $('testControls').querySelectorAll('input,select,button'))el.disabled=locked;
  $('testBanter').hidden=draft.voice==='classic';
  $('testCheek').hidden=!draft.match;
  $('testAmount').textContent=draft.level+' / 10';
  $('testJokes').disabled=locked||draft.level<=2;
  $('libraryUsage').textContent=!testSaved||testBlocked?'Check test chat settings before editing. Saved replies may be used in the test group.':
    !testSaved.useLibrary?'Your saved replies are for practice. The test bot uses built-in replies.':
    testSaved.enabled?'Test group · Main Chat can use these replies as soon as you save them.':
    'Test replies are off. The bot can use saved lines when you turn replies back on.';
}
function resetTest(message,guest=false){
  testSaved=null;testBlocked=!guest;
  $('testEnabled').checked=$('testLibrary').checked=false;
  setTestTone(settings());
  $('testOwner').hidden=!guest;
  testNote(message,guest?'':'error');testControls();
}
function readTest(s,discard=false){
  if(!validTest(s)){resetTest('Settings unavailable. Reload to check.');return;}
  $('testOwner').hidden=true;
  if(!discard&&testDirty()&&!sameTest(s,testDraft())){
    testBlocked=s.revision!==testSaved.revision;
    testNote(testBlocked?'Settings changed elsewhere. Reload to replace your draft with the latest settings.':
      'Unsaved test settings.',testBlocked?'error':'');
    testControls();return;
  }
  testSaved=s;testBlocked=false;
  $('testEnabled').checked=s.enabled;$('testLibrary').checked=s.useLibrary;
  setTestTone(s);testControls();
  testNote('Changes apply only after saving.');
}
async function saveTest(){
  if(busy||testBlocked||!testDirty())return;
  const draft=testDraft(),revision=testSaved.revision,ticket=++generation;
  busy=true;validate();testNote('Saving…');
  try{
    const result=await personalityRequest({action:'chat',...draft,revision});
    if(ticket!==generation)return;
    if(result?.conflict){
      testBlocked=true;
      testNote('Settings changed elsewhere. Reload to replace your draft with the latest settings.','error');return;
    }
    if(result?.invalid){testNote('Check the settings and save again.','error');return;}
    if(result?.ok!==true||!validTest(result.chat)||!sameTest(result.chat,draft)||result.chat.revision!==revision+1)throw Error();
    readTest(result.chat,true);testNote('Saved for Main Chat in the test group.','ready');
  }catch(e){
    if(ticket!==generation||noAccess(e))return;
    testBlocked=true;testNote('Save unconfirmed. Reload to check the saved settings.','error');
  }finally{
    if(ticket===generation){busy=false;validate();}
  }
}
function note(text,state=''){
  $('notice').textContent=text;$('notice').dataset.state=state;
}
function status(text,state=''){
  $('status').textContent=text;$('status').dataset.state=state;
  $('accessHint').textContent=text;
  $('ownerLink').hidden=$('login').hidden;
}
function legacy(){
  try{return library(JSON.parse(localStorage.getItem(localKey))?.custom);}
  catch{return {};}
}
function persist(){
  try{
    // Never cache server lines or practice messages. Keep old, local-only edits
    // available for explicit review until the owner chooses to transfer them.
    const old=legacy();
    localStorage.setItem(localKey,JSON.stringify({...prefs,custom:old}));
    $('storage').textContent='Preview controls saved here';
  }catch{$('storage').textContent='Preview controls for this visit';}
}
function editorDirty(){return !!current()&&$('lines').value!==editorBase;}
function mayLeave(){return !busy&&(!editorDirty()||confirm('Discard your unsaved reply edits?'));}
function lineList(){return $('lines').value.split('\n').map(s=>s.trim()).filter(Boolean);}
function validate(){
  testControls();
  const row=current(),lines=lineList();
  const err=row?validateLines(lines):'';
  $('problem').textContent=err;
  $('save').disabled=busy||blocked||!row||!!err||same(lines,row.lines);
  $('restore').disabled=busy||blocked||!row||same(lines,voices[voice][$('kind').value]);
  $('lines').setAttribute('aria-invalid',String(!!err));
  $('lines').disabled=busy||!row;
  $('lines').readOnly=blocked;
  $('localImport').disabled=blocked||busy;
  for(const id of ['kind','voice','editVoice','reset','reload','retryRead'])$(id).disabled=busy;
  for(const btn of $('modes').children)btn.disabled=busy;
  $('editor').hidden=!row;
  $('access').hidden=!!row;
  $('reviewChanges').hidden=!comparison;
  $('retryRead').hidden=!blocked||!!comparison;
}
function updateEditor(){
  const row=current();
  editorBase=row?.lines.join('\n')||'';
  $('lines').value=editorBase;
  $('editVoice').value=prefs.voice;
  $('name').textContent=voices[voice].label;
  $('kind').dataset.loaded=$('kind').value;
  const old=legacy()[voice]?.[$('kind').value];
  $('localImport').hidden=!row||!old||same(old,row.lines);
  $('source').textContent=row?(row.lines.length===1?'1 saved reply':row.lines.length+' saved replies'):'';
  $('latest').value='';comparison=null;blocked=false;
  note('');validate();
}
function validRow(r){
  return r&&Object.hasOwn(voices,r.voice)&&Object.hasOwn(moods,r.kind)&&
    typeof r.voice==='string'&&typeof r.kind==='string'&&Number.isSafeInteger(r.revision)&&r.revision>=0&&
    !validateLines(r.lines)&&r.lines.every(line=>line===line.trim());
}
function remember(row){
  rows.set(keyFor(row.voice,row.kind),row);
  (custom[row.voice]??={})[row.kind]=row.lines;
}
function scrub(){
  generation++;busy=false;rows.clear();custom={};
  resetTest('Sign in as owner to manage test replies.',true);
  turn=null;history=[];recent=[];$('input').value='';$('conversation').replaceChildren();
  $('login').hidden=false;
  status('Sign in as owner to manage replies.');
  updateEditor();drawChat();
}
function noAccess(e){
  if(!['denied','signin'].includes(e?.message))return false;
  const sample=!current()&&turn&&!history.length;
  scrub();
  if(sample)start(samples[1][1]);
  return true;
}
async function loadLibrary(discardTest=false){
  if(busy)return;
  const ticket=++generation,checking=blocked||editorDirty(),old=current();
  const draft=lineList();
  busy=true;validate();$('login').hidden=true;
  status('Checking website replies…');
  try{
    const result=await personalityRequest({action:'read'});
    if(ticket!==generation)return;
    const incoming=result?.rows;
    const size=Object.keys(voices).length*Object.keys(moods).length;
    if(!result?.ok||!Array.isArray(incoming)||incoming.length!==size||
       !incoming.every(validRow)||new Set(incoming.map(r=>keyFor(r.voice,r.kind))).size!==size)throw Error();
    readTest(result.chat,discardTest);
    const next=incoming.find(r=>r.voice===voice&&r.kind===$('kind').value);
    // Keep a stale draft intact until its author chooses how to reconcile it.
    if(checking&&old&&!same(draft,next.lines)&&next.revision!==old.revision){
      comparison=next;blocked=true;
      $('latest').value=next.lines.join('\n');
      status('Website replies changed.','error');
      note('Your draft is above. Compare the saved version below before continuing.','error');
      return;
    }
    const previousLines=turn?.result.lines;
    const nextLines=incoming.find(r=>r.voice===voice&&r.kind===turn?.result.key)?.lines;
    const changed=!!nextLines&&!same(previousLines,nextLines);
    incoming.forEach(remember);
    if(checking&&old&&!same(draft,next.lines)){
      blocked=false;comparison=null;$('latest').value='';
      note('The saved lines are unchanged. Your draft is still here to review.');
    }else{
      updateEditor();
      if(checking)note('Saved and ready.','ready');
    }
    status('Reply library synced','ready');
    if(changed&&turn&&mode==='chat')refresh();
  }catch(e){
    if(ticket!==generation||noAccess(e))return;
    testBlocked=true;testNote('Settings unavailable. Reload to check.','error');
    status('Couldn’t load replies. Refresh to check.','error');
    if(current()){
      blocked=true;
      note('Website replies unavailable. Check again before saving.','error');
    }
  }finally{
    if(ticket===generation){busy=false;validate();}
  }
}
async function saveReplies(){
  const row=current(),lines=lineList();
  if(!row||busy||blocked||validateLines(lines)||same(lines,row.lines))return;
  const ticket=++generation;
  busy=true;validate();note('Saving…');status('Saving replies…');
  try{
    const result=await personalityRequest({action:'save',voice:row.voice,kind:row.kind,revision:row.revision,lines});
    if(ticket!==generation)return;
    if(result?.conflict){
      blocked=true;status('Website replies changed.','error');
      note('Another edit was saved. Check the latest replies before continuing. Your draft is still here.','error');return;
    }
    if(result?.invalid){status('Not saved','error');note('Check the wording and length of your replies.','error');return;}
    const savedRow=result?.row;
    if(result?.ok!==true||!validRow(savedRow)||savedRow.voice!==row.voice||savedRow.kind!==row.kind||
       savedRow.revision!==row.revision+1||!same(savedRow.lines,lines))throw Error();
    remember(savedRow);
    updateEditor();note('Saved and ready.','ready');status('Reply library synced','ready');
    if(turn?.result.key===row.kind)refresh();
  }catch(e){
    if(ticket!==generation||noAccess(e))return;
    blocked=true;status('Check saved replies','error');
    note('Save unconfirmed. Your draft is here. Check the website copy before trying again.','error');
  }finally{
    if(ticket===generation){busy=false;validate();}
  }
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
  const prior=history.at(-1);
  const result=decide({text,options:{...prefs,voice},custom,via:$('via').value,
    previous:prior?.result.key,previousJoke:prior?.joke});
  const answer=choose(result.lines,recent);
  const joke=result.key==='joke'?result.lines.indexOf(answer):result.key==='patter'?prior?.joke:undefined;
  turn={text,result,answer,joke};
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
  for(const id of ['address','chatTools','matching','clear','library','telegram'])$(id).hidden=mode!=='chat';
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
  if(!mayLeave()){$('editVoice').value=$('voice').value=prefs.voice;return;}
  prefs=settings(next);sync();draftIndex=0;
  $('slot').value=['friendly','classic'].includes(voice)?'friendly':'cheeky';
  updateEditor();persist();refresh();
}
for(const option of $('voice').options)for(const id of ['editVoice','testVoice'])$(id).add(new Option(option.text,option.value));
function testEdited(){
  testControls();testNote(testDirty()?'Unsaved test settings.':'Changes apply only after saving.');
}
$('testControls').oninput=testEdited;
$('copyPractice').onclick=()=>{setTestTone(prefs);testEdited();};
$('testSave').onclick=saveTest;
$('testRefresh').onclick=()=>loadLibrary(true);
$('editVoice').onchange=()=>changeVoice({...prefs,voice:$('editVoice').value});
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
$('lines').oninput=()=>{note('');validate();};
$('restore').onclick=()=>{
  $('lines').value=voices[voice][$('kind').value].join('\n');
  validate();
  note(editorDirty()?'Review the original lines, then save to keep them.':'Already using the original lines.');
};
$('save').onclick=saveReplies;
$('reload').onclick=$('retryRead').onclick=()=>loadLibrary();
$('localImport').onclick=()=>{
  const old=legacy()[voice]?.[$('kind').value];
  if(!old||!current()||blocked||!mayLeave())return;
  $('lines').value=old.join('\n');validate();
  note('Device copy loaded as a draft. Review it before saving.');
};
function resolve(useDraft){
  if(!comparison||busy)return;
  const draft=$('lines').value;
  remember(comparison);updateEditor();
  if(useDraft){$('lines').value=draft;validate();note('Review your draft and save when ready.');}
  status('Reply library synced','ready');refresh();
}
$('acceptLatest').onclick=()=>resolve(false);
$('keepDraft').onclick=()=>resolve(true);
function openLibrary(){
  if(mode!=='chat')setMode('chat');
  $('library').open=true;
  $('library').scrollIntoView({block:'start'});
}
$('jump').onclick=$('reviewLibrary').onclick=()=>openLibrary();
$('jumpTest').onclick=()=>{if(mode!=='chat')setMode('chat');};
window.addEventListener('beforeunload',e=>{if(editorDirty()||testDirty()){e.preventDefault();e.returnValue=true;}});
window.addEventListener('pagehide',scrub);
window.addEventListener('pageshow',e=>{if(e.persisted)loadLibrary();});
window.addEventListener('storage',e=>{
  if(e.key&&e.key!=='pineapple.community.auth.v1')return;
  if(!e.newValue){scrub();return;}
  // A login or token rotation in another tab requires owner revalidation.
  if(!e.oldValue&&!busy&&!editorDirty()&&document.visibilityState==='visible')loadLibrary();
});
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='visible'&&!busy&&!editorDirty()&&!blocked)loadLibrary();
});
sync();
$('slot').value=['friendly','classic'].includes(voice)?'friendly':'cheeky';
updateEditor();
start(samples[1][1]);
if(location.hash==='#library')openLibrary();
loadLibrary().then(()=>{
  // The owner controls add height below the practice area once access is known.
  if(location.hash==='#telegram'&&mode==='chat')$('telegram').scrollIntoView({block:'start'});
});
