import {lobbyRequest} from './bot-calendar-session.js?v=lobby1';
import {lobbyCard} from './bot-lobby-card.mjs';

const $=id=>document.getElementById(id);
const element=(tag,text='')=>{const el=document.createElement(tag);el.textContent=text;return el;};
const filters=[...document.querySelectorAll('#filters button')];
const local=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Europe/London'});
const clock=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',second:'2-digit',timeZone:'Europe/London'});
let lobby=null,view='player',generation=0,busy=false,stale=false;
const say=message=>{$('notice').textContent=message;};
const eligible=()=>lobby?.people.filter(p=>p.role==='player'&&p.ready&&!p.selected).length||0;
const isReady=()=>lobby?.people.some(p=>p.role==='player'&&p.ready);
function controls(){
  const blocked=busy||stale;
  $('refresh').disabled=busy;
  $('create').disabled=blocked||!!lobby;
  $('title').disabled=$('capacity').disabled=busy;
  $('publish').disabled=blocked||lobby?.publication!=='draft';
  $('lock').disabled=blocked||lobby?.publication!=='sent';
  $('reset').disabled=blocked||!isReady();
  $('pick').disabled=blocked||!eligible();
  $('close').disabled=blocked||!lobby||lobby.publication==='sending';
}
function scrub(){
  generation++;busy=stale=false;lobby=null;view='player';
  $('desk').hidden=true;$('gate').hidden=false;
  $('state').textContent='Owner sign-in';
  $('setup').reset();
  for(const id of ['notice','updated','game','people','picked','lastTitle','totals','copy','expiry','lastTime','delivery','readyNote','empty','listTitle'])$(id).replaceChildren();
  for(const el of filters)el.querySelector('strong').replaceChildren();
  $('winner').hidden=true;
  controls();
}
function invitation(){
  const title=lobby?.title||$('title').value.trim()||'Your game';
  const limit=lobby?.capacity||($('capacity').validity.valid?Number($('capacity').value):12);
  const {text,reply_markup}=lobbyCard(title,limit);
  $('copy').textContent=text;
  $('buttons').replaceChildren(...reply_markup.inline_keyboard.map(row=>{
    const el=element('div');
    for(const button of row)el.append(element('span',button.text));
    return el;
  }));
}
function attendees(){
  const groups={
    player:['Players','No players yet.'],
    watch:['Watching','Nobody has chosen to watch yet.'],
    wait:['Waiting list','The waiting list is empty.'],
    ready:['Ready to play','No players have confirmed they’re ready yet.']
  };
  const people=lobby.people;
  const list=k=>people.filter(p=>k==='ready'?p.role==='player'&&p.ready:p.role===k);
  for(const b of filters){
    const k=b.dataset.view;
    b.querySelector('strong').textContent=list(k).length+(k==='player'?'/'+lobby.capacity:'');
    b.setAttribute('aria-pressed',String(k===view));
  }
  $('listTitle').textContent=groups[view][0];
  const names=list(view);
  $('empty').textContent=names.length?'':groups[view][1];
  const top=$('people').scrollTop;
  $('people').replaceChildren(...names.map((p,i)=>{
    const row=element('li');
    if(view==='wait')row.append(element('span',String(i+1)));
    row.append(element('bdi',p.name));
    if(p.role==='player'){
      row.append(element('span',p.ready?'Ready':'Awaiting ready'));
      if(p.selected){const badge=element('span','Drawn');badge.className='chosen';row.append(badge);}
    }
    return row;
  }));
  $('people').scrollTop=top;
}
function summary(last){
  $('last').hidden=!last;
  $('lastTitle').textContent=last?.title||'';
  $('lastTime').textContent=last?'Closed '+local.format(new Date(last.closed))+' UK · Totals at close':'';
  $('totals').replaceChildren();
  if(!last)return;
  for(const [k,text] of [['players','Players'],['watchers','Watching'],['waiting','Waiting'],['ready','Ready'],['selected','Drawn']]){
    const tile=element('div');tile.append(element('strong',last[k]),text);$('totals').append(tile);
  }
}
function render(result){
  if(result.lobby?.id!==lobby?.id){
    view='player';$('setup').reset();$('people').replaceChildren();$('picked').replaceChildren();
    document.querySelector('details').open=false;
  }
  lobby=result.lobby;
  const sent=lobby?.publication==='sent';
  $('desk').hidden=false;$('gate').hidden=true;
  $('updated').textContent='Updated '+clock.format(new Date())+' UK'+(lobby?' · Every 20s':'');
  $('state').textContent=!lobby?'No active lobby':sent?(lobby.locked?'Entry locked':'Entry open'):
    lobby.publication==='draft'?'Private draft':lobby.publication==='sending'?'Sending…':'Check delivery';
  $('createPanel').hidden=!!lobby;
  $('session').hidden=!lobby;
  $('preview').hidden=sent;
  $('attendance').hidden=!sent;
  $('jump').hidden=!sent;
  $('controls').hidden=!sent;
  $('invite').hidden=sent;
  $('publish').hidden=lobby?.publication!=='draft';
  const target=sent?$('sentPreview'):$('preview');
  const article=$('copy').closest('article');
  if(article.parentElement!==target)target.insertBefore(article,target.querySelector('small'));
  invitation();summary(result.last);
  if(!lobby){$('game').replaceChildren();return;}
  $('game').textContent=lobby.title;
  $('expiry').textContent='Up to '+lobby.capacity+(lobby.capacity===1?' player':' players')+' · Ends '+local.format(new Date(lobby.expires))+' UK';
  $('endNote').hidden=lobby.publication==='draft';
  $('close').textContent=lobby.publication==='draft'?'Discard draft':'End lobby';
  $('delivery').textContent=({
    draft:'Review the invitation before sending it once to Pineapple Games Test.',
    sending:'Waiting for confirmation. Check the test topic before taking further action.',
    unknown:'Delivery unconfirmed. Check Pineapple Games Test. This invitation won’t be resent automatically.'
  })[lobby.publication]||'';
  if(!sent)return;
  $('registration').textContent=lobby.locked?'Entry locked':'Entry open';
  $('lock').textContent=lobby.locked?'Unlock entry':'Lock entry';
  $('lockNote').textContent=lobby.locked?'Players can still get ready or leave. The waiting list resumes when you unlock entry.':
    'If a place opens, the first person waiting moves into the game. Lock entry to pause new sign-ups and promotions.';
  $('readyNote').textContent=eligible()+' ready for the next draw · '+lobby.people.filter(p=>p.selected).length+' already drawn';
  $('winner').hidden=!lobby.picked;
  if($('picked').textContent!==(lobby.picked||''))$('picked').textContent=lobby.picked||'';
  attendees();
}
async function run(action,quiet=false){
  if(busy||action!=='read'&&stale)return;
  let payload={action};
  if(action==='create'){
    if(lobby)return;
    const title=$('title').value.trim();
    if(!title){say('Enter a game name.');$('title').focus();return;}
    payload={action,title,capacity:Number($('capacity').value)};
  }else if(action!=='read'){
    if(!lobby)return;
    if(action==='publish'&&(lobby.publication!=='draft'||!confirm('Send one invitation for “'+lobby.title+'” to Pineapple Games Test now?')))return;
    if(action==='close'&&!confirm(lobby.publication==='draft'?'Discard this private draft?':'End this lobby and clear all names? You’ll keep the attendance totals.'))return;
    if(action==='reset'&&!confirm('Clear all ready marks? Tell players to tap Ready again. Previous picks stay recorded.'))return;
    payload={action,id:lobby.id,revision:lobby.revision};
  }
  const token=generation;
  busy=true;controls();
  if(!quiet)say(action==='publish'?'Sending the invitation…':'');
  try{
    const result=await lobbyRequest(payload);
    if(token!==generation)return;
    if(!result||!('lobby' in result))throw Error();
    stale=false;render(result);
    if(!quiet)say(({create:'Draft saved. Review it before posting.',reset:'Ready marks cleared.',close:'Lobby closed.'})[action]||'');
  }catch(e){
    if(token!==generation)return;
    if(e.message==='signin'||e.message==='denied'){scrub();return;}
    if(lobby) {
      $('people').replaceChildren();
      $('picked').replaceChildren();
      $('attendance').hidden=$('controls').hidden=$('jump').hidden=true;
      lobby={...lobby,people:[],picked:null};
    }
    stale=true;
    $('state').textContent='Refresh required';$('updated').replaceChildren();
    say(e.message==='conflict'?'The lobby has changed. Refresh before continuing.':
      action==='publish'?'Delivery unconfirmed. Check the test topic and refresh before doing anything else.':
      action==='read'?'Couldn’t load the current lobby. Check your connection and refresh.':
      'Update unconfirmed. Refresh to check the latest lobby.');
  }finally{
    if(token===generation){busy=false;controls();}
  }
}
$('setup').onsubmit=e=>{e.preventDefault();run('create');};
$('title').oninput=$('capacity').oninput=invitation;
$('refresh').onclick=()=>run('read');
for(const action of ['publish','close','pick','reset'])$(action).onclick=()=>run(action);
$('lock').onclick=()=>run(lobby?.locked?'unlock':'lock');
for(const el of filters)el.onclick=()=>{
  if(!lobby)return;
  view=el.dataset.view;$('people').scrollTop=0;attendees();
};
function poll(){if(lobby&&!stale&&!document.hidden)run('read',true);}
setInterval(poll,20000);
document.addEventListener('visibilitychange',poll);
window.addEventListener('storage',e=>{if(!e.newValue&&(!e.key||e.key==='pineapple.community.auth.v1'))scrub();});
window.addEventListener('pagehide',scrub);
window.addEventListener('pageshow',e=>{if(e.persisted)run('read');});
run('read');
