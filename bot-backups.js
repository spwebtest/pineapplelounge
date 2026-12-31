import {backupRequest} from './bot-calendar-session.js?v=release1';
// The owner screen mounts this module only after authorisation. Browser data and
// server snapshots are separate by design. Neither accepts a raw database dump.
const taskKey='pineapple.admin.owner.tasks.v1';
const reviewKey='pineapple.websiteGuide.review.v2.';
const legacyKey='pineapple.websiteGuide.review.v1';
const localFormat='pineapple.personal-review.v1';
const sections={games:172,creative:169,schedule:163,community:168,admin:172};
const keys=Object.keys(sections);
const ui=(tag,text='',className='')=>{
  const node=document.createElement(tag);
  node.textContent=text;
  if(className)node.className=className;
  return node;
};
function button(label,handler,secondary=true){
  const btn=ui('button',label,secondary?'secondary':'');
  btn.type='button';btn.onclick=handler;
  return btn;
}
function download(data,name,stamp=new Date().toISOString().slice(0,10)){
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  const link=ui('a');
  link.href=url;link.download='Pineapple-'+name+'-'+stamp+'.json';
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
function check(ok){if(!ok)throw Error('invalid');}
function validTasks(items){
  check(Array.isArray(items)&&items.length<=1000);
  const seen=new Set();
  return items.map(({id,title,done,priority})=>{
    check(typeof id==='string'&&/^[a-z0-9-]{1,64}$/i.test(id)&&!seen.has(id)&&
      typeof title==='string'&&title.trim()&&title.length<=180&&
      typeof done==='boolean'&&['High','Normal','Low'].includes(priority));
    seen.add(id);
    return {id,title:title.trim(),priority,done};
  });
}
function validReview(key,{state,note}){
  check(['','done','work','revisit'].includes(state)&&typeof note==='string'&&note.length<=sections[key]);
  return {state,note};
}
function browserSnapshot(){
  const stored=localStorage.getItem(taskKey),data=stored===null?{format:taskKey,tasks:[]}:JSON.parse(stored);
  check(data?.format===taskKey);
  const legacy=JSON.parse(localStorage.getItem(legacyKey)||'[]');
  check(Array.isArray(legacy));
  const review={};
  for(const key of keys){
    const raw=localStorage.getItem(reviewKey+key);
    const row=raw===null?{state:legacy.includes(key)?'done':'',note:''}:JSON.parse(raw);
    review[key]=validReview(key,row);
  }
  return {format:localFormat,tasks:validTasks(data.tasks),review};
}
// Rebuild valid entries from the allowlist. A file can never choose storage keys.
function localPlan(incoming){
  check([taskKey,localFormat].includes(incoming?.format));
  const tasks=validTasks(incoming.tasks),base=browserSnapshot(),writes=[];
  const ids=new Set(base.tasks.map(t=>t.id)),added=tasks.filter(t=>!ids.has(t.id));
  check(base.tasks.length+added.length<=1000);
  if(added.length)writes.push([taskKey,JSON.stringify({format:taskKey,tasks:[...base.tasks,...added]})]);
  let entries=0;
  if(incoming.format===localFormat){
    check(incoming.review&&Object.keys(incoming.review).length===keys.length);
    for(const key of keys){
      const item=validReview(key,incoming.review[key]),old=base.review[key];
      if(old.state||old.note.trim()||(!item.state&&!item.note.trim()))continue;
      writes.push([reviewKey+key,JSON.stringify(item)]);
      entries++;
    }
  }
  return {base,writes,entries,added:added.length};
}
function merge(plan){
  check(JSON.stringify(plan.base)===JSON.stringify(browserSnapshot()));
  const previous=[];
  try{
    for(const [key,value] of plan.writes){
      const old=localStorage.getItem(key);
      localStorage.setItem(key,value);
      previous.push([key,old,value]);
    }
  }catch{
    for(const [key,old,value] of previous.reverse()){
      if(localStorage.getItem(key)===value){
        if(old===null)localStorage.removeItem(key);else localStorage.setItem(key,old);
      }
    }
    throw Error('storage');
  }
}
function personal(active){
  const area=ui('details','','bk-personal');
  const actions=ui('div','','bk-buttons'),status=ui('p','','bk-note');
  status.setAttribute('role','status');
  const file=ui('input');file.type='file';file.accept='.json,application/json';file.hidden=true;
  file.setAttribute('aria-label','Choose personal backup');
  const fetchCopy=button('Download personal copy',()=>{
    if(!active())return;
    try{
      const archive=browserSnapshot();
      download(archive,'personal');
      status.textContent='Your download includes the To-Do List and walkthrough saved in this browser. Keep it private.';
    }catch{status.textContent='Couldn’t read this browser’s saved data. Check your storage settings.';}
  });
  const readCopy=button('Restore from file',()=>{if(active())file.click();});
  file.onchange=async()=>{
    const selected=file.files?.[0];file.value='';
    if(!selected||!active())return;
    readCopy.disabled=true;
    try{
      check(selected.size>0&&selected.size<=2*1024*1024);
      const raw=await selected.text();
      if(!active())return;
      const plan=localPlan(JSON.parse(raw));
      if(!plan.writes.length){status.textContent='Nothing to add. Your current tasks and walkthrough entries are kept.';return;}
      const summary=plan.added+' '+(plan.added===1?'task':'tasks')+' and '+plan.entries+' walkthrough '+(plan.entries===1?'entry':'entries');
      if(!confirm('Add '+summary+' to this browser? Current tasks and filled walkthrough sections will stay as they are.')){
        status.textContent='Restore cancelled.';return;
      }
      if(!active())return;
      try{merge(plan);status.textContent='Added '+summary+' to this browser.';}
      catch{status.textContent='Restore interrupted. Check for edits in another tab or a storage problem, then try again.';}
    }catch{status.textContent='Choose a valid Pineapple personal or task backup (.json, up to 2 MB). The list can hold 1,000 tasks.';}
    finally{readCopy.disabled=false;}
  };
  actions.append(fetchCopy,readCopy,file);
  area.append(ui('summary','Personal To-Do List & walkthrough'),ui('p','Use a separate file for tasks, review progress and notes saved in this browser. Restoring adds missing tasks and fills blank walkthrough sections. This file stays on your device.'),actions,status);
  return area;
}

const kinds={manual:'Manual',daily:'Daily',safety:'Before restore'};
const keysForRestore=['commands','welcome','personality','replies','themes','rules','catalogue','games','timing','preferences'];
const labels={commands:'Commands',welcome:'Welcome & FAQ',personality:'Chat settings',replies:'Reply library',themes:'Daily themes',rules:'Weekday rules',catalogue:'Catalogue',games:'Games',timing:'Timing',preferences:'Preferences'};
const uk=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',timeZone:'Europe/London',hourCycle:'h23'});
const count=n=>Number.isSafeInteger(n)&&n>=0;
function goodList(data){
  check(data?.ok===true&&Array.isArray(data.rows)&&data.rows.every(r=>
    r&&typeof r.id==='string'&&r.id&&Object.hasOwn(kinds,r.kind)&&Number.isFinite(Date.parse(r.created))&&
    r.counts&&typeof r.counts==='object'&&!Array.isArray(r.counts)&&Object.values(r.counts).every(count)));
  return data.rows;
}
function validPreview(data){
  const rows=data?.sections;
  check(data?.ok===true&&typeof data.token==='string'&&data.token.length&&Array.isArray(rows)&&
    new Set(rows.map(r=>r.key)).size===rows.length&&rows.every(r=>keysForRestore.includes(r.key)&&
      typeof r.label==='string'&&r.label.trim()&&[r.saved,r.current,r.changed,r.missing,r.extra].every(count)));
}
function title(row){return kinds[row.kind]+' · '+uk.format(new Date(row.created));}

export function mountBackups(root,onDenied=()=>{},onRestore=()=>{}){
  let active=true,busy=false,items=[],review=null,owner=false;
  const wrap=ui('div','','bk-wrap');
  wrap.innerHTML=`
    <div class="bk-head">
      <h2>Backup &amp; recovery</h2>
      <button type="button" class="bk-create" disabled>Back up now</button>
    </div>
    <p>Save a copy before testing or making changes. A daily backup runs at 03:00 UTC.</p>
    <div class="bk-notice" role="status">Checking saved backups…</div>
    <div class="bk-tools" hidden>
      <div class="bk-choice">
        <label>Saved backup · UK time<select class="bk-select"></select></label>
        <div class="bk-buttons">
          <button type="button" class="bk-open">Preview restore</button>
          <button type="button" class="secondary bk-download">Download JSON</button>
        </div>
      </div>
      <small class="bk-contents"></small>
      <div class="bk-review" hidden></div>
    </div>
    <div class="bk-actions">
      <button type="button" class="secondary bk-refresh">Refresh list</button>
      <details class="bk-coverage">
        <summary>What’s included?</summary>
        <p>Backups cover the settings and content listed above. Media references are saved, so the original files still need to be available. Member details, sign-ins, histories, Telegram messages and scheduled rounds are excluded.</p>
        <p>Keep downloaded JSON files private. They’re for reference. Recovery uses the saved copies here. Daily copies are kept for 30 days alongside the latest 20 manual and 10 pre-restore copies.</p>
      </details>
    </div>`;
  root.replaceChildren(wrap);
  const part=name=>wrap.querySelector('.bk-'+name);
  const pick=part('select'),tools=part('tools'),box=part('review'),notice=part('notice'),create=part('create');
  const local=personal(()=>active&&owner);
  local.hidden=true;wrap.append(local);
  function destroy(){
    active=false;owner=false;review=null;items=[];
    wrap.remove();wrap.replaceChildren();
  }
  function say(value,kind=''){
    notice.textContent=value;
    notice.dataset.state=kind;
  }
  function clearReview(){
    review=null;box.hidden=true;box.replaceChildren();
  }
  function refreshButtons(){
    if(!active)return;
    part('refresh').disabled=busy;
    create.disabled=busy||!owner;
    pick.disabled=busy||!items.length;
    part('open').disabled=part('download').disabled=busy||!items.length;
    if(review){
      const selected=checked();
      for(const check of box.querySelectorAll('input'))check.disabled=busy;
      part('restore').disabled=busy||!selected.length;
      part('cancel').disabled=busy;
    }
  }
  const selected=()=>items.find(r=>r.id===pick.value);
  function describe(){
    clearReview();
    const counts=selected()?.counts||{};
    part('contents').textContent=Object.entries(counts).filter(([k])=>Object.hasOwn(labels,k))
      .map(([key,n])=>labels[key]+' ('+n+')').join(' · ');
  }
  function list(data,preferred){
    items=goodList(data);owner=true;local.hidden=false;
    pick.replaceChildren();
    for(const row of items)pick.add(new Option(title(row),row.id));
    if(items.some(r=>r.id===preferred))pick.value=preferred;
    tools.hidden=items.length===0;describe();
  }
  function checked(){
    return Array.from(box.querySelectorAll('input:checked'),el=>el.value);
  }
  function preview(data,row){
    validPreview(data);
    clearReview();
    review={id:row.id,token:data.token,sections:data.sections};
    const titleNode=ui('h3','Choose what to restore');
    titleNode.tabIndex=-1;
    const choices=ui('div','','bk-sections');
    box.append(titleNode,ui('p','Items added since this backup stay in place.'),choices);
    let changes=0;
    for(const item of data.sections){
      const different=item.changed+item.missing;
      const line=ui(different?'label':'div','',different?'bk-section':'bk-section bk-unchanged');
      if(different){
        const check=ui('input');check.type='checkbox';check.value=item.key;
        line.append(check);
        changes++;
      }
      const content=ui('div');
      const detail=[];
      if(item.missing)detail.push(item.missing+' to add');
      if(item.changed)detail.push(item.changed+' to replace');
      if(item.extra)detail.push(item.extra+(item.extra===1?' newer item kept':' newer items kept'));
      if(!different)detail.unshift('No changes');
      content.append(ui('strong',item.label),ui('small',item.saved+' saved · '+item.current+' now'),ui('small',detail.join(' · '),'bk-diff'));
      line.append(content);choices.append(line);
    }
    const back=button('Cancel',()=>{clearReview();part('open').focus();});
    const restore=button('Restore selected',()=>recover(row),false);
    restore.className='bk-restore';
    const actions=ui('div','','bk-buttons');
    back.classList.add('bk-cancel');
    actions.append(restore,back);
    if(changes)box.append(ui('p','A safety copy is saved first. Recovered commands are switched off and recovered themes and games are drafts. Destinations and schedule switches stay as they are.','bk-warning'));
    else{box.append(ui('p','No changes to restore.'));restore.hidden=true;back.textContent='Close preview';}
    box.append(actions);
    box.hidden=false;
    titleNode.focus({preventScroll:true});box.scrollIntoView({block:'nearest'});
  }
  box.onchange=refreshButtons;
  async function run(action,payload={},row){
    if(!active||busy||(!owner&&action!=='list'))return;
    busy=true;refreshButtons();
    say({list:'Checking saved backups…',create:'Saving backup…',preview:'Comparing this backup with current data…',download:'Preparing your file…',restore:'Saving a safety copy and restoring your selection…'}[action]);
    try{
      const result=await backupRequest({action,...payload});
      if(!active)return;
      if(result?.conflict||result?.invalid){
        clearReview();
        say(result.conflict?'The saved data changed. Refresh the list and preview again.':
          typeof result.reason==='string'?result.reason:'This backup is unavailable. Refresh the list and try again.','error');
        return;
      }
      if(action==='preview'){
        preview(result,row);
        say('Preview only. Nothing has changed.');
      }else if(action==='download'){
        check(result?.ok===true&&result.archive&&typeof result.archive==='object');
        download(result.archive,'backup',new Date(row.created).toISOString().slice(0,19).replaceAll(':','-'));
        say('Download prepared. Keep the JSON file private. Use the saved list here to restore.','ok');
      }else{
        list(result,action==='list'?pick.value:undefined);
        if(action==='restore'){
          check(result.safetyId&&items.some(r=>r.id===result.safetyId));
          say('Selection restored. The “Before restore” backup holds your previous settings. Review each affected tool before testing.','ok');
          notice.scrollIntoView({block:'nearest'});onRestore();
        }else if(action==='create'){
          check(items.some(r=>r.kind==='manual'));
          say('Manual backup saved.','ok');
        }else say(items.length?(items.length===1?'1 saved backup':items.length+' saved backups')+' · Latest on '+uk.format(new Date(items[0].created)):'No backups yet. Use Back up now to create your first copy.');
      }
    }catch(error){
      if(!active)return;
      if(['signin','denied'].includes(error?.message)){destroy();onDenied();return;}
      clearReview();
      if(action==='restore'||action==='create'){
        say('Couldn’t confirm the '+(action==='restore'?'restore':'backup')+'. Refresh the list and check before trying again.','error');
        owner=false;tools.hidden=local.hidden=true;
        if(action==='restore')onRestore();
      }else say('Couldn’t '+({list:'check backups',download:'download this copy',preview:'preview this copy'}[action])+'. Refresh and try again.','error');
    }finally{busy=false;refreshButtons();}
  }
  function recover(row){
    if(!active||busy||!review||review.id!==pick.value)return;
    const sections=checked(),rows=review.sections.filter(r=>sections.includes(r.key));
    if(!rows.length||rows.length!==sections.length)return;
    const a=rows.reduce((n,r)=>n+r.missing,0),b=rows.reduce((n,r)=>n+r.changed,0);
    if(!confirm('Restore '+rows.map(r=>r.label).join(', ')+' from '+title(row)+'?\n\n'+a+' to add · '+b+' to replace. A safety copy will be saved first.'))return;
    run('restore',{id:review.id,token:review.token,sections,confirm:true});
  }
  pick.onchange=()=>{describe();say('Selected '+title(selected()));};
  part('refresh').onclick=()=>run('list');
  create.onclick=()=>run('create');
  part('open').onclick=()=>{const row=selected();if(row)run('preview',{id:row.id},row);};
  part('download').onclick=()=>{const row=selected();if(row)run('download',{id:row.id},row);};
  run('list');
  return destroy;
}
