import {lockRequest,hubRequest} from './bot-calendar-session.js?v=hub3';
import {lockGames} from './bot-lock-in-games.mjs';
import {pick,suggestion} from './quickie.mjs?v=3';
import {digest,edition,issueDate,when} from './daily-pineapple.mjs';
const $ = id => document.getElementById(id);
const pref = 'pineapple.daily.hidden.v1';
let fields = [], now = 0, version = 0, ready = false, body = '';
function node(tag,text,cls) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (cls) el.className = cls;
  return el;
}
function update() {
  body = edition(now,fields.map(f=>({heading:f.heading,text:f.input.value,enabled:f.toggle.checked})));
  $('preview').textContent = body || 'Add a section to start your edition.';
  $('length').textContent = body.length+' / 4096 characters'+(body.length>4096?' · Shorten before copying':'');
  $('approve').checked = false;
  $('approve').disabled = !ready || !body || body.length>4096;
  $('copy').disabled = true;
  $('notice').textContent = '';
}
function section([heading,value,hint],i) {
  const toggle = node('input'), input = node('textarea'), reset = node('button','Reset');
  const label = node('label'), row = node('div','','row');
  toggle.type = 'checkbox';
  toggle.checked = true;
  try { toggle.checked = !JSON.parse(localStorage.getItem(pref)||'[]').includes(heading); } catch {}
  label.append(toggle,' '+heading);
  row.append(label,reset);
  input.setAttribute('aria-label',heading);
  input.placeholder = hint;
  input.rows = [2,3,5].includes(i)?4:2;
  reset.setAttribute('aria-label','Reset '+heading);
  $('sections').append(row,input);
  const field = {heading,toggle,input,dirty:false,value};
  function show() {input.hidden = !toggle.checked; reset.hidden = !toggle.checked;}
  show();
  toggle.onchange = () => {
    show();
    try { localStorage.setItem(pref,JSON.stringify(fields.filter(f=>!f.toggle.checked).map(f=>f.heading))); } catch {}
    update();
  };
  input.oninput = () => { field.dirty = true; update(); };
  reset.onclick = () => {
    if (field.dirty && !confirm('Replace your edits to '+heading+'?')) return;
    input.value = field.value;
    field.dirty = false;
    update();
  };
  return field;
}
function render(rounds) {
  for(const key of ['edition','activity','stats']) $(key).hidden=false;
  const data = digest(rounds,now);
  $('stats').replaceChildren(...data.stats.map(([label,n])=>{
    const card = node('div');
    card.append(node('strong',String(n)),label);
    return card;
  }));
  $('list').replaceChildren(...data.activity.map(([name,state,at])=>{
    const row = node('div','','item');
    row.append(node('strong',name),node('span',state),node('small',at));
    return row;
  }));
  if (!data.activity.length) $('list').textContent = 'No games in this window.';
  $('window').textContent = 'Games Test · '+when(now-86400000)+' to '+when(now)+'. Results use scheduled closing times and count players per game. Coming up shows the next five games after today within a week.'+(rounds.length>=150?' Dashboard limit reached. Some rounds may be missing.':'');
  if (!fields.length) fields = data.fields.map(section);
  fields.forEach((f,i)=>{
    f.value = data.fields[i][1];
    if (!f.dirty) f.input.value = f.value;
  });
  $('desk').hidden = false;
  ready = true;
  update();
}
function clear() {
  resetPanel();
  version++;
  ready = false;
  $('desk').hidden = true;
  for (const id of ['sections','list','stats','preview','window','notice']) $(id).replaceChildren();
  fields = [];
  body = '';
  now = 0;
  $('refresh').disabled = false;
  $('status').textContent = 'Sign in through Admin Hub as the owner, then refresh.';
}
async function refresh() {
  const id = ++version;
  working=true;
  controls();
  ready = false;
  update();
  $('status').textContent = 'Checking games…';
  try {
    const result = await lockRequest({op:'dashboard'});
    if (id!==version) return;
    if (result?.ok!==true || !Array.isArray(result.rounds)) throw Error();
    const next = Date.now();
    if (now && issueDate(now)!==issueDate(next) && fields.some(f=>f.dirty) &&
        !confirm('A new UK day has started. Discard yesterday’s edits and load today?')) {
      $('status').textContent = 'Previous edition retained for reference. Refresh to start today.';
      return;
    }
    if (now && issueDate(now)!==issueDate(next)) fields.forEach(f=>f.dirty=false);
    now = next;
    render(result.rounds);
    await loadPanel(result.rounds,id);
    if(id!==version)return;
    if(location.hash==='#quickie' && !window.quickieShown){
      $('quickie').scrollIntoView();window.quickieShown=true;
    }
    $('status').textContent = 'Owner · Updated '+when(now)+(fields.some(f=>f.dirty)?' · Your edited sections were kept.':'');
  } catch(e) {
    if (id!==version) return;
    if (['signin','denied'].includes(e.message)) return clear();
    await loadPanel([],id);
    if(id!==version)return;
    if(sources.some(Boolean)){
      $('desk').hidden=false;
      for(const key of ['edition','activity','stats']) $(key).hidden=true;
      $('suggest').textContent='Check for live games manually before playing.';
      $('status').textContent='Game dashboard offline. Schedule controls are still available. Refresh to retry.';
    }else{
      $('status').textContent='Couldn’t load games or schedules. Refresh to retry.';
    }
  } finally { if (id===version){ working=false; controls(); } }
}
$('approve').onchange = () => { $('copy').disabled = !ready || !$('approve').checked; };
$('copy').onclick = async () => {
  if (!ready || !$('approve').checked || !body || body.length>4096) return;
  if (issueDate(Date.now())!==issueDate(now)) {
    update();
    $('notice').textContent = 'Refresh for today’s edition first.';
    return;
  }
  const current = version, text = body;
  try {
    await navigator.clipboard.writeText(text);
    if(current===version && body===text) $('notice').textContent = 'Copied. Nothing has been posted.';
  } catch {
    if(current===version) $('notice').textContent = 'Select the preview text and copy manually.';
  }
};
$('refresh').onclick = refresh;
window.addEventListener('storage',e=>{
  if ((!e.key || e.key==='pineapple.community.auth.v1') && !e.newValue) clear();
});
window.addEventListener('pagehide',clear);
window.addEventListener('pageshow',e=>{if(e.persisted) refresh();});

