import {releaseRequest,releaseHubRequest as hubRequest,healthRequest} from './bot-calendar-session.js?v=release1';
import {overviewData} from './bot-overview.js?v=9';

const $=id=>document.getElementById(id);
const make=(tag,text='',style='')=>{
  const node=document.createElement(tag);
  if(style)node.className=style;
  node.textContent=text;return node;
};
const link=(url,label)=>{
  const a=make('a',label);
  a.href=url;return a;
};
const button=(text,style,run)=>{
  const el=make('button',text,style);el.type='button';el.onclick=run;return el;
};
function badge(text,tone){
  const el=make('span',text,'rc-badge');el.dataset.tone=tone;return el;
}
const join=(...parts)=>parts.filter(Boolean).join(' · ');
const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});
const stamp=value=>Number.isFinite(new Date(value).getTime())&&value?fmt.format(new Date(value))+' UK':'';
const markLabels={untested:'Not tested',work:'Needs work',tested:'Tested',ready:'Ready'};
const markColors={untested:'off',work:'review',tested:'test',ready:'ok'};
// Destinations are local constants. Never use links or markup from a passing
// database record, failed post, owner note or health service.
const schedules='bot-management.html#automation';
const targets={
  photo:['Daily Themes','daily-theme-picker.html?posting=rules#postControls','Theme controls'],
  teaser:['Morning Glory','bot-teaser-week.html','Morning planner'],
  paper:['Daily Pineapple','bot-management.html#edition','Edition settings'],
  quickie:['Scotty’s Quickie','bot-management.html#quickie','Quickie settings'],
  announcement:['Game announcements','bot-sunday.html','Sunday plan'],
  games:['Scheduled games','bot-host-console.html','Live host controls'],
  polls:['Game polls','telegram-poll-builder.html?view=results','Poll history'],
  events:['Club preparation','attendance-weekly-test.html?clubs=1','Weekly mode'],
  attendance:['Attendance polls','attendance-weekly-test.html#attendanceMonitor','Review or cancel'],
  lobby:['Game lobby','bot-lobby.html','Lock or end lobby'],
  welcome:['Welcomes','bot-welcome.html','Welcome settings'],
  faq:['Group FAQ','bot-welcome.html#faq','FAQ settings'],
  chat:['Main Chat replies','bot-personality.html#telegram','Test chat settings'],
  menus:['Built-in menus','bot-management.html#overview','Command guide'],
  commands:['Custom commands','bot-commands.html','Manage commands'],
  review:['Sunday Review','bot-sunday.html','Change weekly mode']
};
const alertPaths={
  themes:['daily-theme-picker.html?posting=rules#postHistory','Posting history'],
  teasers:targets.teaser.slice(1),daily:targets.paper.slice(1),quickie:targets.quickie.slice(1),
  games:['bot-game-week.html#queue','Game queue'],announcements:targets.announcement.slice(1),
  polls:targets.polls.slice(1),attendance:targets.attendance.slice(1),sunday:targets.review.slice(1)
};
const checkTitles={
  database:'Database',telegram:'Telegram bot',webhook:'Telegram connection',schedules:'Schedules',
  artwork:'Artwork',delivery:'Delivery'
};
const nextSteps={
  database:['#backup','Backup and recovery'],telegram:['bot-management.html','Open Bot Hub'],
  webhook:['bot-management.html','Open Bot Hub'],schedules:[schedules,'Schedule controls'],
  artwork:['game-artwork-library.html','Artwork library'],delivery:['bot-management.html#postingHistory','Posting activity'],
  games:['bot-game-week.html#queue','Game queue'],planning:['bot-sunday.html','Review the week']
};
const healthLabels={ok:'Passed',review:'Review',error:'Problem',unknown:'Unchecked'};
let board=null,main=null,games=null,health=null,view=null,destroyBackups=null;
let tab='',generation=0,busy=false,editing=null,blocked=false,checked='';
const chosen=()=>['#backup','#release'].includes(location.hash)?location.hash.slice(1):'health';
const status=(text,tone='')=>{$('status').textContent=text;$('status').dataset.tone=tone;};
function validate(data){
  if(data?.ok!==true||!Array.isArray(data.rows)||!data.rows.every(r=>
    r&&Object.hasOwn(targets,r.feature)&&Object.hasOwn(markLabels,r.stage)&&
    typeof r.note==='string'&&Array.from(r.note).length<=240&&Number.isSafeInteger(r.revision)&&r.revision>0&&stamp(r.updated))||
    new Set(data.rows.map(r=>r.feature)).size!==data.rows.length)throw Error('unavailable');
  return data;
}
function disposeBackups(){
  destroyBackups?.();destroyBackups=null;$('backup').replaceChildren();
}
function closeReview(){
  if($('review').open)$('review').close();
  editing=null;$('reviewNote').value='';$('reviewTitle').textContent=$('problem').textContent='';
}
function lock(state){
  busy=state;
  for(const id of ['retry','run','reloadFeatures','filter','stage','reviewNote','cancel'])$(id).disabled=state;
  $('save').disabled=state||blocked;
  for(const el of $('features').querySelectorAll('button'))el.disabled=state||blocked;
}
function reset(denied=false){
  generation++;disposeBackups();closeReview();
  board=main=games=health=view=null;blocked=false;checked='';tab='';
  for(const id of ['health','release','backup'])$(id).hidden=true;
  for(const id of ['checks','summary','alerts','progress','features'])$(id).replaceChildren();
  $('lastBackup').textContent='Check backups →';
  $('login').hidden=!denied;$('retry').hidden=false;lock(false);
  status(denied?'Sign in as owner to open this page.':'Couldn’t check owner access. Try again.','alert');
}
const denied=e=>['denied','signin'].includes(e?.message);
const mark=feature=>board.rows.find(r=>r.feature===feature)||{feature,stage:'untested',note:'',revision:0};
const bit=flag=>flag===true?'On':flag===false?'Off':'Check';
const launchClock={photo:'themes',teaser:'teasers',games:'games',announcement:'games',quickie:'quickie',polls:'polls',paper:'daily'};
const currentJob=feature=>['games','announcement'].includes(feature)?games?.jobs?.games:main?.jobs?.[launchClock[feature]];
function describe(feature){
  const row=view.rows.find(r=>r.feature===feature);
  const channel=main?.community,mode=board.clubMode;
  const item={test:'Check',live:'Test only',detail:'',action:null};
  if(row){
    item.test=row.state==='Live'?'Running':row.state;
    item.live=row.live==='—'?'Planning only':row.live;
    item.detail=join(row.at==='—'?'':row.at,row.note);
  }
  if(feature==='review'){
    item.test='Planning';item.detail=join(row.state,item.detail,'Switch areas to Manual to stop new suggestions.');
  }
  if(feature==='polls'){
    item.test=main?.pollsEnabled===false?'Off':bit(main?.jobs?.polls);
    item.detail=view.others[0][1]||'Check the poll queue.';
  }
  if(feature==='announcement')item.detail=join(item.detail,'Shares the scheduled games switch.');
  if(feature==='games')item.detail=join(item.detail,'Also controls announcements.');
  if(feature==='attendance'){
    item.test=view.others[1][1]==='Check'?'Check':view.others[1][1].startsWith('Needs')?'Review':'Test topic';
    item.detail='Attendance polls stay open. Cancel queued or held batches separately.';
  }
  if(feature==='events'){
    item.test=mode==='auto'?'Auto':mode==='manual'?'Manual':'Check';
    item.detail='Weekly club preparation. Independent socials stay manual.';
    if(mode==='auto')item.action='pause';
  }
  if(feature==='lobby'){
    item.test=({closed:'Closed',draft:'Draft',sent:board.lobbyLocked?'Locked':'Open',sending:'Sending'})[board.lobby]||'Check';
    item.detail='Manage invites and entries in Pineapple Games.';
  }
  if(['chat','welcome','faq'].includes(feature)){
    item.test=bit(channel?.[{chat:'chatEnabled',faq:'faqEnabled',welcome:'enabled'}[feature]]);
    item.detail=({chat:'Direct mentions and replies in Main Chat.',faq:'FAQ buttons and /faq in Pineapple Games.',welcome:'New member greetings in Main Chat.'})[feature];
    if(item.test==='On')item.action='pause';
  }
  if(feature==='menus'){
    item.test=bit(board.menusEnabled);
    item.detail='Test menus, rules, links and event commands. The FAQ and custom replies have separate controls.';
    item.action=board.menusEnabled===true?'pause':board.menusEnabled===false?'resume':null;
  }
  if(feature==='commands'){
    const count=n=>Number.isSafeInteger(n)&&n>=0?n>0?n+' on':'Off':'Check';
    item.test=count(board.commands?.test);item.live=count(board.commands?.live);
    item.detail='Use Command Manager to disable one command at a time.';
    if(board.commands?.test>0||board.commands?.live>0)item.action='pause';
  }
  if(currentJob(feature)===true){
    if(feature==='paper'&&!Number.isSafeInteger(main?.paper?.revision))return item;
    item.action='pause';
  }
  return item;
}
function liveEnabled(item){return item.live==='On'||/^[1-9]\d* on$/.test(item.live);}
function showHealth(){
  const current=health?.ok===true&&stamp(health.checkedAt)&&Array.isArray(health.checks)?health:null;
  const checks=Object.entries(checkTitles).map(([id,label])=>{
    const r=current?.checks.find(x=>x?.id===id);
    return r&&Object.hasOwn(healthLabels,r.state)&&typeof r.detail==='string'&&r.detail.trim()
      ? {id,label:r.label||label,state:r.state,detail:r.detail}
      : {id,label,state:'unknown',detail:'No reading available. Run checks again.'};
  });
  const g=games?.overview;
  const game=view.rows.find(r=>r.feature==='games');
  const active=games?.jobs?.games;
  const missed=active===true&&g?.game?.notice==='missed';
  const unavailable=!g||typeof active!=='boolean'||!Array.isArray(g.alerts);
  const issues=Array.isArray(g?.alerts)&&g.alerts.length>0;
  checks.push({id:'games',label:'Game schedules',state:unavailable?'unknown':
    issues||missed||game.state==='Check'?'review':'ok',
    detail:unavailable?'The game schedule or its delivery checks could not be read.':
      join(active?'Game schedule on':'Game schedule paused',missed?'Announcement missed':'',
        issues?'Check game deliveries below':'',game.note)});
  const plan=view.rows.find(r=>r.feature==='review');
  const draftTotal=view.drafts.reduce((sum,row)=>sum+row.total,0);
  checks.push({id:'planning',label:'Weekly plan',state:!g||!main?.overview?'unknown':
    plan.state==='Check'||draftTotal?'review':'ok',
    detail:join(plan.note,draftTotal?draftTotal+' awaiting review':'')});
  const review=checks.filter(x=>x.state!=='ok').length;
  const count=view.alerts.length;
  const partial=view.partial||view.unchecked;
  $('summary').dataset.tone=review||count||partial?'review':'ok';
  $('summary').replaceChildren(make('strong',join(
    review?review+' of '+checks.length+' to review':checks.length+' checks passed',
    count?count+' delivery '+(count===1?'alert':'alerts'):''
  )),make('small',join(current?'Checked '+stamp(current.checkedAt):'Primary health service unavailable',
    partial?'Some delivery checks are missing':'')));
  $('checks').replaceChildren();
  const order={error:0,review:1,unknown:2,ok:3};
  for(const {id,label,state,detail} of checks.sort((a,b)=>order[a.state]-order[b.state])){
    const card=make('div','','rc-check'),title=make('div','','rc-title');
    card.dataset.check=id;
    title.append(make('h3',label),badge(healthLabels[state],state));
    card.append(title,make('p',detail));
    if(state!=='ok')card.append(link(...nextSteps[id]));
    $('checks').append(card);
  }
  $('alerts').replaceChildren();
  if(count)$('alerts').append(make('h3','Delivery alerts'));
  for(const {label,reason,area,due} of view.alerts){
    const [url,text]=alertPaths[area]||nextSteps.delivery;
    const item=link(url,label);
    item.append(make('small',join(stamp(due),reason)),make('b',text+' →'));
    $('alerts').append(item);
  }
  $('lastBackup').textContent=(board.latestBackup?'Backup · '+stamp(board.latestBackup):'Check backups')+' →';
}
function renderFeatures(){
  const pick=$('filter').value,root=$('features');
  root.replaceChildren();
  let ready=0,live=0,work=0,unknown=0;
  for(const [feature,[name,url,action]] of Object.entries(targets)){
    const info=describe(feature),entry=mark(feature),enabled=liveEnabled(info);
    if(entry.stage==='ready')ready++;
    if(entry.stage==='work')work++;
    if(enabled)live++;
    if(info.live==='Check')unknown++;
    if(pick!=='all'&&(pick==='live'?!enabled:pick!==entry.stage))continue;
    const card=make('div','','rc-card'),about=make('div','','rc-about'),state=make('div','','rc-line');
    card.dataset.feature=feature;
    const tone=value=>value==='Check'||value==='Review'||value==='Missed'?'review':
      ['Off','Paused','Closed','Test only','Planning only'].includes(value)?'off':'test';
    state.append(badge('Test · '+info.test,tone(info.test)),badge('Live · '+info.live,enabled?'review':tone(info.live)));
    about.append(make('h3',name),make('p',info.detail,'hint'),state);
    const actions=make('div','','rc-actions');
    const show=button(markLabels[entry.stage]+' · Edit','secondary',()=>openReview(feature));
    show.setAttribute('aria-label','Review '+name+' · '+markLabels[entry.stage]);
    show.dataset.stage=entry.stage;
    actions.append(link(url,action+' →'),show);
    if(info.action){
      const pause=button(info.action==='resume'?'Resume in Test':
        feature==='commands'?'Pause all custom':feature==='events'?'Pause prep':'Pause',
      info.action==='resume'?'secondary':'rc-pause',()=>change(feature,info.action));
      pause.setAttribute('aria-label',(info.action==='resume'?'Resume ':'Pause ')+name);
      actions.append(pause);
    }
    card.append(about,actions);
    if(entry.revision){
      const record=make('div','','rc-line rc-record');
      record.append(badge(markLabels[entry.stage],markColors[entry.stage]),make('small','Reviewed '+stamp(entry.updated)));
      if(entry.note)record.append(make('div',entry.note,'rc-note'));
      card.append(record);
    }
    const feedback=make('div','','rc-msg');feedback.setAttribute('role','status');card.append(feedback);
    root.append(card);
  }
  if(!root.children.length)root.append(make('p',pick==='live'&&unknown?'Check unconfirmed settings before assuming Live is off.':'No features match this filter.','hint'));
  $('progress').textContent=join(ready+' of '+Object.keys(targets).length+' ready',work===1?'1 needs work':work+' need work',live+' in Live',unknown?unknown+' Live settings unconfirmed':'');
}
function message(feature,text,error=false){
  const card=$('features').querySelector('[data-feature="'+feature+'"]');
  if(card){
    const feedback=card.querySelector('.rc-msg');
    feedback.textContent=text;feedback.dataset.error=String(error);
  }
  status(text,error?'alert':'ok');
}
function openReview(feature){
  if(busy||blocked)return;
  editing=mark(feature);
  $('reviewTitle').textContent=targets[feature][0];
  $('stage').value=editing.stage;
  $('reviewNote').value=editing.note;
  $('problem').textContent='';
  $('review').showModal();
}
async function saveReview(e){
  e.preventDefault();
  if(busy||blocked||!editing)return;
  const {feature,revision}=editing;
  const stage=$('stage').value,note=$('reviewNote').value.trim();
  const id=generation;
  lock(true);$('problem').textContent='Saving…';
  try{
    const data=await releaseRequest({action:'mark',feature,stage,note,revision});
    if(id!==generation)return;
    if(data?.invalid){$('problem').textContent='Check the status and note, then try again.';return;}
    if(data?.conflict)throw Error('conflict');
    const saved=validate(data).rows.find(r=>r.feature===feature);
    if(!saved||saved.revision!==revision+1||saved.stage!==stage||saved.note!==note)throw Error();
    board=data;
    closeReview();renderFeatures();
    message(feature,targets[feature][0]+' review saved. Group settings unchanged.');
    $('features').querySelector('[data-feature="'+feature+'"] [data-stage]')?.focus({preventScroll:true});
  }catch(e){
    if(id!==generation)return;
    if(denied(e))return reset(true);
    blocked=true;
    $('problem').textContent=(e.message==='conflict'?'Changed elsewhere.':'Save unconfirmed.')+
      ' Copy your note, then close this window and refresh.';
    status('Refresh to check the saved reviews.','alert');
  }finally{if(id===generation)finish();}
}
const impacts={
  photo:'This stops the shared photo schedule, including Live if selected.',
  teaser:'An open morning round could miss its hint or reveal.',
  games:'This pauses scheduled games and their announcements. An active round could miss updates.',
  announcement:'This pauses both announcements and scheduled games. An active round could miss updates.',
  quickie:'This cancels pending Quickies and any unsent answer.',
  paper:'Pending approvals return to drafts. In-progress editions may be held.',
  polls:'Scheduled game polls and automatic results will wait. Attendance is separate.',
  welcome:'Automatic greetings will stop. FAQ settings stay unchanged.',
  faq:'Members will lose access to the FAQ. Welcomes stay unchanged.',
  chat:'Banter in the test group will stop.',
  menus:'This affects built-in Test menus, help, rules, events and links. FAQ, games, custom commands and Live stay unchanged.',
  commands:'Every custom command in BOTH Test and Live will be disabled. Re-enable them individually in Command Manager.',
  events:'Future automatic club preparation will stop. Existing posts and attendance batches stay queued.'
};
async function readState(id){
  const data=validate(await releaseRequest({action:'read'}));
  if(id!==generation)return;
  let pair;
  try{pair=await hubRequest('both',{action:'read'},{includeThemeSettings:true});}
  catch(e){if(denied(e))throw e;}
  if(id!==generation)return;
  board=data;main=pair?.[0]||null;games=pair?.[1]||null;
  try{view=overviewData(main,games);}
  catch{main=games=null;view=overviewData(null,null);}
  checked=stamp(Date.now());
  blocked=false;
}
async function change(feature,action){
  if(busy||blocked||describe(feature).action!==action||!Object.hasOwn(impacts,feature))return;
  const name=targets[feature][0],resume=action==='resume';
  if(!confirm((resume?'Resume ':'Pause ')+name+'?\n\n'+impacts[feature]+(resume?'':' Posts already in progress may still arrive.')))return;
  const id=generation;
  lock(true);message(feature,'Checking the change…');
  try{
    const clock=launchClock[feature];
    if(clock){
      const side=clock==='games'?'games':'main';
      const payload=feature==='paper'?{action:'paper_stop',feature:'daily',settings:null,revision:main.paper.revision}:
        {action:'pause',feature:clock};
      const results=await hubRequest(side,payload);
      if(results?.[side==='main'?0:1]?.jobs?.[clock]!==false)throw Error();
    }else validate(await releaseRequest({action,feature}));
    if(id!==generation)return;
    await readState(id);
    if(id!==generation)return;
    renderFeatures();
    const stopped=clock?currentJob(feature)===false:
      feature==='menus'?board.menusEnabled===resume:
      feature==='commands'?board.commands?.test===0&&board.commands?.live===0:
      feature==='events'?board.clubMode==='manual':describe(feature).test==='Off';
    if(!stopped)throw Error();
    message(feature,name+(resume?' resumed in Test.':' paused.')+(feature==='events'?' Existing batches remain queued.':''));
  }catch(e){
    if(id!==generation)return;
    if(denied(e))return reset(true);
    blocked=true;message(feature,'Change unconfirmed. Refresh before trying again.',true);
  }finally{if(id===generation)finish();}
}
function finish(){
  lock(false);
  if(chosen()!==tab&&!$('review').open)navigate();
}
async function navigate(){
  if(busy)return;
  const next=chosen(),id=++generation;
  lock(true);closeReview();disposeBackups();tab=next;
  $('login').hidden=$('retry').hidden=true;
  document.querySelectorAll('header nav a').forEach(a=>{
    if(a.hash==='#'+tab)a.setAttribute('aria-current','page');
    else a.removeAttribute('aria-current');
  });
  for(const key of ['health','backup','release'])$(key).hidden=key!==tab||!board;
  status(tab==='health'?'Checking bot health…':'Checking owner access…');
  try{
    if(tab==='backup'){
      const data=validate(await releaseRequest({action:'read'}));
      if(id!==generation)return;
      const {mountBackups}=await import('./bot-backups.js?v=1');
      if(id!==generation)return;
      board=data;
      if(chosen()!==tab)return;
      $('backup').hidden=false;
      status('Owner access confirmed.');
      destroyBackups=mountBackups($('backup'),()=>{if(id===generation)reset(true);},
        ()=>{if(id===generation)status('Refresh the feature list after recovery.');});
      return;
    }
    await readState(id);
    if(id!==generation||chosen()!==tab)return;
    if(tab==='health'){
      health=null;
      try{const result=await healthRequest();if(id!==generation)return;health=result;}
      catch(e){if(denied(e))throw e;}
      if(id!==generation)return;
      showHealth();
    }else renderFeatures();
    $(tab).hidden=false;
    status(view.partial?'Some schedules could not be checked.':(tab==='health'?'Checks finished.':'Checked '+checked),
      view.partial?'alert':'');
  }catch(e){
    if(id===generation)reset(denied(e));
  }finally{if(id===generation)finish();}
}
$('filter').onchange=()=>{if(board&&!busy&&tab==='release'){renderFeatures();lock(false);}};
$('retry').onclick=$('run').onclick=$('reloadFeatures').onclick=navigate;
$('reviewForm').onsubmit=saveReview;
$('cancel').onclick=closeReview;
$('review').oncancel=e=>{e.preventDefault();if(!busy)closeReview();};
window.addEventListener('hashchange',navigate);
window.addEventListener('pagehide',()=>reset());
window.addEventListener('pageshow',e=>{if(e.persisted)navigate();});
window.addEventListener('storage',e=>{
  if((!e.key||e.key==='pineapple.community.auth.v1')&&!e.newValue)reset(true);
});
navigate();
