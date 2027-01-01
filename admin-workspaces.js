(()=>{
const themeHub=['daily-theme-picker.html?plan=week','Daily Theme Hub','Choose photo themes, plan the week and set weekday rules','📸'];
const dash=document.getElementById('dashboard');if(!dash)return;let done=false;function setup(){if(done||dash.hidden||!dash.querySelector('#creative-studio'))return;done=true;observer.disconnect();const groups=['Games','Creative','Schedule','Community','Admin'];const nav=document.createElement('nav');nav.id='hubWorkspaceNav';nav.setAttribute('aria-label','Admin workspaces');
/* Owner-only navigation grouping. Move the existing links rather than adding duplicate controls. */
const mg=dash.querySelector('.management').closest('.hub-section');
const mgGrid=mg.querySelector('.grid');
const scheduleHub=document.getElementById('bot-hub-heading').closest('.hub-section');
const scheduleBody=scheduleHub.querySelector('.hub-body');
const botGrid=scheduleBody.querySelector('.grid');
const existing=new Map();
for(const tile of [...mgGrid.querySelectorAll(':scope > a.tile'),...botGrid.querySelectorAll(':scope > a.tile')]){
  const key=tile.getAttribute('href');
  if(existing.has(key)){tile.remove();continue}
  existing.set(key,tile);
}
function take(href,title,desc,icon){
  let tile=existing.get(href);
  if(tile){existing.delete(href);if(title)tile.querySelector('strong').textContent=title;if(desc)tile.querySelector('small').textContent=desc;return tile}
  tile=document.createElement('a');tile.className='tile';tile.href=href;
  const emoji=document.createElement('span');emoji.textContent=icon||'🍍';
  const strong=document.createElement('strong');strong.textContent=title;
  const small=document.createElement('small');small.textContent=desc;
  const action=document.createElement('b');action.textContent='OPEN →';
  tile.append(emoji,strong,small,action);return tile;
}
function compactLink(item){
  const tile=take(...item);
  tile.classList.remove('tile');
  tile.classList.add('schedule-tool-link');
  // Keep the original anchor, destination and ID, but remove oversized decorative actions.
  for(const child of [...tile.children])if(child.matches('span,b'))child.remove();
  const arrow=document.createElement('span');arrow.className='schedule-arrow';arrow.setAttribute('aria-hidden','true');arrow.textContent='›';tile.append(arrow);
  return tile;
}
function section(id,title,items){
  const area=document.createElement('section');area.id=id;area.className='schedule-bot-group';
  const heading=document.createElement('h3');heading.textContent=title;
  const links=document.createElement('div');links.className='schedule-links';for(const item of items)links.append(compactLink(item));area.append(heading,links);return area;
}
const today=section('schedule-today','Today & This Week',[
  ['community-planning.html?view=today','Open Today’s Dashboard','Today’s games, themes and posting materials']
]);
const groupsSchedule=document.createElement('div');groupsSchedule.className='schedule-workspace-grid';
groupsSchedule.append(
  section('schedule-planning','Planning',[
    ['community-planning.html','Master Calendar','See the full calendar and upcoming week'],
    ['community-planning.html?view=prepare','Manual Weekly Game Planner','Prepare games for manual hosting'],
    ['community-planning.html?view=games','Games Schedule','Plan scheduled games'],
    themeHub,
    ['schedule.html','Public Schedule','View the member-facing calendar']
  ]),
  section('schedule-posts','Automated Posting',[
    ['bot-sunday.html','Sunday Review','Review the week and choose how themes, Morning Glory and games run'],
    ['bot-game-week.html','Automated Weekly Games','Prepare and approve seven test games'],
    ['bot-teaser-week.html','Morning Glory','Generate, review and schedule questions for 07:00–10:00 UK'],
    ['bot-management.html#automation','Bot schedules & controls','Check destinations, pause or resume actual schedules'],
    ['attendance-weekly-test.html','Who’s Going?','Attendance polls stay open · Posting history'],
    ['telegram-poll-builder.html','Game Polls & Quiz Series','Manual or automatic results · Send now or schedule'],
    ['community-planning.html?view=clubs&packs=1','Weekly Event Lists','Next month’s club events and socials in date order'],
    ['bot-management.html#edition','The Daily Pineapple','Prepare scheduled editions']
  ]),
  section('schedule-live','Live Hosting',[
    ['bot-host-console.html','Live Host Dashboard','Control live rounds, guesses and bot banter'],
    ['bot-lobby.html','Live Lobby','Players, spectators and ready checks'],
    ['bot-lock-in.html','Lock In or Pass','Prepare and schedule clues in Games Test'],
    ['bot-management.html#quickie','Scotty’s Quickie','Manual rounds and automatic surprises']
  ]),
  section('schedule-settings','Bot Settings',[
    ['bot-posting-settings.html','Draft posting planner','Try out times on this device. Bot schedules stay unchanged.'],
    ['bot-personality.html','Personality Studio','Control Main Chat replies in Test and practise the bot’s tone'],
    ['bot-messages.html','Message Editor','Edit, preview and test bot messages'],
    ['bot-welcome.html','Welcome & FAQ','Welcome messages and FAQ settings'],
    ['bot-management.html#activity','Game activity','Review live, held and recently finished games'],
    ['bot-management.html','Bot Status & Emergency Controls','Check bot health, schedules and pause controls']
  ])
);
botGrid.replaceWith(today,groupsSchedule);
// The owner workspace already has an authenticated session. Reuse its
// access token without requesting another sign-in or rotating credentials.
const glance=document.createElement('div');
glance.className='bot-overview';glance.hidden=true;
glance.setAttribute('role','region');glance.setAttribute('aria-label','Automation at a glance');
today.before(glance);
let glanceId=0,sessionEnded=false;
function hasSession(){
  if(sessionEnded)return false;
  try{return !!JSON.parse(localStorage.getItem('pineapple.community.auth.v1'))?.refreshToken;}
  catch{return false;}
}
function hideGlance(){glanceId++;glance.replaceChildren();glance.hidden=true;}
async function loadGlance(){
  hideGlance();
  const id=glanceId;
  if(active!=='Schedule'||dash.hidden||!hasSession()||typeof auth==='undefined'||!auth?.access_token||
     auth.user?.id!=='b5646017-ed08-4ee0-8979-bf80fa0b070e'||
     !['https://thepineapplelounge.co.uk','https://www.thepineapplelounge.co.uk'].includes(location.origin))return;
  const session=auth;
  const current=()=>id===glanceId&&active==='Schedule'&&!dash.hidden&&session===auth&&hasSession();
  const url='https://gbmsovbnvokdqxvihyek.supabase.co/rest/v1/rpc/pine_hub_v1';
  const games='https://iiykbpyfgqnzuhapvubp.supabase.co/functions/v1/pineapple-hub-clock-owner';
  const read=async endpoint=>{
    const headers={'Content-Type':'application/json',Authorization:'Bearer '+session.access_token};
    if(endpoint===url)headers.apikey=key;
    const r=await fetch(endpoint,{method:'POST',body:JSON.stringify({action:'read'}),headers,
      credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(12000)});
    if(!r.ok)return null;
    const data=await r.json();
    return data?.jobs?data:null;
  };
  glance.hidden=false;
  glance.textContent='Checking automatic posts…';
  try{
    const [ui,main,game,themeSettings]=await Promise.all([
      import('./bot-overview.js?v=9'),read(url).catch(()=>null),read(games).catch(()=>null),
      import('./bot-calendar-session.js?v=hub6').then(m=>m.readThemeSettings({
        Authorization:'Bearer '+session.access_token, apikey:key
      })).catch(()=>null)
    ]);
    if(!current())return;
    if(!main&&!game)throw Error('Unavailable');
    ui.renderOverview(glance,main,game,{refresh:loadGlance,themeSettings});
  }catch{
    if(!current())return;
    const link=document.createElement('a');link.href='bot-management.html';
    link.textContent='Open Bot Hub to check the schedule';
    glance.replaceChildren(link);
  }
}
window.addEventListener('pagehide',hideGlance);
window.addEventListener('pageshow',e=>{if(e.persisted)loadGlance();});
window.addEventListener('storage',e=>{
  if((!e.key||e.key==='pineapple.community.auth.v1')&&!e.newValue){
    sessionEnded=true;
    hideGlance();
  }
});
new MutationObserver(()=>{if(dash.hidden)hideGlance();}).observe(dash,{attributes:true,attributeFilter:['hidden']});

document.getElementById('bot-hub-heading').textContent='Schedule & Bot';
const approvalTile=existing.get('community-planning.html?view=approvals');
existing.delete('community-planning.html?view=approvals');
for(const tile of existing.values()) mgGrid.append(tile);
const workspaces=buildOwnerPages(dash,mg,approvalTile,nav);
const entries=[...dash.children].filter(e=>!e.hidden).map(e=>{
  const h=e.querySelector(':scope > summary');
  let group='Admin';
  if(e===workspaces.community)group='Community';
  else if(h?.matches('.games'))group='Games';
  else if(h?.matches('.creative,.workshop,.animation'))group='Creative';
  else if(e===scheduleHub)group='Schedule';
  return [e,group];
});
dash.prepend(nav);
const unc=document.createElement('section');unc.id='unclassifiedArtwork';unc.innerHTML='<h2>Unclassified artwork</h2><p>Review custom artwork names and save them permanently before clearing browser data.</p><button type="button">Refresh custom names</button><div></div>';nav.after(unc);entries.push([unc,'Creative']);const organiser=document.getElementById('centralGameOrganiser');if(organiser){dash.querySelector('#creative-studio .hub-body').prepend(organiser);}const creativeBody=dash.querySelector('#creative-studio .hub-body');const creativeGrid=creativeBody.querySelector('.grid');const groupsUI=[['Games',a=>a.href.includes('organiser=1')],['Game Engines',()=>false],['Artwork',a=>/game-artwork-library/.test(a.href)],['Content',a=>/community-planning|game-prompt-maker/.test(a.href)],['PinePal media',a=>/pinepal-(media-factory|avatar-lab|encounter-lab)/.test(a.href)],['Audio & effects',a=>true]];const tabs=document.createElement('div');tabs.className='manager-tabs';const panes=groupsUI.map(([name])=>{const p=document.createElement('section');p.className='grid';p.hidden=true;return p});for(const a of [...creativeGrid.children]){const i=groupsUI.findIndex(([,test])=>test(a));panes[Math.max(0,i)].append(a)}creativeGrid.replaceWith(tabs,...panes);
const enginePane=panes[groupsUI.findIndex(([name])=>name==='Game Engines')];
enginePane.id='creativeEnginesPane';
const engineGallery=creativeBody.querySelector('#creativeEngineGallery');
if(engineGallery)enginePane.append(engineGallery);
else window.mountCreativeEngines?.();
const audioEditorLink=document.createElement('a');audioEditorLink.className='tile';audioEditorLink.href='game-media-lab.html?workspace=audio&v=20261217-7';audioEditorLink.innerHTML='<span>🎧</span><strong>Audio Editor &amp; Batch Tools</strong><small>Trim, fade, reverse and export audio without selecting a game.</small><b>OPEN →</b>';panes[panes.length-1].prepend(audioEditorLink);const bulkArtworkLink=document.createElement('a');bulkArtworkLink.id='creativeBulkArtworkShortcut';bulkArtworkLink.href='game-media-lab.html?artwork=match&v=20261215-ocr';bulkArtworkLink.style.cssText='display:block;box-sizing:border-box;width:100%;padding:15px 16px;margin:0 0 12px;border:2px solid #f59e0b;border-radius:12px;background:#fde047;color:#21152f;font-weight:800;text-decoration:none;text-align:center;line-height:1.35';bulkArtworkLink.textContent='📤 Bulk Upload & Assign Artwork';creativeBody.prepend(bulkArtworkLink);if(organiser){panes[0].querySelector('a[href*="organiser=1"]')?.remove();panes[0].append(organiser);organiser.style.gridColumn='1/-1'}entries.splice(entries.findIndex(e=>e[0]===unc),1);panes[groupsUI.findIndex(([name])=>name==='Artwork')].append(unc);unc.style.gridColumn='1/-1';const unclassifiedDetails=document.createElement('details');unclassifiedDetails.innerHTML='<summary>Review unclassified artwork</summary>';unc.before(unclassifiedDetails);unclassifiedDetails.append(unc);unclassifiedDetails.style.gridColumn='1/-1';groupsUI.forEach(([name],i)=>{const b=document.createElement('button');b.type='button';b.textContent=name;b.dataset.creativeTab=name;if(name==='Game Engines')b.setAttribute('aria-controls','creativeEnginesPane');b.onclick=()=>{panes.forEach((p,j)=>p.hidden=i!==j);[...tabs.children].forEach((t,j)=>t.setAttribute('aria-pressed',String(i===j)))};tabs.append(b)});const creativeQuery=new URLSearchParams(location.search);
(creativeQuery.get('creative')==='engines'&&creativeQuery.get('organiser')!=='1'?tabs.querySelector('[data-creative-tab="Game Engines"]'):tabs.firstChild).click();
const list=unc.lastElementChild;async function loadCustom(){list.textContent='Loading…';let local={};try{local=JSON.parse(localStorage.getItem('pineapple.artwork.unclassified')||'{}');const cloud=await PineMedia.catalogue();for(const r of cloud)if(r.description?.startsWith('Artwork classification: Unclassified'))local[r.game_id]=r.title;list.replaceChildren();for(const [id,name] of Object.entries(local)){const existing=cloud.find(r=>r.game_id===id);if(existing&&!existing.description?.startsWith('Artwork classification: Unclassified'))continue;const card=document.createElement('article'),img=document.createElement('img'),input=document.createElement('input'),kind=document.createElement('select'),day=document.createElement('select'),save=document.createElement('button'),msg=document.createElement('p');card.style.cssText='padding:12px;border:1px solid #ffffff40;margin:8px 0';img.style.cssText='width:180px;max-width:100%;display:block';img.alt=name;input.value=name;for(const n of ['Unclassified','Individual game','Weekly game theme'])kind.add(new Option(n,n));for(const n of ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'])day.add(new Option(n,n));day.hidden=true;kind.onchange=()=>day.hidden=kind.value!=='Weekly game theme';save.textContent='Save to catalogue';save.onclick=async()=>{if(!input.value.trim())return;save.disabled=true;try{const description='Artwork classification: '+kind.value+(kind.value==='Weekly game theme'?' — '+day.value:'');const result=await PineMedia.catalogue({game_id:id,title:input.value.trim(),description,published:false});if(!result.some(r=>r.game_id===id))throw Error('Save not verified');msg.textContent='Saved permanently — artwork retained';if(kind.value!=='Unclassified'){delete local[id];localStorage.setItem('pineapple.artwork.unclassified',JSON.stringify(local));}else{local[id]=input.value.trim();localStorage.setItem('pineapple.artwork.unclassified',JSON.stringify(local));}}catch(e){msg.textContent=e.message}finally{save.disabled=false}};card.append(img,input,kind,day,save,msg);list.append(card);(async()=>{for(const cue of ['thumbnail','thumbnail-alternative','thumbnail-christmas'])try{const u=await PineMedia.url(id,cue);if(u){img.src=u;break}}catch{}})()}if(!list.children.length)list.textContent='No unclassified names found on this device or in the saved catalogue.'}catch(e){list.textContent='Unable to load: '+e.message}}unc.querySelector('button').onclick=loadCustom;loadCustom();
// Open the same weekly planner from Creative, Schedule and Community.
const contentPane=panes[groupsUI.findIndex(([name])=>name==='Content')];
const questions=document.createElement('a');
questions.className='tile';
questions.href='bot-question-library.html';
questions.innerHTML='<span>❓</span><strong>Question Library</strong><small>Browse and import Daily Teaser and Scotty’s Quickie questions, or assign them to game engines.</small><b>OPEN →</b>';
const mixedBuilder=document.createElement('a');
mixedBuilder.className='tile';
mixedBuilder.href='bot-game-builder.html';
mixedBuilder.innerHTML='<span>🎛️</span><strong>Build a Game</strong><small>Mix questions and polls. Save templates, set timers and host your games.</small><b>OPEN →</b>';
contentPane.prepend(questions,mixedBuilder,take(...themeHub));
const gallery=enginePane.querySelector('#creativeEngineGallery');
if(gallery){
  const form=document.createElement('form');
  form.action='bot-question-library.html';
  form.style.cssText='display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:0 0 12px';
  const open=document.createElement('button');
  open.textContent='Question Library →';
  form.append(open);
  gallery.querySelector('.grid').before(form);
  import('./question-engines.mjs?v=1').then(({engines})=>{
    const picker=document.createElement('select');
    picker.name='engine';
    picker.style.cssText='max-width:100%;min-width:0;flex:1 1 210px';
    picker.setAttribute('aria-label','Show questions by engine');
    picker.append(new Option('All game engines',''),...engines.map(e=>new Option(e.name,e.id)));
    form.prepend(picker);
  }).catch(()=>{}); // The unfiltered link still works.
}
let active='Games';
try {
  // The catalogue adds ?games=Individual during startup, even on a plain
  // Admin Hub visit. Honour explicit deep links from the original navigation.
  const q=new URL(performance.getEntriesByType('navigation')[0]?.name||location.href).searchParams;
  active=q.get('organiser')==='1'?'Creative':q.get('workspace')||
    (q.has('games')||q.has('run')?'Games':localStorage.getItem('pineapple.admin.start')||localStorage.getItem('pineapple.admin.workspace')||'Games');
} catch {}
const hashTarget=()=>document.getElementById(location.hash.slice(1));
function hashWorkspace(){
  const target=hashTarget();
  if(!target)return;
  if(workspaces.admin.contains(target))return 'Admin';
  if(workspaces.community.contains(target))return 'Community';
  if(scheduleHub.contains(target))return 'Schedule';
  if(target.closest('#gamesWorkflow, #hostGamesPanel')||target.id==='community-workflow')return 'Games';
}
if(active==='Overview'||active==='To-Do')active='Admin';
if(active==='PinePals')active='Community';
if(active==='Schedule & Bot')active='Schedule';
active=hashWorkspace()||active;
if(!groups.includes(active))active='Games';
const finder=window.PineToolSearch?.mount(dash,nav,entries);
function show(name){
  active=name;
  finder?.select(name);
  for(const [e,g] of entries){
    e.classList.toggle('hub-tab-off',g!==name);
    if(g===name&&e.tagName==='DETAILS')e.open=true;
  }
  for(const b of nav.children)b.setAttribute('aria-pressed',String(b.dataset.workspace===name));
  const current=nav.querySelector('[aria-pressed="true"]');
  if(current)nav.scrollLeft=current.offsetLeft-(nav.clientWidth-current.offsetWidth)/2;
  try{localStorage.setItem('pineapple.admin.workspace',name)}catch{}
  const u=new URL(location.href);
  u.searchParams.set('workspace',name);
  if(name!=='Creative')u.searchParams.delete('organiser');
  if(hashWorkspace() && name!==hashWorkspace())u.hash='';
  history.replaceState(null,'',u);
  workspaces.activate(name);
  if(name==='Schedule')loadGlance();else hideGlance();
}
for(const name of groups){
  const b=document.createElement('button');
  b.type='button';b.dataset.workspace=name;
  b.textContent=name==='Schedule'?'Schedule & Bot':name;
  b.onclick=()=>show(name);nav.append(b);
}
dash.addEventListener('click',e=>{
  if(e.target.closest('#community-workflow a[href="#unifiedGames"],#pineTodoUnassigned'))show('Games');
});
show(active);
function jump(){
  const group=hashWorkspace();
  if(!group)return;
  if(group!==active)show(group);
  const target=hashTarget();
  if(!target)return;
  for(let el=target;el && el!==dash;el=el.parentElement)if(el.tagName==='DETAILS')el.open=true;
  if(target.id==='pineTodo' && !target.classList.contains('open'))target.querySelector('button').click();
  if(target.closest('#hostGamesPanel')?.hidden)document.getElementById('gameHostNav')?.click();
  requestAnimationFrame(()=>target.scrollIntoView({block:'start'}));
}
window.addEventListener('hashchange',jump);
jump();
}
const observer=new MutationObserver(setup);
observer.observe(dash,{childList:true,attributes:true,attributeFilter:['hidden']});
setup();
// Owner-only pages. Reuse existing anchors so destinations and listeners survive.
function buildOwnerPages(dash, management, approval, nav) {
  const make=(tag,cls,label)=>{
    const node=document.createElement(tag);
    if(cls)node.className=cls;
    if(label!=null)node.textContent=label;
    return node;
  };
  const byId=id=>document.getElementById(id);
  const compact=matchMedia('(max-width: 720px)');
  function page(id, label) {
    const root=make('div','pa-page');
    root.id=id;
    root.setAttribute('role','region');
    root.setAttribute('aria-label',label);
    const cols=make('div','pa-columns');
    root.append(cols);
    dash.append(root);
    return root;
  }
  const community=page('hubCommunityWorkspace','Community');
  const admin=page('hubTodoWorkspace','Admin');
  const folds=[];
  // Phone and desktop preferences are separate. Never persist account data here.
  function fold(root,id,title,expanded=false) {
    const box=make('details','pa-card');
    box.id=id;
    const head=make('summary','pa-heading');
    const label=make('span','',title);
    const badge=make('span','pa-badge');
    badge.hidden=true;
    head.append(label,badge);
    const body=make('div','pa-links');
    box.append(head,body);
    root.querySelector('.pa-columns').append(box);
    const key=()=> 'pineapple.admin.sections.v1.'+(compact.matches?'small.':'wide.')+id;
    function restore(){
      let value;
      try{value=localStorage.getItem(key())}catch{}
      const defaultOpen=root===admin ? expanded : !compact.matches||expanded;
      box.open=value?value==='open':defaultOpen;
    }
    restore();
    box.addEventListener('toggle',()=>{
      try{localStorage.setItem(key(),box.open?'open':'closed')}catch{}
    });
    folds.push(restore);
    return {box,head,body,badge};
  }
  compact.addEventListener('change',()=>folds.forEach(restore=>restore()));
  function setBadge(node,value){
    node.hidden=!value;
    node.textContent=value||'';
  }
  function row(area,source,title,note) {
    if(!source)return;
    const a=typeof source==='string'?make('a'):source;
    if(typeof source==='string')a.href=source;
    const name=title||a.querySelector('strong')?.textContent.trim().replace(/^[^\p{L}\p{N}]+/u,'')||'Open';
    const detail=note??a.querySelector('small')?.textContent.trim();
    a.removeAttribute('style');
    a.className='pa-link';
    const copy=make('span','pa-copy');
    copy.append(make('strong','',name));
    if(detail)copy.append(make('small','',detail));
    const value=make('span','pa-value');
    const arrow=make('span','pa-arrow',a.target==='_blank'?'↗':'›');
    arrow.setAttribute('aria-hidden','true');
    a.replaceChildren(copy,value,arrow);
    area.body.append(a);
    return value;
  }
  function move(area,box,href,...labels){
    return row(area,box.querySelector('a[href="'+href+'"]'),...labels);
  }
  function remaining(area,box) {
    for(const a of box.querySelectorAll('a[href]'))row(area,a);
    box.remove();
  }
  const pine=dash.querySelector('summary.pinepal').closest('details');
  const tools=byId('community-toolkit'),fitness=byId('health-fitness');
  const formLinks=dash.querySelector('summary.forms').closest('details');
  const workflow=dash.querySelector(':scope > .pine-workflow');
  const gamesBody=dash.querySelector('summary.games').closest('details').querySelector('.hub-body');
  if(workflow){
    workflow.id='community-workflow'; // Preserve existing bookmarks.
    workflow.querySelector('summary').textContent='Game workflow shortcuts';
    workflow.open=false;
    workflow.querySelector('a[href="daily-theme-picker.html"]')?.remove();
    const wrapper=make('div');wrapper.id='gamesWorkflow';
    wrapper.append(workflow);
    const browse=gamesBody.querySelector('#gameBrowseTop');
    if(browse)browse.after(wrapper);
    else gamesBody.prepend(wrapper);
    // Replace overlapping game preparation links, retaining the unique prompt tool.
    const prep=Array.from(gamesBody.querySelectorAll('details')).find(d=>d.querySelector(':scope > summary')?.textContent.includes('Game preparation shortcuts'));
    if(prep){
      for(const a of prep.querySelectorAll('a')){
        if(!Array.from(workflow.querySelectorAll('a')).some(w=>w.href===a.href)){
          workflow.querySelector('.pw-extra').append(a);
        }
      }
      prep.remove();
    }
  }
  const clubs=fold(community,'community-clubs','Clubs & Socials',true);
  const themes=fold(community,'community-themes','Daily Themes',true);
  const people=fold(community,'community-pinepals','PinePals & Membership');
  const toolkit=fold(community,'community-toolkit','Community Toolkit');
  const news=fold(community,'community-news-history','News & History');
  const achievements=fold(community,'community-achievements','Achievements');
  const activities=fold(community,'health-fitness','Activities');
  move(clubs,management,'community-planning.html?view=clubs','Club events','Manage upcoming nights and linked socials');
  move(clubs,management,'community-planning.html?view=socials','Scottish socials','Manage upcoming social events');
  move(clubs,management,'community-planning.html?view=organisers','Scottish organisers','Contacts and linked events');
  move(clubs,management,'community-planning.html?abroad=1','Clubs abroad','Trips, travellers and posts');
  row(clubs,'community-planning.html?view=clubs&packs=1','Weekly event lists','Review club and social announcements');
  row(clubs,'attendance-weekly-test.html','Who’s Going?','Attendance polls, upcoming batches and posting history · Test group');
  const picker=management.querySelector('a[href="daily-theme-picker.html"]');
  if(picker)picker.href=themeHub[0];
  row(themes,picker||themeHub[0],themeHub[1],themeHub[2]);
  row(themes,'daily-theme-picker.html?posting=rules','Weekday rules & history','Edit rotation durations and see previous posts');
  row(themes,'daily-theme-picker.html?ecclesia=themes','Ecclesia themes','Open the Ecclesia theme library');
  move(achievements,pine,'scoreboard.html','Scoreboards','Winners, scores and previous results');
  remaining(people,pine);
  row(people,'join.html','Joining guide','Membership information · invitations remain manual');
  row(people,'bot-commands.html','Command Manager','Manage member commands separately in Test and Live');
  row(people,'bot-welcome.html','Welcome & FAQ','Review welcome messages and FAQs · Test settings');
  remaining(toolkit,tools);
  move(news,dash,'community-planning.html?view=history','Game history & favourites','Review previous games and saved favourites');
  move(news,dash,'daily-pineapple.html','The Daily Pineapple','Read the sample edition');
  move(news,dash,'racing-post.html','Pineapple Racing Post','Form, course guide and race archive');
  const ideas=fitness.querySelector('#health-fitness-ideas');
  if(ideas){
    ideas.querySelector('summary').textContent='Health & fitness ideas';
    activities.body.append(ideas);
  }
  fitness.remove();
  const attention=fold(admin,'admin-attention','Needs Attention',true);
  const todos=fold(admin,'admin-tasks','To-Do List',true);
  const overview=fold(admin,'admin-overview','Website Overview');
  const forms=fold(admin,'admin-forms','Forms & Responses');
  const guides=fold(admin,'admin-guide','Website Guide');
  const maintenance=fold(admin,'admin-maintenance','Maintenance');
  forms.head.classList.add('forms');
  forms.body.append(make('small','pa-note','Opens Google Sheets with your existing access.'));
  remaining(forms,formLinks);
  move(guides,dash,'website-guide.html','Website Guide & FAQ','Find instructions and review each section');
  move(guides,management,'socials-admin-guide.html','Socials & events guide','Submissions, approvals and weekly updates');
  row(guides,'game-rules.html','Game rules & guides');
  remaining(clubs,management);
  const checks=make('div');
  const personal=make('div');personal.id='paPersonal';
  const backup=make('div');
  todos.body.append(personal);
  overview.body.append(checks);
  move(overview,people.body,'pinepal-development.html','PinePal development checklist','Effects, media and game integration');
  mountGameChecks(checks);
  if(window.PineAdminTasks){
    PineAdminTasks.mount(personal,n=>setBadge(todos.badge,n?n+' open':''));
    PineAdminTasks.backup(backup);
  }else personal.textContent='Tasks could not load. Refresh this page to retry.';

  const approvals=row(attention,approval,'Event approvals','');
  const warnings=row(attention,'bot-management.html','Automation alerts','Unconfirmed, held and overdue deliveries');
  const failedThemes=row(attention,'daily-theme-picker.html?posting=rules&history=failed7#postHistory','Failed theme posts','Last 7 days');
  const failedPolls=row(attention,'telegram-poll-builder.html?view=results&history=failed7','Failed poll posts','Last 7 days');
  const skipped=row(attention,'daily-theme-picker.html?posting=rules&history=skipped7#postHistory','Skipped themes','Last 7 days');
  const missing=row(attention,'daily-theme-picker.html?artwork=missing','Themes missing artwork','');
  const updateBar=make('div','pa-update');
  updateBar.innerHTML=`
    <small role="status">Checking…</small>
    <button type="button" class="secondary">Refresh</button>`;
  // Build shortcuts from the visible section titles, preserving per-device fold choices.
  function sectionJump(root){
    const bar=make('div','pa-jump');
    const select=make('select');
    select.setAttribute('aria-label','Jump to a section in '+root.getAttribute('aria-label'));
    select.append(new Option('Jump to section…',''));
    const cards=Array.from(root.querySelectorAll('.pa-columns > .pa-card'));
    for(const card of cards)select.append(new Option(card.querySelector('summary > span').textContent,card.id));
    const go=make('button','secondary','Go');
    go.type='button';
    go.disabled=true;
    select.onchange=()=>{go.disabled=!select.value;};
    go.onclick=()=>{
      const card=cards.find(item=>item.id===select.value);
      if(!card)return;
      card.open=true;
      card.querySelector('summary').focus({preventScroll:true});
      card.scrollIntoView({block:'start'});
      history.replaceState(history.state,'','#'+card.id);
    };
    bar.append(select,go);
    return bar;
  }
  const toolbar=make('div','pa-toolbar');
  toolbar.append(sectionJump(admin),updateBar);
  admin.prepend(toolbar);
  community.prepend(sectionJump(community));
  const refresh=updateBar.querySelector('button'),status=updateBar.querySelector('[role=status]');
  overview.body.insertAdjacentHTML('afterbegin',`
    <div class="pa-metrics">
      <a href="game-media-lab.html?artwork=gallery&amp;readiness=Ready" id="paGames">
        <div><span>Games ready</span><strong>…</strong></div>
        <progress aria-label="Games ready in the saved catalogue"></progress>
        <small>Saved game catalogue</small>
      </a>
      <a href="daily-theme-picker.html?artwork=ready" id="paThemes">
        <div><span>Photo themes ready</span><strong>…</strong></div>
        <progress aria-label="Pineapple photo themes ready"></progress>
        <small>Pineapple theme library</small>
      </a>
    </div>`);
  const system=make('div','pa-check'),usage=make('div','pa-check');
  const startLabel=make('label','pa-start','Open Admin Hub on');
  const start=make('select');
  start.append(new Option('Last section used',''));
  for(const area of ['Games','Creative','Schedule','Community','Admin'])start.append(new Option(area==='Schedule'?'Schedule & Bot':area,area));
  const startNote=make('small','pa-note','Applies in this browser when opening the hub directly.');
  startNote.setAttribute('role','status');
  try{start.value=localStorage.getItem('pineapple.admin.start')||'';}catch{}
  start.onchange=()=>{
    try{
      if(start.value)localStorage.setItem('pineapple.admin.start',start.value);
      else localStorage.removeItem('pineapple.admin.start');
      startNote.textContent='Saved for this browser. Direct links still open their own section.';
    }catch{ startNote.textContent='Could not save your start section in this browser.'; }
  };
  startLabel.append(start);
  maintenance.body.append(startLabel,startNote);
  row(maintenance,'bot-release.html#health','System health','Check Telegram, schedules, artwork and recent deliveries');
  row(maintenance,'bot-release.html#release','Release Centre','Compare Test and Live settings and record feature reviews');
  row(maintenance,'bot-release.html#backup','Bot backup & recovery','Save settings and content or preview a restore');
  row(maintenance,'website-guide.html#site-access','Website access & recovery','Check who can use the hub and where backups are kept');
  row(maintenance,'bot-management.html#postingHistory','Posting calendar & recent activity','Check schedule changes and recent deliveries');
  row(guides,'website-guide.html#site-updates','What’s changed','Recent website updates');
  maintenance.body.append(system,usage,backup);
  const project=new URL(api).hostname.split('.')[0];
  const projectLink=row(maintenance,'https://supabase.com/dashboard/project/'+project,'Supabase dashboard','Check project usage and database backups');
  projectLink.parentElement.target='_blank';projectLink.parentElement.rel='noopener noreferrer';
  projectLink.nextElementSibling.textContent='↗';
  async function storage(){
    usage.textContent='Checking browser storage…';
    try{
      const {usage:bytes,quota}=await navigator.storage.estimate();
      if(!Number.isFinite(bytes)||!Number.isFinite(quota))throw Error();
      const mb=n=>new Intl.NumberFormat('en-GB',{maximumFractionDigits:1}).format(n/1048576);
      usage.textContent='Browser storage for this site · '+mb(bytes)+' MB used of an estimated '+mb(quota)+' MB';
    }catch{usage.textContent='Storage estimates are unavailable in this browser.'}
  }
  function metric(id,data,details){
    const card=byId(id);
    const bar=card.querySelector('progress');
    bar.hidden=!data?.total;
    if(data?.total){bar.max=data.total;bar.value=data.ready}
    card.querySelector('strong').textContent=data?data.ready+' / '+data.total:'—';
    card.querySelector('small').textContent=data?details(data):'Unavailable · open to review';
  }
  function categoryBadge(){
    const issues=attention.body.querySelectorAll('.pa-value.pa-flag').length;
    setBadge(attention.badge,!attention.box.open&&issues?issues+(issues===1?' category':' categories'):'');
  }
  attention.box.addEventListener('toggle',categoryBadge);
  let checked=0;
  async function update(){
    if(refresh.disabled)return;
    refresh.disabled=true;
    status.textContent='Checking…';system.textContent='Checking access to saved records…';
    storage();
    let data;
    try{data=await window.PineAdminOverview.load()}catch{}
    const {games,themes:photo,approvals:n,themeErrors,pollErrors,skippedThemes,automationWarnings:bot}=data||{};
    metric('paGames',games,d=>d.testing+' testing · '+d.development+' in development · '+d.planned+' planned');
    metric('paThemes',photo,d=>d.missingArtwork+' missing artwork · '+(d.notReady-d.missingArtwork)+' need details or review');
    const totals=[[approvals,n],[failedThemes,themeErrors],[failedPolls,pollErrors],[skipped,skippedThemes],[missing,photo?.missingArtwork]];
    for(const [el,count] of totals){
      if(!el)continue;
      el.textContent=count??'—';
      el.classList.toggle('pa-flag',count>0);
    }
    if(warnings){
      warnings.textContent=bot?(bot.partial?(bot.total?bot.total+'+':'Check'):String(bot.total)):'—';
      warnings.classList.toggle('pa-flag',!!bot&&(bot.total>0||bot.partial));
    }
    // Show categories, not a sum of possibly overlapping failed-post and alert counts.
    const open=[n,themeErrors,pollErrors,skippedThemes,photo?.missingArtwork,bot?.total].filter(value=>Number.isInteger(value)&&value>0).length+(bot?.partial&&!bot.total?1:0);
    const countLabel=n=>n>99?'99+':String(n);
    categoryBadge();
    setBadge(themes.badge,photo?.notReady?photo.notReady+' to review':'');
    const adminButton=nav.querySelector('[data-workspace="Admin"]');
    let badge=adminButton.querySelector('.pa-badge');
    if(!badge){badge=make('span','pa-badge');adminButton.append(badge)}
    setBadge(badge,open?countLabel(open):'');
    adminButton.title='Categories needing attention (not a total of individual issues)';
    const unavailable=[[games,'games'],[photo,'themes'],[n,'approvals'],[themeErrors,'failed theme posts'],[pollErrors,'failed poll posts'],[skippedThemes,'skipped themes'],[bot&&!bot.partial?bot:null,'automation alerts']]
      .filter(([x])=>x==null).map(([,name])=>name);
    checked=Date.now();
    const time=new Date(checked).toLocaleTimeString('en-GB',{timeZone:'Europe/London',hour:'2-digit',minute:'2-digit'});
    status.textContent=unavailable.length?'Some checks unavailable':'Updated '+time+' UK';
    system.textContent=unavailable.length?'Unavailable · '+unavailable.join(', ')+'. Refresh or sign in again.':'All data checks responded at '+time+' UK.';
    refresh.disabled=false;
  }
  refresh.onclick=update;
  const activate=name=>{
    if(!checked||(['Community','Admin'].includes(name)&&Date.now()-checked>60000))update();
  };
  window.addEventListener('pageshow',e=>{if(e.persisted)update()});
  return {admin,community,activate};
}
function mountGameChecks(main){const box=document.createElement('div');box.id='pineTodo';box.innerHTML='<button id="pineTodoToggle" type="button" aria-expanded="false" aria-controls="pineTodoDrop">Game & artwork checks ▾</button><div id="pineTodoDrop" inert><div id="pineTodoInner"><div id="pineTodoContent"><strong>Game completion</strong><a href="master-games-document.html#gameCompletion">Open Game Completion Tracker <small id="pineTodoAudit" role="status">Loading saved audit…</small></a><div id="pineTodoFields"></div><strong>Artwork &amp; organisation</strong><a href="game-artwork-library.html?library=game-themes">Game Theme posters <small id="pineTodoThemes" role="status">Not checked yet</small></a><a href="game-media-lab.html?artwork=missing">Missing individual game artwork <small>Open live artwork scan</small></a><a href="#gameSearch" id="pineTodoUnassigned">Unassigned games <small id="pineTodoGameCount">Checking catalogue…</small></a><button id="pineTodoClose" type="button">Close checks</button></div></div></div>';main.append(box);const $=id=>document.getElementById(id),toggle=$('pineTodoToggle'),drop=$('pineTodoDrop');let started=false;async function loadAudit(){try{const response=await fetch('master-games-audit.json',{cache:'no-store'});if(!response.ok)throw Error();const data=await response.json(),rows=data.records.filter(r=>r.kind==='game-candidate'),fields=[['artwork','Artwork'],['rules','Rules'],['prompt','ChatGPT prompts'],['description','Descriptions'],['demoImages','Demo images'],['demoVideo','Demo videos']];$('pineTodoAudit').textContent=rows.length+' game candidates · saved audit, not live verification';const root=$('pineTodoFields');root.replaceChildren();for(const [key,label] of fields){const n=rows.filter(r=>r[key]==null).length;if(!n)continue;const a=document.createElement('a');a.href='master-games-document.html?content='+encodeURIComponent(key)+'#gameCompletion';a.textContent=label;const small=document.createElement('small');small.textContent=n+' unverified';a.append(small);root.append(a)}const n=rows.filter(r=>r.themeAssignment==='unreviewed'&&!r.proposedThemeAssignment).length;$('pineTodoGameCount').textContent=n+' candidates without a theme proposal (saved audit)'}catch{$('pineTodoAudit').textContent='Audit unavailable — open tracker to retry'}}async function scan(){if(started)return;started=true;loadAudit();
if(!window.PineGameMatch?.weekly||!window.PineMedia?.themePosterSources){$('pineTodoThemes').textContent='Artwork check unavailable';return}
const names=PineGameMatch.weekly().map(([,label])=>label);
let missing=0,unknown=0,done=0;
for(const name of names){
 let found=false,unverified=false;
 // Match the weekly directory's primary poster, alternate and legacy order.
 lookup:for(const id of PineMedia.themePosterSources(name)){
  for(const cue of ['thumbnail','thumbnail-alternative','thumbnail-christmas']){
   try{
    const result=await PineMedia.status(id,cue);
    if(result?.state==='saved'){found=true;break lookup}
    if(result?.state!=='missing')unverified=true;
   }catch{unverified=true}
  }
 }
 if(!found){if(unverified)unknown++;else missing++}
 done++;
 $('pineTodoThemes').textContent=done===names.length?missing+' missing · '+unknown+' unverified':'Checking '+done+' / '+names.length+'…';
}
}function show(open){box.classList.toggle('open',open);toggle.setAttribute('aria-expanded',String(open));drop.inert=!open;toggle.textContent='Game & artwork checks '+(open?'▴':'▾');if(open)scan()}toggle.onclick=()=>show(!box.classList.contains('open'));$('pineTodoClose').onclick=()=>{show(false);toggle.focus()};const control=document.querySelector('select[aria-label="Game Theme"]');const tiles=[...document.querySelectorAll('[data-daytheme]')];$('pineTodoGameCount').textContent=tiles.length?tiles.filter(t=>{try{return JSON.parse(t.dataset.daytheme).includes('Unassigned games')}catch{return false}}).length+' catalogue entries unassigned':'Open catalogue to review';$('pineTodoUnassigned').onclick=()=>{if(control){const day=document.querySelector('select[aria-label="weekday"]');if(day&&day.value){day.value='';day.dispatchEvent(new Event('change',{bubbles:true}))}control.value='Unassigned games';control.dispatchEvent(new Event('change',{bubbles:true}))}};}
})();