const original='bot-openers/scotts-quickie/original.webp';
const labels = {quickie:'Scott’s Quickie',themes:'Photo themes',polls:'Polls',teasers:'Teaser test week',games:'Scheduled games'};
const defaults = {quick:'First correct answer in the chat wins. You’ve got 60 seconds!',
  ...Object.fromEntries(Object.entries(lockGames).map(([key,g])=>[key,'Guess the '+g.answerLabel+' from up to six clues. Lock in your answer or pass.'])),
  teaser:'Post your guess in the test topic. Watch for hints!',hot:'Guess the location and follow the hot and cold clues.',
  showdown:'Choose your favourite in the poll.',box:'Use the clues to guess what’s in the mystery box.'};
const names = {quick:'Scott’s Quickie',teaser:'Daily Teaser',hot:'Hot & Cold',box:'Mystery Box',showdown:'Showdown Saturday'};
for (const key of Object.keys(defaults)) $('introGame').add(new Option(names[key]||lockGames[key].title,key));
let cards=[],sources=[],rounds=[],prefs={},rev=null,dirty=false,working=false,card=-1,timer,until=0,page=0,artVersion=0;
let statusTimer;
function resetPanel(){
  clearTimeout(statusTimer);
  clearInterval(timer);
  cards=[];sources=[]; rounds=[];prefs={};rev=null;dirty=false;working=false;card=-1;until=0;page=0;artVersion++;
  for(const id of ['autoState','playRule','autoNote','artLabel','gallery','timeline','clocks','question','answer','saveNote','quickNote','artStatus','clockNote','suggest','calendarNote']) $(id).replaceChildren();
  $('poster').removeAttribute('src');
  $('artLink').removeAttribute('href');
  $('artLink').hidden=true;
  $('intro').value='';
  $('clock').textContent='Start 60s';
  $('occasion').checked=false;
}
function controls(){
  $('cardCount').textContent=cards.length?' · '+cards.length+' questions':'';
  for(const id of ['shuffle','clock','reveal','copyQuestion','copyAnswer'])$(id).disabled=!cards.length;
  $('refresh').disabled=working;
  $('emergency').disabled=working;
  $('saveHub').disabled=working || rev===null || !dirty;
  $('timeline').replaceChildren();
  $('clocks').replaceChildren();
  const [main,games]=sources;
  const states={...main?.jobs,...games?.jobs};
  const q=main?.quickie;
  const on=q?.mode==='auto'||q?.mode==='once';
  const unavailable=!q || states.quickie!==on;
  const state=unavailable?'Unavailable':q.phase==='held'?'Check the test topic before restarting':
    !on?'Off':q.mode==='once'?'One test':'Surprises on';
  const next=q?.due?(' · '+({open:'Reveal due',scheduled:'Next start',opening:'Opening',revealing:'Revealing'}[q.phase]||'Due')+' '+when(Date.parse(q.due))):'';
  const last=q?.last==='Game clash · skipped'?'Skipped because another game was active or due soon':q?.last;
  $('autoState').textContent=state+next+(!on&&last?' · '+last+' · '+when(Date.parse(q.at)):'');
  $('playRule').textContent=q?.phase==='open'?
    (q.replyOnly?'Live · Reply directly to the Quickie poster. Other guesses go to the Daily Teaser.':'Live · Guess in the Games Test topic.'):
    'During a Daily Teaser, use Reply on the Quickie poster to enter a one-off test. At other times, guess in the topic.';
  clearTimeout(statusTimer);
  if(!working && on && !unavailable && q.due){
    const delay=Date.parse(q.due)-Date.now();
    if(Number.isFinite(delay)&&delay>=-120000){
      statusTimer=setTimeout(()=>{if(!document.hidden)automation('read');},Math.max(10000,delay+8000));
    }
  }
  for(const id of ['auto','once']){
    $(id).hidden=on;
    $(id).disabled=working||unavailable||dirty;
  }
  $('stopQuick').hidden=!on;
  $('stopQuick').disabled=working;
  $('checkQuick').disabled=working;
  $('artLabel').textContent=(prefs.art?'Artwork inbox':'Original poster')+(dirty?' · Save defaults before enabling a round.':' · Tap the image to open it.');

  for(const [key,label] of Object.entries(labels)){
    const active=states[key],row=node('div','','item');
    if(key==='quickie'){
      const link=node('a','Manage →');
      link.href='#quickie';
      row.append(node('strong',label),node('span',state),link);
      $('clocks').append(row);
      continue;
    }
    const available=typeof active==='boolean';
    const btn=node('button',active?'Pause':'Resume');
    const off=key==='themes'&&!main?.themeTime || key==='polls'&&!main?.pollsEnabled;
    btn.disabled=working || !available || (!active && off);
    btn.onclick=()=>change(key,active?'pause':'resume');
    row.append(node('strong',label),node('span',!available?'Unavailable':!active?'Paused':off?'Clock on · check settings':'Clock on'));
    if(available)row.append(btn);
    $('clocks').append(row);
  }
  $('calendarNote').textContent=(main?.jobs.themes && main.themeTime?'Daily photo check at '+main.themeTime+' UK. ':'')+
    'Game starts, test polls, theme history and schedule changes · UK time. Failed, uncertain or held items need review.';
  const lines=[];
  if(q?.due)lines.push([Date.parse(q.due),labels.quickie,q.phase==='open'?'Reveal due':q.phase]);
  for(const x of main?.posts||[])lines.push([Date.parse(x.at),x.kind,x.status]);
  for(const src of sources)for(const x of src?.events||[])lines.push([Date.parse(x.at),labels[x.feature],x.feature==='quickie'?x.operation:x.operation==='resume'?'Resumed':'Paused']);
  for(const r of rounds)if(r.opensAt<Date.now()+7*86400000)lines.push([r.opensAt,names[r.kind]||lockGames[r.game]?.title||'Lock In',r.phase]);
  for(const [at,title,status] of lines.sort((a,b)=>b[0]-a[0])){
    const row=node('div','','item');
    row.append(node('small',when(at)),node('strong',title),node('span',status));
    $('timeline').append(row);
  }
  if(!lines.length)$('timeline').textContent='No activity available.';
}
async function loadPanel(data,id){
  rounds=data;
  working=true;
  controls();
  $('clockNote').textContent='Checking schedules…';
  let results;
  try {results=await hubRequest('both',{action:'read'});}catch {results=[null,null];}
  if(id!==version)return;
  sources=results;
  const main=sources[0];
  if(!dirty){
    prefs=main?.preferences||{};
    rev=main?.revision??null;
  } else if(main?.revision!==rev){
    $('saveNote').textContent='Defaults changed elsewhere or unavailable. Reload the page to discard your edits and check.';
  }
  $('occasion').checked=!!prefs.occasion;
  $('intro').value=intro();
  if(Array.isArray(main?.manualCards)&&main.manualCards.length>1&&main.manualCards.every(a=>Array.isArray(a)&&a.length===3&&a.every(v=>typeof v==='string')))cards=main.manualCards;
  if(!cards.length)$('question').textContent='Refresh to load the question bank.';
  else if(card<0||card>=cards.length)draw(); else question();
  suggest();
  $('artLink').hidden=true;
  if(main)poster(prefs.art||original);
  working=false;
  controls();
  $('clockNote').textContent=results.every(Boolean)?'': 'Some schedules are unavailable. Refresh to recheck. No changes confirmed for missing schedules.';
}
async function automation(action){
  if(working)return;
  const prompt={
    quick_once:'Schedule one Quickie in Pineapple Games Test in two minutes? If the Daily Teaser is open, players must reply directly to the Quickie poster.',
    quick_auto:'Enable recurring surprise rounds in Pineapple Games Test? The first one is 1–4 days away.',
    pause:'Stop Quickie? This cancels pending rounds and any unsent answer. A post already in progress may still arrive.'
  }[action];
  if(prompt&&!confirm(prompt))return;
  const id=version;
  working=true;
  controls();
  $('autoNote').textContent='Checking Quickie…';
  let result;
  try{[result]=await hubRequest('main',{action,feature:'quickie'});}catch{}
  if(id!==version)return;
  sources[0]=result;
  working=false;
  controls();
  const q=result?.quickie;
  const expected={quick_once:'once',quick_auto:'auto',pause:'off'}[action];
  $('autoNote').textContent=(!q || (expected && expected!==q.mode) || result.jobs.quickie!==(q.mode!=='off'))?
    'Couldn’t confirm the schedule. Refresh status before trying again.':action==='read'?'Status refreshed.':'Schedule updated.';
}
$('once').onclick=()=>automation('quick_once');
$('auto').onclick=()=>automation('quick_auto');
$('stopQuick').onclick=()=>automation('pause');
$('checkQuick').onclick=()=>automation('read');
document.addEventListener('visibilitychange',()=>{
  const q=sources[0]?.quickie;
  if(!document.hidden && q?.due && Date.parse(q.due)<=Date.now() && !working)automation('read');
});
async function change(key,action){
  if(working)return;
  const all=action==='pause_all';
  if(!confirm(all?'Pause all five test schedules? Already running posts may finish.':
    (action==='resume'?'Resume '+labels[key]+'? Overdue items may post immediately.':'Pause '+labels[key]+'? In-progress games may miss updates.')))return;
  const id=version;
  working=true;
  controls();
  $('autoNote').textContent='';
  $('clockNote').textContent='Checking changes…';
  const target=all?'both':key==='games'?'games':'main';
  let result;
  try{result=await hubRequest(target,{action,feature:key});}catch{result=[null,null];}
  if(id!==version)return;
  if(target!=='games')sources[0]=result[0];
  if(target!=='main')sources[1]=result[1];
  const states={...sources[0]?.jobs,...sources[1]?.jobs};
  const keys=all?Object.keys(labels):[key];
  const missed=keys.filter(k=>states[k] !== (action==='resume'));
  $('clockNote').textContent=missed.length?'Unconfirmed: '+missed.map(k=>labels[k]).join(', ')+'. Refresh to check.':
    all?'All five test schedules paused.':labels[key]+(action==='resume'?' resumed.':' paused.');
  working=false;
  controls();
}
$('emergency').onclick=()=>change('all','pause_all');
function intro(key=$('introGame').value){return prefs.lines?.[key]??defaults[key];}
function suggest(){
  const clash=rounds.some(r=>['open','starting','paused'].includes(r.phase) || (r.phase==='draft' && Math.abs(r.opensAt-Date.now())<600000));
  $('suggest').textContent=clash?'A game is active, paused or due shortly. Check the schedule before playing.':
    prefs.occasion && suggestion(Date.now(),prefs.seed||0)?'Today’s a Quickie day! Try the round below when the chat is quiet.':'Pick a spontaneous one-minute challenge whenever you fancy.';
}
function edit(){
  dirty=true;
  $('saveNote').textContent='Unsaved changes';
  controls();
}
$('introGame').onchange=()=>{$('intro').value=intro();};
$('intro').oninput=()=>{
  prefs.lines={...prefs.lines,[$('introGame').value]:$('intro').value};
  edit();question();
};
$('occasion').onchange=()=>{
  prefs.occasion=$('occasion').checked;
  prefs.seed??=Math.floor(Math.random()*100000);
  edit();suggest();
};
$('saveHub').onclick=async()=>{
  if(working||rev===null)return;
  const id=version, settings=JSON.stringify(prefs);
  working=true;controls();
  try{
    const [result]=await hubRequest('main',{action:'save',settings:JSON.parse(settings),revision:rev});
    if(id!==version)return;
    if(!result || result.revision!==rev+1)throw Error();
    sources[0]=result;
    rev=result.revision;
    dirty=JSON.stringify(prefs)!==settings;
    $('saveNote').textContent=dirty?'New edits still need saving.':'Saved for manual hosting.';
  }catch{
    if(id===version)$('saveNote').textContent='Save unconfirmed. Copy edits before reloading to check for changes.';
  }finally{if(id===version){working=false;controls();}}
};
function question(){
  if(card<0)return;
  const [type,prompt]=cards[card];
  $('question').textContent=['⚡ Scott’s Quickie · '+type,intro('quick').trim(),prompt].filter(Boolean).join('\n\n');
}
function draw(){
  clearInterval(timer);until=0;
  $('clock').textContent='Start 60s';
  $('answer').hidden=$('copyAnswer').hidden=true;
  $('answer').textContent=$('quickNote').textContent='';
  card=pick(card,cards.length);
  question();
}
$('shuffle').onclick=()=>{if(until<=Date.now()||confirm('End this timer and draw another round?'))draw();};
$('reveal').onclick=()=>{
  $('answer').textContent='⚡ Scott’s Quickie · '+cards[card][2];
  $('answer').hidden=$('copyAnswer').hidden=false;
};
$('clock').onclick=()=>{
  if(until>Date.now())return;
  until=Date.now()+60000;
  const tick=()=>{
    const left=Math.ceil((until-Date.now())/1000);
    $('clock').textContent=left>0?left+'s remaining':'Time’s up · Restart';
    if(left<=0)clearInterval(timer);
  };
  timer=setInterval(tick,250);tick();
};
for(const [btn,source] of [['copyQuestion','question'],['copyAnswer','answer'],['copyIntro','intro']]){
  $(btn).onclick=async()=>{
    if($(source).hidden)return;
    const note=$(source==='intro'?'saveNote':'quickNote');
    try{await navigator.clipboard.writeText(source==='intro'?intro():$(source).textContent);note.textContent='Text copied. Nothing sent.';}
    catch{note.textContent='Select and copy the text manually.';}
  };
}
function showPoster(url){
  $('poster').onerror=()=>{ $('artLabel').textContent='Artwork unavailable. Refresh or choose another image.'; };
  $('poster').src=url;
  $('artLink').href=url;
  $('artLink').hidden=false;
}
async function poster(path){
  const v=version;
  try{
    const [url]=await hubRequest('art',{paths:[path]});
    if(!url)throw Error();
    if(v===version && path===(prefs.art||original))showPoster(url);
  }catch{if(v===version)$('artLabel').textContent='Artwork unavailable. Refresh to retry.';}
}
async function gallery(){
  const id=++artVersion, paths=sources[0]?.art||[], start=page*8;
  $('gallery').replaceChildren();
  $('backArt').disabled=!page;
  $('moreArt').disabled=start+8>=paths.length;
  $('artStatus').textContent=paths.length?'Loading artwork…':'No inbox images available.';
  if(!paths.length)return;
  try{
    const urls=await hubRequest('art',{paths:paths.slice(start,start+8)});
    if(id!==artVersion)return;
    $('artStatus').textContent='Artwork inbox · '+(start+1)+'–'+(start+urls.length)+' of '+paths.length+'. Choose an image, then save defaults.';
    urls.forEach((url,i)=>{
      if(!url)return;
      const el=node('button'),img=node('img');
      img.src=url;img.alt='Choose artwork '+(start+i+1);
      el.append(img);
      el.onclick=()=>{prefs.art=paths[start+i];showPoster(url);edit();$('artPicker').open=false;};
      $('gallery').append(el);
    });
  }catch{if(id===artVersion)$('artStatus').textContent='Couldn’t load artwork. Close and reopen to retry.';}
}
$('artPicker').ontoggle=()=>{if($('artPicker').open)gallery();};
$('backArt').onclick=()=>{page--;gallery();};
$('moreArt').onclick=()=>{page++;gallery();};
$('clearArt').onclick=()=>{delete prefs.art;$('artLink').hidden=true;edit();poster(original);$('artPicker').open=false;};
refresh();
