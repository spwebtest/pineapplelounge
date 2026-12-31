import {commandRequest,commandUpload,commandMedia} from './bot-calendar-session.js?v=commands1';
import {builtins,reserved,topicLabels,liveTopics} from './bot-command-kit.mjs';
const $=id=>document.getElementById(id);
const node=(tag,text='',style='')=>{
  const e=document.createElement(tag);e.textContent=text;e.className=style;return e;
};
const group=env=>env==='live'?'Live':'Test';
const label=item=>group(item.environment)+' · '+item.topics.map(t=>topicLabels[t]).join(', ');
const fresh=()=>({id:null,revision:0,name:'',description:'',text:'',media:'',url:'',enabled:true,
  environment:'test',topics:['main'],access:'members'});
let rows=[],editing=null,dirty=false,busy=false,blocked=false,ticket=0;
let media='',pending=null,previewURL='',previewId=0;
function status(message,state=''){
  $('status').textContent=message;$('status').dataset.state=state;
}
function setBusy(value){
  busy=value;
  $('controls').disabled=$('refresh').disabled=$('cancel').disabled=busy;
  $('desk').querySelectorAll('button').forEach(b=>b.disabled=busy||blocked);
  $('save').disabled=$('delete').disabled=busy||blocked;
}
function clearMedia(){
  previewId++;
  if(previewURL)URL.revokeObjectURL(previewURL);
  $('attachment').replaceChildren();
  $('file').value='';$('fileInfo').textContent='';
  $('pickLabel').textContent='+ Add artwork or video';$('remove').hidden=true;
  media=previewURL='';pending=null;
}
function closeEditor(){
  clearMedia();editing=null;dirty=false;
  $('editor').reset();$('editor').hidden=true;
  for(const id of ['prompt','reply','website','delivery','problem','notice'])$(id).textContent='';
}
function scrub(){
  ticket++;closeEditor();rows=[];blocked=false;
  $('list').replaceChildren();$('counts').textContent='';$('desk').hidden=true;
  $('login').hidden=false;setBusy(false);status('Sign in as the owner to manage commands.');
}
function denied(error){
  if(!['signin','denied'].includes(error?.message))return false;
  scrub();return true;
}
function announce(message,error=false){
  status(message,error?'error':'ready');
  if(editing)$('notice').textContent=message;
}
function validResponse(result){
  return result?.ok===true&&Array.isArray(result.rows)&&result.rows.every(r=>
    r?.id&&Number.isInteger(r.revision)&&typeof r.enabled==='boolean'&&
    ['members','admins'].includes(r.access)&&['test','live'].includes(r.environment)&&
    ['name','description','text','media','url'].every(k=>typeof r[k]==='string')&&
    !reserved.includes(r.name)&&Array.isArray(r.topics)&&r.topics.length&&
    r.topics.every(k=>Object.hasOwn(topicLabels,k)));
}
function action(text,handler,style='secondary'){
  const el=node('button',text,style);el.type='button';el.onclick=handler;return el;
}
function showList(){
  closeEditor();
  $('desk').hidden=false;$('list').replaceChildren();
  const count=env=>rows.filter(r=>r.enabled&&r.environment===env).length;
  $('counts').textContent=rows.length?count('test')+' on in Test · '+count('live')+' on in Live · '+rows.filter(r=>!r.enabled).length+' off':
    'Start with a reply in the test group.';
  if(!rows.length){
    const intro=node('div','','empty');
    intro.append(node('strong','Try a command like /today'),
      node('p','Write a reply, choose a topic and save. Members can use /commands to find enabled member commands in that topic.'));
    $('list').append(intro);
  }
  for(const item of [...rows].sort((a,b)=>a.name.localeCompare(b.name))){
    const card=node('div','','command'),top=node('div','','row'),buttons=node('div','','row buttons');
    const badge=node('span',group(item.environment)+(item.enabled?' · On':' · Off'),'pill');
    badge.dataset.state=item.enabled?item.environment:'off';
    top.append(node('h3','/'+item.name),badge);
    const meta=[item.topics.map(t=>topicLabels[t]).join(', '),item.access==='admins'?'Admins only':'All members',
      item.media?(/\.mp4$/i.test(item.media)?'Video':'Artwork'):'',item.url?'Link':''].filter(Boolean);
    buttons.append(action('Edit',()=>openEditor(item),''),action(item.enabled?'Disable':'Enable',()=>save({...item,enabled:!item.enabled})));
    card.append(top,node('p',item.description),node('small',meta.join(' · ')),buttons);$('list').append(card);
  }
  window.scrollTo(0,0);
}
async function load(){
  if(busy||dirty&&!confirm('Discard your changes and reload the saved commands?'))return;
  scrub();$('login').hidden=true;setBusy(true);status('Checking saved commands…');
  const task=ticket;
  try{
    const result=await commandRequest({action:'read'});
    if(task!==ticket)return;
    if(!validResponse(result))throw Error();
    rows=result.rows;showList();status('Commands up to date','ready');
  }catch(e){
    if(task===ticket&&!denied(e))status('Couldn’t load commands. Refresh to try again.','error');
  }finally{if(task===ticket)setBusy(false);}
}
const environment=()=>$('live').checked?'live':'test';
const topicIds=()=>Array.from($('topics').querySelectorAll('input:checked'),e=>e.value);
function topics(ids){
  const env=environment(),allowed=env==='test'?Object.keys(topicLabels):liveTopics;
  $('topics').replaceChildren();
  for(const id of allowed){
    const label=node('label'),input=node('input');input.type='checkbox';input.value=id;
    input.checked=ids.includes(id);label.append(input,topicLabels[id]);$('topics').append(label);
  }
  $('groupHint').textContent=(editing?.id&&editing.environment!==env?
    'This saves a separate copy. The '+group(editing.environment)+' command stays unchanged. ':'')+
    (env==='live'?'Only verified live topics are available.':'New commands start in Test.');
}
function draft(){
  const env=environment();
  const base=env===editing.environment?editing:fresh();
  return {id:base.id,revision:base.revision,name:$('name').value.trim().replace(/^\//,'').toLowerCase(),
    description:$('description').value.trim(),text:$('text').value.trim(),media,
    url:$('url').value.trim(),enabled:$('enabled').checked,environment:env,topics:topicIds(),access:$('access').value};
}
function update(){
  const item=draft(),live=item.environment==='live';
  $('prompt').textContent='/'+(item.name||'command');
  $('reply').textContent=item.text||'Your reply will appear here.';
  $('website').hidden=!item.url;$('website').textContent=item.url;
  $('count').textContent=$('text').value.length+' / 1,000';
  $('accessHint').textContent=item.access==='admins'?'Only Telegram admins can trigger this reply. Everyone in the topic can see it.':
    'When enabled, members can find it in /commands in the selected topics.';
  const existingLive=rows.find(r=>r.enabled&&r.environment==='live'&&(r.name===item.name||r.id===editing.id));
  $('liveHint').hidden=!existingLive;
  $('liveHint').textContent=!existingLive?'':live&&editing.id===existingLive.id?
    'This command is active in Live. Saving changes affects members immediately.':
    'The Live version of /'+existingLive.name+' is active. Saving a Test version leaves it unchanged.';
  $('target').dataset.state=item.enabled?item.environment:'off';
  $('target').textContent=group(item.environment)+(item.enabled?' · On':' · Off');
  $('delivery').textContent=(item.enabled?label(item):'Disabled in '+group(item.environment))+
    ' · '+(item.access==='admins'?'Admins only':'All members');
  $('save').textContent=(editing.id&&!item.id?'Save copy to ':'Save to ')+(live?'Live':'Test');
  $('delete').hidden=!item.id;
}
async function attachment(video){
  const id=++previewId;
  $('remove').hidden=false;$('pickLabel').textContent='Replace attachment';
  $('attachment').textContent='Loading preview…';
  try{
    const src=pending?(previewURL=URL.createObjectURL(pending)):await commandMedia(media);
    if(id!==previewId)return;
    const el=node(video?'video':'img');
    if(video){el.controls=true;el.playsInline=true;el.preload='metadata';}else el.alt='Attached artwork';
    el.onerror=()=>{if(id===previewId)$('attachment').textContent='Attachment preview unavailable.';};
    el.src=src;$('attachment').replaceChildren(el);
  }catch(e){
    if(id!==previewId||denied(e))return;
    $('attachment').textContent='Saved attachment · Preview unavailable';
  }
}
function openEditor(item){
  if(busy||blocked)return;
  closeEditor();editing=item;
  $('desk').hidden=true;$('editor').hidden=false;
  $('title').textContent=item.id?'Edit /'+item.name:'New command';
  for(const k of ['name','text','description','url','access'])$(k).value=item[k];
  $('enabled').checked=item.enabled;
  $('editor').elements.environment.value=item.environment;
  topics(item.topics);media=item.media;
  if(media)attachment(/\.mp4$/i.test(media));
  update();$('title').focus();window.scrollTo(0,0);
}
function issue(item){
  if(!/^[a-z][a-z0-9_]{0,31}$/.test(item.name))return ['name','Use a letter first and up to 32 letters, numbers or underscores.'];
  if(reserved.includes(item.name))return ['name','That command is protected. Choose a different name.'];
  if(rows.some(r=>r.id!==item.id&&r.name===item.name&&r.environment===item.environment))return ['name','That command already exists in '+group(item.environment)+'.'];
  if(!item.id&&rows.filter(r=>r.environment===item.environment).length>=25)return ['name','There are already 25 commands in this group. Delete one to make room.'];
  if(!item.description)return ['description','Give the command a short description.'];
  if(!item.text)return ['text','Write the reply members will see.'];
  if(item.url){
    try{
      const url=new URL(item.url);
      if(!/^https:\/\/[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?\.[A-Za-z]{2,63}([/?#]\S*)?$/.test(item.url)||url.username||url.password||/\s/.test(item.url))throw Error();
    }catch{return ['url','Use a website address starting with https:// and leave out spaces or sign-in details.'];}
  }
  if(!item.topics.length)return ['topics','Choose at least one topic.'];
}
function problem(text){
  if(editing)$('problem').textContent=text;
  else status(text,'error');
}
async function save(item,remove=false){
  if(busy||blocked)return;
  if(!remove){
    const error=issue(item);
    if(error){
      problem(error[1]);
      if(editing){
        const el=error[0]==='topics'?$('topics').querySelector('input'):$(error[0]);
        el.focus();el.setCustomValidity(error[1]);el.reportValidity();el.setCustomValidity('');
      }
      return;
    }
  }
  const name='/'+item.name,live=item.environment==='live';
  if(remove&&!confirm('Delete '+name+' from '+group(item.environment)+'? This can’t be undone.'))return;
  if(!remove&&live&&item.enabled&&!confirm('Enable '+name+' in the LIVE group?\n\n'+label(item)+'\nThe reply will be visible to everyone in the topic.'))return;
  const task=++ticket;
  setBusy(true);problem('');announce(pending?'Uploading attachment…':'Saving…');
  try{
    if(pending&&!remove){
      const path=await commandUpload(pending);
      if(task!==ticket)return;
      item.media=media=path;pending=null;announce('Saving…');
    }
    const result=await commandRequest(remove?{action:'delete',id:item.id,revision:item.revision}:
      {action:'save',item,confirmLive:live&&item.enabled});
    if(task!==ticket)return;
    if(result?.invalid){
      const text=typeof result.reason==='string'?result.reason:'Check the command and try again.';
      announce('Not saved','error');problem(text);return;
    }
    const verified=validResponse(result)&&(
      remove?!result.rows.some(r=>r.id===item.id):
      result.rows.some(r=>r.name===item.name&&r.environment===item.environment&&
        (!item.id||r.id===item.id)&&r.revision===item.revision+1&&r.enabled===item.enabled));
    if(result?.conflict||!verified){
      blocked=true;announce('Refresh before making more changes.','error');
      problem(result?.conflict?'The saved commands changed elsewhere. Copy any edits you want to keep, then refresh.':
        'Save unconfirmed. Refresh to check before trying again.');return;
    }
    rows=result.rows;showList();announce(name+(remove?' deleted from ':item.enabled?' enabled in ':' disabled in ')+group(item.environment)+'.');
  }catch(e){
    if(task!==ticket||denied(e))return;
    if(pending){announce('Attachment upload failed.','error');problem(e?.message==='format'?'Use a JPG, PNG or MP4 file in a supported format.':'Check the attachment and try again.');return;}
    blocked=true;announce('Refresh to check the saved commands.','error');
    problem('Save unconfirmed. Copy any edits you want to keep, then refresh.');
  }finally{if(task===ticket)setBusy(false);}
}
for(const [name,description] of builtins)$('system').append(node('dt','/'+name),node('dd',description));
$('live').disabled=!liveTopics.length;
$('editor').oninput=e=>{
  if(!editing||busy)return;
  dirty=true;
  if(!blocked)$('problem').textContent=$('notice').textContent='';
  if(e.target.name==='environment')topics(['main']);
  if($('topics').contains(e.target)&&e.target.checked){
    for(const box of $('topics').querySelectorAll('input')){
      if((e.target.value==='any')!==(box.value==='any'))box.checked=false;
    }
  }
  update();
};
$('file').onchange=()=>{
  const file=$('file').files[0];if(!file)return;
  const video=/\.mp4$/i.test(file.name);
  if(!file.size||!(/\.(jpe?g|png|mp4)$/i.test(file.name))||file.size>(video?20000000:9000000)){
    $('file').value='';problem('Choose a JPG or PNG up to 9 MB, or an MP4 up to 20 MB.');return;
  }
  clearMedia();pending=file;dirty=true;$('fileInfo').textContent=file.name+' · Uploads when saved';
  attachment(video);update();
};
$('remove').onclick=()=>{clearMedia();dirty=true;update();};
$('create').onclick=()=>openEditor(fresh());
$('refresh').onclick=load;
$('cancel').onclick=()=>{
  if(busy||dirty&&!confirm('Discard your changes?'))return;
  if(blocked){dirty=false;load();return;}
  showList();status('Commands up to date','ready');
};
$('delete').onclick=()=>{if(editing?.id)save(editing,true);};
$('editor').onsubmit=e=>{e.preventDefault();if(editing)save(draft());};
window.addEventListener('beforeunload',e=>{if(dirty||busy&&editing){e.preventDefault();e.returnValue=true;}});
window.addEventListener('pagehide',scrub);
window.addEventListener('pageshow',e=>{if(e.persisted)load();});
window.addEventListener('storage',e=>{
  if(e.key&&e.key!=='pineapple.community.auth.v1')return;
  if(!e.newValue)scrub();
  else if(!e.oldValue&&!busy&&!dirty)load();
});
load();
