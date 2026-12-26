import {welcomeRequest,welcomeUpload,welcomeMedia} from './bot-calendar-session.js?v=welcome1';
import {welcomeView,faqRows,defaults,cleanName} from './welcome-kit.mjs';

const $=id=>document.getElementById(id);
function make(tag,text=''){
  const el=document.createElement(tag);
  el.textContent=text;
  return el;
}
const slots=['intro','song'];
const buttonNames={rules:'Group rules',start:'Getting started',activities:'Activities',faq:'Group FAQ'};
const date=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Europe/London'});
const say=text=>{$('message').textContent=text;};
const sampleHelp=$('testInfo').textContent;
let sampleHold=false;
let config=null,saved=null,revision=null,index=0,question=0,mode='welcome',working=false,uncertain=false,generation=0;
const dirty=()=>config&&JSON.stringify(saved)!==JSON.stringify(config);
function controls(){
  const changed=dirty();
  $('options').disabled=working||!config;
  $('save').disabled=working||!changed||uncertain;
  $('stop').disabled=working||!config;
  $('reload').disabled=working;
  $('nextGreeting').disabled=working;
  $('test').disabled=working||!config||changed||uncertain||sampleHold;
  $('testInfo').textContent=sampleHold?'Check Main Chat in the test group first. Reload the saved settings before another sample.':changed?'Save your changes before sending a sample.':sampleHelp;
  $('state').textContent=working?'Working…':!config?'Owner sign-in':uncertain?'Check saved settings':changed?'Unsaved edits':
    'Welcomes '+(saved.enabled?'on':'off')+' · FAQ '+(saved.faqEnabled?'on':'off');
}
function scrub(){
  generation++;
  sampleHold=false;
  $('joinSize').value='1';
  config=saved=revision=null;
  index=question=0;working=uncertain=false;mode='welcome';
  $('keys').after($('response'));
  $('response').hidden=true;
  $('desk').hidden=true;
  $('gate').hidden=false;
  for(const k of ['greeting','faqLabel','faqAnswer','sample','secondName'])$(k).value='';
  for(const k of ['ack','enabled','faqEnabled'])$(k).checked=false;
  for(const k of ['keys','bubble','response','last','stats','introPreview','songPreview','variant','faqChoice','faqMove','files','links','greetCount','faqCount','number','routeHint','previewTopic'])$(k).replaceChildren();
  say('Sign in to manage welcomes.');controls();
}
function authError(e){
  if(!['signin','denied'].includes(e?.message))return false;
  scrub();
  return true;
}
function answer(text,button){
  const panel=$('response');
  panel.textContent=text;
  panel.hidden=!text;
  if(!text)return;
  if(button)button.closest('.keyRow').after(panel);
  // Keep the private reply visible even on the shortest phone screens.
  panel.scrollIntoView({block:'center',behavior:'instant'});
}
function joinName(){
  const size=$('joinSize').value;
  const first=$('sample').value.trim()||'New PinePal';
  if(size==='group')return 'new PinePals';
  if(size!=='2')return first;
  return [first,$('secondName').value.trim()||'Jamie']
    .map(name=>Array.from(cleanName(name)).slice(0,28).join('')).join(' & ');
}
function preview(expanded=false){
  if(!config)return;
  const faq=mode==='faq',test=mode==='test',join=mode==='welcome';
  const size=$('joinSize').value;
  $('showWelcome').setAttribute('aria-pressed',String(join));
  $('showTest').setAttribute('aria-pressed',String(test));
  $('showFaq').setAttribute('aria-pressed',String(faq));
  $('number').textContent=faq?config.faq.length+' questions':'Greeting '+(index+1)+' of '+config.messages.length;
  $('nextGreeting').hidden=faq||config.messages.length<2;
  $('joinInputs').hidden=!join;
  $('firstInput').hidden=size==='group';
  $('secondInput').hidden=size!=='2';
  $('sample').disabled=!join||size==='group';
  $('secondName').disabled=!join||size!=='2';
  $('previewTopic').textContent=faq?'PINEAPPLE GAMES · /FAQ':'MAIN CHAT · TEST GROUP';
  const changed=dirty()?'Unsaved preview. ':'';
  $('routeHint').textContent=changed+(faq?
    (config.faqEnabled?'FAQ on. ':'FAQ off. ')+
      'The questions appear in the group. Only the person who taps sees the answer.':
    test?'The sample always includes the FAQ. Preview names stay on this page.':
      (config.enabled?'Automatic welcomes on. ':'Automatic welcomes off. ')+
      (config.faqEnabled?'FAQ included.':'To try the FAQ while it’s off, choose Sample.'));
  for(const slot of slots){
    const box=$(slot+'Preview');
    box.hidden=faq;
    if(faq)box.querySelector('video,audio')?.pause();
  }
  const view=welcomeView(config,test?'New PinePal':joinName(),index,test);
  $('bubble').textContent=faq?'🍍 Group FAQ\nTap a question to read the answer privately.':view.text;
  // Restore the live region before removing the last question's buttons.
  $('keys').after($('response'));
  $('keys').replaceChildren();
  answer('');
  const rows=faq?faqRows(config):expanded?
    [...view.rows.map(r=>r.filter(b=>b.callback_data!=='pw:menu')).filter(r=>r.length),...faqRows(config)]:view.rows;
  let firstQuestion;
  for(const buttons of rows){
    const row=make('div');
    row.className='keyRow';
    for(const {text,url,callback_data:key} of buttons){
      const el=make(url?'a':'button',text||'Question');
      if(url){
        el.href=url;el.target='_blank';el.rel='noopener noreferrer';
      }else{
        if(key.startsWith('pw:q:'))firstQuestion??=el;
        el.setAttribute('aria-controls',key==='pw:menu'?'keys':'response');
        el.onclick=()=>{
          if(key==='pw:menu'){preview(true);return;}
          if(key==='pw:ack'){answer('Thanks for reading the rules! This preview records nothing.',el);return;}
          const item=config.faq.find(f=>key==='pw:q:'+f.id);
          if(item)answer(item.answer||'Write an answer in the editor.',el);
        };
      }
      row.append(el);
    }
    $('keys').append(row);
  }
  if(expanded&&firstQuestion){
    firstQuestion.focus({preventScroll:true});
    firstQuestion.scrollIntoView({block:'center'});
  }
}
function edit(tab){
  if(tab)mode=tab;
  if(!uncertain&&!sampleHold)say('');
  controls();preview();
}
function arrows(list,i,caption,after){
  const group=make('div');group.className='actions';
  for(const step of [-1,1]){
    const b=make('button',step<0?'↑':'↓');
    b.className='secondary';
    b.setAttribute('aria-label','Move '+caption+(step<0?' up':' down'));
    const target=i+step;
    b.disabled=target<0||target>=list.length;
    b.onclick=()=>{
      [list[i],list[target]]=[list[target],list[i]];
      after(target);
    };
    group.append(b);
  }
  return group;
}
function drawLinks(){
  $('links').replaceChildren();
  config.buttons.forEach((key,i)=>{
    const row=make('div');row.className='row';
    row.append(make('span',(i+1)+' · '+buttonNames[key]),arrows(config.buttons,i,buttonNames[key],()=>{drawLinks();edit('welcome');}));
    $('links').append(row);
  });
}
function drawGreeting(){
  $('variant').replaceChildren(...config.messages.map((_,i)=>new Option('Version '+(i+1),i)));
  $('variant').value=String(index);
  $('greeting').value=config.messages[index];
  $('greetCount').textContent=config.messages[index].length+' / 650';
  $('remove').disabled=config.messages.length===1;
  $('add').disabled=config.messages.length===5;
}
function drawQuestion(){
  $('faqChoice').replaceChildren(...config.faq.map((f,i)=>new Option((i+1)+' · '+f.label,i)));
  $('faqChoice').value=String(question);
  const item=config.faq[question];
  $('faqLabel').value=item.label;
  $('faqAnswer').value=item.answer;
  $('faqCount').textContent=item.answer.length+' / 200';
  $('faqMove').replaceChildren(arrows(config.faq,question,'question',target=>{question=target;drawQuestion();edit('faq');}));
}
function stats(result){
  $('stats').replaceChildren();
  for(const [k,title] of [['welcomed','Welcomed'],['acknowledged','Acknowledged'],['tests','Tests'],['failed','Check delivery']]){
    const n=make('div');n.append(make('strong',String(result.stats?.[k]??0)),title);
    $('stats').append(n);
  }
  $('last').textContent=result.last?.at?'Last update · '+result.last.operation+' · '+date.format(new Date(result.last.at))+' UK':'No recent activity.';
}
async function loadMedia(slot,path){
  const panel=$(slot+'Preview'),id=generation;
  panel.replaceChildren();
  if(!path)return;
  const fail=()=>panel.replaceChildren(make('small','Preview unavailable. Reload to check the attachment. '+(slot==='intro'?'If the bot cannot load the video it may send the greeting as text.':'The greeting can arrive without the song.')));
  try{
    const url=await welcomeMedia(path);
    if(id!==generation||config?.[slot]!==path)return;
    const player=make(/\.mp3$/i.test(path)?'audio':'video');
    player.controls=true;player.playsInline=true;player.preload='metadata';
    player.onerror=()=>{if(panel.contains(player))fail();};
    player.src=url;
    panel.append(player);
  }catch(e){
    if(id===generation&&config?.[slot]===path&&!authError(e))fail();
  }
}
async function upload(input,slot){
  const file=input.files[0];
  if(!file||working||!config)return;
  input.value='';
  if(!file.size||file.size>20000000||!(slot==='intro'?/\.mp4$/i:/\.(mp4|mp3)$/i).test(file.name)){
    say('Choose a file up to 20 MB. Use MP4 for the intro and MP4 or MP3 for the song.');return;
  }
  const id=generation;
  working=true;controls();say('Uploading privately…');
  try{
    const path=await welcomeUpload(file,slot);
    if(id!==generation)return;
    config[slot]=path;
    drawFiles();edit('welcome');loadMedia(slot,path);
    say('Uploaded. Save changes to attach this file.');
  }catch(e){
    if(id===generation&&!authError(e))say('Upload failed. Your previous selection is unchanged.');
  }finally{if(id===generation){working=false;controls();}}
}
function drawFiles(){
  $('files').replaceChildren();
  for(const slot of slots){
    const holder=make('div'),row=make('div'),remove=make('button','Detach');
    const intro=slot==='intro',title=intro?'Welcome animation':'Welcome song';
    const label=make('label',title),input=make('input');
    row.className='row';remove.className='secondary';remove.hidden=!config[slot];
    input.type='file';input.id=slot+'File';label.htmlFor=input.id;
    input.accept=intro?'video/mp4,.mp4':'video/mp4,audio/mpeg,.mp4,.mp3';
    input.onchange=()=>upload(input,slot);
    remove.setAttribute('aria-label','Detach '+title.toLowerCase());
    remove.onclick=()=>{config[slot]='';drawFiles();loadMedia(slot,'');edit('welcome');};
    row.append(label,remove);
    holder.append(row,make('small',(config[slot]?'Attached · Choose a replacement':'Choose a file')+' · '+(intro?'MP4':'MP4 or MP3')),input);
    $('files').append(holder);
  }
}
function draw(){
  for(const key of ['enabled','faqEnabled','ack'])$(key).checked=config[key];
  index=Math.min(index,config.messages.length-1);
  drawGreeting();drawQuestion();drawLinks();drawFiles();preview();
  for(const slot of slots)loadMedia(slot,config[slot]);
}
function check(){
  const invalid=config.messages.findIndex(m=>m.split('{name}').length!==2||m.length>650);
  if(invalid>=0){
    index=invalid;drawGreeting();$('greeting').closest('details').open=true;
    $('greeting').focus();say('Use {name} exactly once in message '+(index+1)+'.');return false;
  }
  const missing=config.faq.findIndex(f=>!f.label.trim()||!f.answer.trim()||f.answer.length>200||f.label.length>32);
  if(missing>=0){
    question=missing;drawQuestion();$('faq').open=true;
    $('faqLabel').focus();say('Complete both fields for question '+(question+1)+'.');return false;
  }
  return true;
}
async function request(action){
  if(working||(!config&&action!=='read'))return;
  const payload={action};
  if(action==='read'&&dirty()&&!confirm('Discard unsaved edits and reload the saved settings?'))return;
  if(action==='save'){
    if(!dirty()||uncertain||!check())return;
    const enabled=[];
    if(config.enabled&&!saved.enabled)enabled.push('automatic welcomes in 😈Main Chat😈');
    if(config.faqEnabled&&!saved.faqEnabled)enabled.push('the FAQ on welcome buttons and in Pineapple Games');
    if(enabled.length&&!confirm('Enable '+enabled.join(' and ')+' in the test group? The main group remains locked.'))return;
    payload.config=config;payload.revision=revision;
  }
  if(action==='stop'&&!confirm('Switch off automatic welcomes and the FAQ in the test group? Unsaved edits will be discarded.'))return;
  if(action==='test'){
    if(sampleHold||dirty()||uncertain||!confirm('Send saved message '+(index+1)+' for “New PinePal” and any attached media to 😈Main Chat😈 in the test group now?'))return;
    payload.revision=revision;payload.index=index;
  }
  const id=++generation;
  working=true;controls();
  say(action==='test'?'Sending one sample to 😈Main Chat😈 in the test group…':'');
  try{
    const result=await welcomeRequest(payload);
    if(id!==generation)return;
    if(!result.config||result.revision==null)throw Error();
    if(action==='read')sampleHold=false;
    if(action==='test')sampleHold=result.test!=='sent';
    saved=result.config;revision=result.revision;config=structuredClone(saved);uncertain=false;
    $('gate').hidden=true;$('desk').hidden=false;
    if(!$('secondName').value)$('secondName').value='Jamie';
    if(!$('sample').value)$('sample').value='New PinePal';
    draw();stats(result);
    if(action==='read')openLink();
    const tests={sent:'Test welcome sent to 😈Main Chat😈 in the test group.',partial:'Only part of the sample was confirmed. Check 😈Main Chat😈 in the test group before reloading.',failed:'Delivery unconfirmed. Check 😈Main Chat😈 in the test group before reloading.'};
    say(action==='test'?(tests[result.test]||'Delivery unconfirmed. Check 😈Main Chat😈 in the test group before reloading.'):
      action==='save'?'Saved for the test group. Welcomes go to 😈Main Chat😈.':action==='stop'?'Welcomes and FAQ switched off.':'');
  }catch(e){
    if(id!==generation||authError(e))return;
    if(!config)$('gate').hidden=false;
    if(action==='test')sampleHold=true;
    else uncertain=!!config;
    say(action==='test'?'Delivery unconfirmed. Check 😈Main Chat😈 in the test group before reloading.':
      action==='read'?'Couldn’t load settings. Check your sign-in and connection, then reload.':
      'Update unconfirmed. Copy your edits before reloading the latest settings.');
  }finally{if(id===generation){working=false;controls();}}
}
for(const [id,op] of [['reload','read'],['save','save'],['stop','stop'],['test','test']])$(id).onclick=()=>request(op);
for(const key of ['enabled','faqEnabled','ack'])$(key).onchange=()=>{config[key]=$(key).checked;edit('welcome');};
$('restore').onclick=()=>{
  if(!confirm('Restore the original text, button order and switches and detach the media? Save changes to apply.'))return;
  config=defaults();index=question=0;mode='welcome';draw();edit();
};
$('greeting').oninput=()=>{
  config.messages[index]=$('greeting').value;
  $('greetCount').textContent=config.messages[index].length+' / 650';edit('welcome');
};
$('variant').onchange=()=>{index=Number($('variant').value);drawGreeting();edit('welcome');};
$('add').onclick=()=>{config.messages.push('Welcome to Pineapple, {name}! 🍍');index=config.messages.length-1;drawGreeting();edit('welcome');$('greeting').focus();};
$('remove').onclick=()=>{
  if(config.messages.length===1||!confirm('Remove this message version?'))return;
  config.messages.splice(index,1);index=0;drawGreeting();edit('welcome');
};
$('faqChoice').onchange=()=>{question=Number($('faqChoice').value);drawQuestion();edit('faq');};
$('faqLabel').oninput=()=>{
  const label=$('faqLabel').value;
  config.faq[question].label=label;
  $('faqChoice').options[question].text=(question+1)+' · '+label;
  edit('faq');
};
$('faqAnswer').oninput=()=>{
  const text=$('faqAnswer').value;
  config.faq[question].answer=text;
  $('faqCount').textContent=text.length+' / 200';edit('faq');
};
$('showWelcome').onclick=()=>{mode='welcome';preview();};
$('showTest').onclick=()=>{mode='test';preview();};
$('showFaq').onclick=()=>{mode='faq';preview();};
$('sample').oninput=$('secondName').oninput=$('joinSize').onchange=()=>preview();
$('nextGreeting').onclick=()=>{
  if(working||!config)return;
  index=(index+1)%config.messages.length;
  drawGreeting();preview();
};
function openLink(){
  // The editor is hidden while owner access is checked, so the browser's
  // initial fragment jump can happen before the target has a position.
  const id=location.hash.slice(1);
  if(!config||!['editor','previewPanel','faq','activity'].includes(id))return;
  if(id==='previewPanel'){mode='welcome';preview();}
  if(id==='faq'){
    $('faq').open=true;
    mode='faq';preview();
  }
  $(id).scrollIntoView({block:'start'});
}
window.addEventListener('hashchange',openLink);
window.addEventListener('storage',e=>{if(!e.newValue&&(!e.key||e.key==='pineapple.community.auth.v1'))scrub();});
window.addEventListener('pagehide',scrub);
window.addEventListener('pageshow',e=>{if(e.persisted)request('read');});
request('read');
