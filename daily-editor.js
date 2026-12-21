import {issueDate,edition,when} from './daily-pineapple.mjs';
import {buildBriefing} from './daily-briefing.mjs';
const $=id=>document.getElementById(id);
function make(tag,text=''){
  const n=document.createElement(tag);
  n.textContent=text;
  return n;
}
const names={draft:'Private draft',approved:'Approved',queued:'Queued',preparing:'Preparing',sending:'Sending',sent:'Sent',held:'Needs review'};
const stamp=t=>when(Date.parse(t));
const clock=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const settingsKey='pineapple.daily.hidden.v1';

export function createPaperEditor(write){
  let data=null,rounds=[],fields=[],body='',date='',instant=0,day=0,record=null,dirty=false,
    busy=true,conflict=false,locked=false,version=0;
  const notify=msg=>{
    $('notice').textContent=msg;
    $('savePaperStatus').textContent=msg;
  };
  const overrides=()=>Object.fromEntries(fields.filter(f=>f.edited).map(f=>[f.key,f.input.value]));
  const hidden=()=>fields.filter(f=>!f.toggle.checked).map(f=>f.key);
  function controls(){
    const unable=busy||!data||conflict;
    const invalid=!body||body.length>4096;
    $('sections').disabled=busy||locked;
    $('paperDate').disabled=busy||!data;
    $('paperSave').disabled=unable||locked;
    $('reloadPaper').disabled=busy;
    $('discardPaper').disabled=unable;
    $('cancelPaper').disabled=unable;
    $('paperStop').disabled=busy;
    $('dailyStart').disabled=unable||!data?.sources||!fields.some(f=>f.toggle.checked&&f.key!=='joke');
    $('approve').disabled=busy||invalid;
    $('copy').disabled=busy||invalid||!$('approve').checked;
    $('schedulePaper').disabled=unable||locked||invalid||!$('approve').checked;
    $('sendClock').disabled=busy;
    $('dailyClock').disabled=busy;
  }
  function preview(){
    body=locked ? record.body : edition(instant,fields.map(f=>({heading:f.heading,enabled:f.toggle.checked,text:f.input.value})));
    $('preview').textContent=body||'No text available for this edition.';
    $('length').textContent=body.length+' / 4096 characters'+(body.length>4096?' · Shorten before posting':'');
    $('approve').checked=false;
    controls();
  }
  function change(){
    dirty=true;
    $('paperPhase').textContent='Unsaved changes';
    notify('Save draft to keep these edits across devices.');
    preview();
  }
  function field(value,custom){
    const {key,heading,hint,text,enabled}=value;
    const toggle=make('input'),label=make('label'),row=make('div'),input=make('textarea'),reset=make('button','Reset');
    toggle.type='checkbox';toggle.checked=enabled;
    label.append(toggle,' '+heading);
    row.className='row';
    row.append(label,reset);
    input.rows=['recent','coming','games','socials'].includes(key)?4:2;
    input.placeholder=hint;
    input.value=Object.hasOwn(custom,key)?custom[key]:text;
    input.setAttribute('aria-label',heading);
    reset.setAttribute('aria-label','Reset '+heading);
    $('sections').append(row,input);
    const f={key,heading,toggle,input,edited:Object.hasOwn(custom,key)};
    const show=()=>{input.hidden=!toggle.checked;reset.hidden=input.hidden||locked;};
    show();
    toggle.onchange=()=>{show();change();};
    input.oninput=()=>{f.edited=true;change();};
    reset.onclick=()=>{
      if(f.edited&&!confirm('Restore the latest '+heading+' text?'))return;
      f.edited=false;input.value=text;change();
    };
    return f;
  }
  function history(){
    const list=$('paperHistory');
    list.replaceChildren();
    if(!data?.issues.length){list.textContent='No saved editions yet.';return;}
    for(const r of data.issues){
      const d=make('details');
      d.append(make('summary',r.issue+' · '+names[r.phase]+(r.note?' · '+r.note:'')),
        make('small','Updated '+stamp(r.updated)),make('article',r.body||'No text was prepared.'));
      list.append(d);
    }
  }
  function status(){
    const q=data?.issues.find(r=>r.phase==='approved');
    const info=!data?'Schedule unavailable':!data.enabled?'Delivery off':data.next?'Automatic every day at '+data.time+' UK':'Approved editions only';
    $('paperMode').textContent=info+(q?' · Approved for '+stamp(q.due):'')+(data?.next?' · Next check '+stamp(data.next):'');
    $('paperStop').hidden=!data?.enabled;
    $('dailyStart').textContent=data?.next?'Update daily posts':'Enable daily posts';
    $('dailyClock').value=data?.time||'08:00';
    history();
  }
  function display(keep=false){
    const previous=keep?overrides():null,disabled=keep?hidden():null;
    date=day?data.tomorrow:data.today;
    instant=day?data.tomorrowMs:data.now;
    record=data.issues.find(e=>e.issue===date);
    locked=!!record&&record.phase!=='draft';
    const custom=previous||record?.overrides||{};
    const defaults=buildBriefing(rounds,instant,data.sources?.[day],{},disabled||record?.hidden||data.hidden);
    if(!disabled&&!record&&!data.next){
      try{
        const legacy=JSON.parse(localStorage.getItem(settingsKey)||'[]');
        if(Array.isArray(legacy))for(const f of defaults.fields)if(legacy.includes(f.heading))f.enabled=false;
      }catch{}
    }
    $('sections').replaceChildren();
    fields=defaults.fields.map(f=>field(f,custom));
    dirty=keep;
    conflict=false;
    $('paperDate').value=String(day);
    $('paperPhase').textContent=dirty?'Unsaved changes':record?names[record.phase]+(record.phase==='approved'?' · '+stamp(record.due):''):'Preview';
    $('discardPaper').hidden=record?.phase!=='draft';
    $('cancelPaper').hidden=record?.phase!=='approved';
    $('oneDelivery').hidden=$('paperSave').hidden=locked;
    $('sections').hidden=locked;
    $('editHelp').textContent=locked?'This edition is locked. The exact saved text appears in the preview.':
      'Save your edits across devices. Only untouched sections refresh. Reset restores the latest text.';
    const later=Math.max(Date.now(),data.now)+5*60000;
    $('sendClock').value=day?data.time:clock.format(later);
    $('window').textContent=(day?'Tomorrow’s preview uses the schedule known now. Check it before approving.':
      'Past 24 hours · '+when(instant-86400000)+' to '+when(instant)+'. Results use scheduled closing times and count players per round.')+
      (!data.sources?' Theme, poll and event data unavailable.':'')+
      (rounds.length>=150?' Some rounds may be missing.':'');
    preview();
    notify(record?.note|| (keep?'Your unsaved edits were kept.':''));
  }
  function load(next,games,now){
    rounds=games;
    if(!next){
      data=null;status();
      if(!fields.length){
        data={today:'',tomorrow:'',now,issues:[],time:'08:00',hidden:[]};
        day=0;display();data=null;
      }
      conflict=true;controls();notify('Saved editions unavailable. Refresh to reconnect.');return;
    }
    const stale=dirty&&(data?.revision!==next.revision||date!==(day?next.tomorrow:next.today));
    data=next;status();
    if(stale||conflict&&dirty){
      conflict=true;
      controls();
      notify('The saved version changed. Copy your edits, then reload before saving.');
      return;
    }
    display(dirty);
  }
  async function submit(action,message){
    const gen=version;
    const schedule=action==='paper_approve',plan=action==='paper_plan';
    const time=$(plan?'dailyClock':'sendClock').value;
    if((schedule||plan)&&!/^\d\d:\d\d$/.test(time))return notify('Choose a UK time first.');
    if(schedule && !day && time<=clock.format(Date.now()))return notify('Choose a future UK time or switch to tomorrow.');
    if(schedule&&(!$('approve').checked||!body||body.length>4096))return;
    if(plan&&dirty&&!confirm('Your edits are unsaved. Only the section choices will be used. Keep editing after setting the schedule?'))return;
    if(message&&!confirm(message))return;
    const settings={issue:date,time,body,hidden:hidden(),overrides:overrides()};
    const response=await write(action,settings,data?.revision);
    if(gen!==version)return;
    if(!response){
      conflict=true;controls();notify('Change unconfirmed. Reload to check the latest version before trying again.');return;
    }
    data=response;status();
    display((plan||action==='paper_stop')&&dirty);
    notify(({paper_save:'Draft saved privately. This blocks automatic delivery for this date.',
      paper_approve:'Approved for 😈Main Chat😈 in the test group at '+time+' UK. The saved text is locked.',
      paper_stop:'Delivery paused. Check 😈Main Chat😈 in the test group for any post already in progress.',
      paper_cancel:'Approval cancelled. Your draft is private.',paper_discard:'Draft discarded.',
      paper_plan:'Automatic delivery enabled for 😈Main Chat😈 in the test group.'})[action]);
  }
  $('paperDate').onchange=()=>{
    if(dirty&&!confirm('Discard unsaved edits and change date?')){$('paperDate').value=String(day);return;}
    day=Number($('paperDate').value);display();
  };
  $('reloadPaper').onclick=()=>{
    if(dirty&&!confirm('Discard your unsaved edits and reload?'))return;
    dirty=false;conflict=false;$('refresh').click();
  };
  $('paperSave').onclick=()=>submit('paper_save');
  $('discardPaper').onclick=()=>submit('paper_discard','Discard the saved draft and any edits? If daily delivery is on, the bot can build a fresh issue on this date.');
  $('schedulePaper').onclick=()=>submit('paper_approve','Send this exact edition to 😈Main Chat😈 in the test group on '+issueDate(instant)+' at '+$('sendClock').value+' UK?');
  $('dailyStart').onclick=()=>submit('paper_plan','Automatically publish to 😈Main Chat😈 in the test group every day at '+$('dailyClock').value+' UK using the selected sections? Saved drafts stay private.');
  $('paperStop').onclick=()=>submit('paper_stop','Pause daily publication and return pending approvals to drafts?');
  $('cancelPaper').onclick=()=>submit('paper_cancel','Cancel this delivery and keep it as a private draft?');
  $('approve').onchange=controls;
  $('copy').onclick=async()=>{
    const gen=version;
    if(!$('approve').checked||!body||body.length>4096)return;
    try{await navigator.clipboard.writeText(body);if(gen===version)notify('Copied to the clipboard. No message sent.');}
    catch{if(gen===version)notify('Select and copy the preview manually.');}
  };
  function clear(){
    version++;data=null;rounds=[];fields=[];body=date='';day=0;record=null;dirty=conflict=locked=false;busy=true;
    for(const id of ['sections','paperHistory','savePaperStatus','preview','window','notice','length','paperMode','paperPhase'])$(id).replaceChildren();
    $('approve').checked=false;controls();
  }
  return {load,clear,busy(value){busy=value;controls();}};
}
