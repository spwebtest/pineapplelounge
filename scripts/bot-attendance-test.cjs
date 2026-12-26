// Exercise the real attendance script with a small DOM and strict, offline fetch fixtures.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const html = fs.readFileSync(path.join(__dirname, '..', 'attendance-weekly-test.html'), 'utf8');
const [editor, attendance] = Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g), m=>m[1]);
const auth = editor.slice(editor.indexOf('async function authenticate('), editor.indexOf("$('signin').onclick="));
const owner = auth.match(/user\?\.id!=='([^']+)'/)[1];
const tick=()=>new Promise(resolve=>setImmediate(resolve));
class Element {
  constructor(tag) {
    this.tag=tag; this.value=''; this.checked=false; this.disabled=false;
    this.children=[]; this.style={}; this.textContent='';
  }
  get isConnected(){return this.attached||!!this.parent?.isConnected}
  setAttribute(k,v){this[k]=v}
  addEventListener(k,fn){this['on'+k]=fn}
  append(...els){for(const el of els){el.parent=this;this.children.push(el)}}
  replaceChildren(...els){for(const el of this.children)el.parent=null;this.children=[];this.append(...els)}
  querySelectorAll(selector){
    assert.equal(selector,'input:checked');
    return this.children.map(label=>label.children[0]).filter(el=>el.checked);
  }
  closest(){return this}
  scrollIntoView(){}
  click(){if(!this.disabled)return this.onclick()}
  edit(value){this.value=value;this.oninput()}
  toggle(){this.checked=!this.checked;this.onchange?.()}
}
function fixture(){
  const calls=[],unexpected=[],prompts=[],clipboard=[];
  const ids=Object.fromEntries(Array.from(html.matchAll(/\bid="([^"]+)"/g),m=>[m[1],Object.assign(new Element(m[1]),{attached:true,id:m[1]})]));
  const doc={
    getElementById:id=>ids[id],
    createElement:t=>new Element(t),
    createTextNode:t=>Object.assign(new Element('#text'),{textContent:t}),
    addEventListener:(key,fn)=>{doc['on'+key]=fn}
  };
  ids.attendanceSource.value='both';
  ids.attendanceMode.value='single';
  ids.attendanceDestination.value='cjs';
  ids.attendanceTone.value='standard';
  const state={id:owner,duplicate:false,uncertain:false,active:true,confirm:true,batches:[]};
  const mock=data=>({ok:true,json:async()=>data});
  const fetch=async(url,opts)=>{
    const endpoint=new URL(url).pathname;
    // As in the public calendar, this week's results start on today's UK date.
    const event_date=ids.attendanceWeek.value<'2026-12-26'?'2026-12-26':ids.attendanceWeek.value;
    const event=(id,title,club,associated_club)=>({id,title,club,associated_club,event_date});
    if(endpoint==='/rest/v1/weekly_public_events')return mock([
      event(1,'Club night','Afterdark'), {...event(2,'Night one','Ecclesia'),event_time:'18:00:00'},
      {...event(3,state.repeated?'Night one':'Night two','Ecclesia'),event_time:state.ambiguous?'18:00:00':'19:30:00'},event(6,'Night three','CJ’s')
    ]);
    if(endpoint==='/rest/v1/upcoming_public_socials')return mock([
      event(state.sameId?1:4,'Pre-drinks','Bar','Afterdark'),event(5,'Independent social','Afterdark',null),event(7,'Unsupported club','Bar','Unlisted')
    ]);
    if(endpoint==='/auth/v1/token'){
      if(state.pending)await state.pending;
      return mock({access_token:'offline',refresh_token:'fixture',user:{id:state.id}});
    }
    if(endpoint==='/functions/v1/pineapple-attendance-test'){
      const body=JSON.parse(opts.body);
      calls.push(body);
      if(state.uncertain)throw Error('Offline mock timeout');
      if(body.action==='schedule_attendance'){
        if(state.reject)return {ok:false,status:409,json:async()=>({error:'Events changed. Generate again.'})};
        const batch={batch_id:'test-batch',week:body.week,scheduled_at:body.local_time+':00Z',counts:{queued:body.items.length}};
        state.batches=[batch];
        return mock({status:'queued',count:body.items.length,batch_id:batch.batch_id,scheduled_at:batch.scheduled_at,clock_active:state.active});
      }
      if(body.action==='list_attendance')return mock({status:'ok',batches:state.batches,clock_active:state.active});
      if(body.action==='cancel_attendance'){
        const item=state.batches.find(x=>x.batch_id===body.batch_id),count=item.counts.queued;
        item.counts={cancelled:count};
        return mock({status:'cancelled',count});
      }
      if(body.action==='history')return mock({status:'ok',deliveries:[{topic:'cjs',status:'sent',thread_id:777,message_id:11,created_at:'2026-12-15T10:00:00Z'},{topic:'cjs',status:'uncertain',thread_id:777,message_id:12,created_at:'2026-12-15T11:00:00Z'}]});
      return mock({status:'sent',duplicate:state.duplicate,topic:776,message_id:10});
    }
    unexpected.push(endpoint);
    throw Error('Unexpected mock request');
  };
  const fixed=Date.parse('2026-12-26T12:00:00Z');
  class FixedDate extends Date {
    constructor(...args){super(...(args.length?args:[fixed]))}
    static now(){return fixed}
  }
  const scope={Date:FixedDate,document:doc,navigator:{clipboard:{writeText:async value=>clipboard.push(value)}},URLSearchParams,
    fetch,localStorage:{getItem:()=>'{"refreshToken":"fixture"}',setItem(){}},
    confirm:text=>{prompts.push(text);return state.confirm}};
  vm.runInNewContext(editor+'\n'+attendance,scope);
  const cards=()=>ids.attendanceWeeklyPreview.children.filter(el=>el.tag==='section').map(card=>{
    const [heading,question,answers,note,approval,send,result]=card.children;
    assert.equal(card.children.length,7,'The only voting control on a weekly card is approval');
    return {heading:heading.textContent,question,answers,note,approve:approval.children[0],send,result};
  });
  const batch=()=>ids.attendanceWeeklyPreview.children.find(el=>el.tag==='button');
  const collect=root=>[root,...root.children.flatMap(collect)];
  const control=id=>collect(ids.attendanceWeeklyPreview).find(el=>el.id===id);
  return {ids,calls,unexpected,prompts,state,cards,batch,clipboard,control};
}
module.exports=(async()=>{
  const {ids,calls,state,cards,batch,unexpected,prompts,clipboard}=fixture();
  const visibility=/Anyone who can see the poll in Telegram can see each voter’s name and choices/;
  await tick();
  assert.equal(calls.length,0);
  assert.match(html,/<option value="main" disabled>/);
  assert.match(html,/<p id="attendanceTiming"><strong>Attendance polls stay open\.<\/strong>[^<]*automatic results post/);
  assert.match(html,/Attendance polls stay open and have no game points/);
  assert.match(html,visibility);
  assert.doesNotMatch(html,/id="anonymous"|anonymous voting|hide voter names/i);
  assert.equal(ids.anonymous,undefined);
  assert.equal(ids.previewType.textContent,'Named voting · One answer · Stays open');
  await ids.attendanceWeekly.click();
  const [cjs,club,ecclesia,social]=cards();
  assert.deepEqual(cards().map(x=>x.heading),['CJ’s · TEST','Afterdark · TEST','Ecclesia · TEST','Socials / Events · TEST']);
  assert.match(club.answers.value,/^Pre-drinks only\nClub only\nBoth/);
  assert.match(ecclesia.note.textContent,/Multiple answers/);
  assert.match(social.question.value,/Independent social/);
  for(const card of cards()){
    assert.match(card.note.textContent,/Named voting.*Stays open/);
    assert.match(card.note.textContent,visibility);
  }
  club.approve.toggle();
  club.question.edit(club.question.value+'?');
  assert.equal(club.approve.checked,false);
  assert.match(club.note.textContent,visibility);
  club.approve.toggle();ecclesia.approve.toggle();
  const original=ecclesia.answers.value;
  ecclesia.answers.edit('Yes\nyes');
  assert.equal(ecclesia.approve.checked,false);
  ecclesia.approve.toggle();
  await batch().click();
  assert.equal(calls.length,0,'Invalid batch should not post anything');
  ecclesia.answers.edit(original);ecclesia.approve.toggle();
  let resume;
  state.pending=new Promise(done=>resume=done);
  const sending=batch().click();
  for(const card of [club,ecclesia]){
    for(const key of ['approve','question','answers','send'])assert.ok(card[key].disabled);
    card.send.click();
  }
  assert.equal(calls.length,0);
  resume();await sending;
  assert.deepEqual(calls.map(x=>[x.topic,x.poll.anonymous,x.poll.multiple_answers]),[['afterdark',false,false],['ecclesia',false,true]]);
  await batch().click();
  assert.equal(calls.length,2,'Same cards must not resubmit');
  state.duplicate=true;
  await cjs.send.click();
  assert.match(cjs.result.textContent,/Already sent/);
  assert.match(cjs.result.children.at(-1).href,/^https:\/\/t.me\/c\/3721235759\//);
  state.uncertain=true;
  await social.send.click();await social.send.click();
  assert.equal(calls.length,4);
  assert.equal(prompts.length,3);
  for(const prompt of prompts)assert.match(prompt,visibility);
  assert.match(social.result.textContent,/check Telegram/);
  state.uncertain=false;
  await ids.attendanceHistoryLoad.click();
  const [sentRow,unconfirmed]=ids.attendanceHistoryRows.children;
  const pollUrl='https://t.me/c/3721235759/777/11';
  assert.equal(sentRow.children[2].href,pollUrl);
  assert.ok(!unconfirmed.children.some(el=>el.tag==='details'));
  const [,body,copy,feedback]=sentRow.children[3].children;
  assert.equal(clipboard.length,0);
  await copy.click();
  assert.equal(clipboard[0],body.value);
  assert.ok(body.value.includes('[TEST]')&&body.value.endsWith(pollUrl));
  assert.match(feedback.textContent,/Nothing sent/);
  assert.equal(calls.length,5,'Copying the reminder must not send any request');
  assert.deepEqual(calls.map(b=>[b.environment,b.action]),Array(4).fill(['test','send_attendance']).concat([['test','history']]));
  for(const request of calls.filter(x=>x.action==='send_attendance')){
    assert.deepEqual(Object.keys(request).sort(),['action','environment','events','poll','topic','week']);
    assert.equal(request.week,'2026-12-21');
    assert.ok(request.events.length>0&&request.events.every(e=>e.date==='2026-12-26'));
    assert.deepEqual(Object.keys(request.poll).sort(),['anonymous','multiple_answers','options','question']);
    assert.equal(request.poll.anonymous,false,'Attendance votes always have names');
  }
  const sample=fixture();
  await tick();
  await sample.ids.attendanceTestSend.click();
  assert.deepEqual(sample.calls,[{action:'send_test',environment:'test',topic:'cjs'}]);
  assert.match(sample.prompts[0],visibility);
  assert.deepEqual(sample.unexpected,[]);
  ids.attendanceMode.value='multi';ids.attendanceMode.onchange();
  const choose=(...numbers)=>ids.attendanceEvents.children.forEach((l,i)=>l.children[0].checked=numbers.includes(i));
  choose(0,1);ids.attendanceBuild.click();
  assert.match(ids.attendanceStatus.textContent,/one supported Telegram topic/);
  ids.attendanceMode.value='combined';ids.attendanceMode.onchange();choose(0,4);ids.attendanceBuild.click();
  assert.equal(ids.attendanceDestination.value,'afterdark');
  assert.equal(ids.previewAnswers.children.length,5);
  assert.equal(ids.manualDraft.open,true);
  assert.equal(ids.previewType.textContent,'Named voting · One answer · Stays open');
  ids.multiple.checked=true;
  ids.multiple.oninput();
  assert.equal(ids.previewType.textContent,'Named voting · Multiple answers · Stays open');
  await ids.copyDraft.click();
  assert.ok(clipboard[1].startsWith(ids.question.value+'\n'));
  assert.match(ids.status.textContent,/choose named voting and leave the poll open/);
  assert.doesNotMatch(html,/pineapple-telegram-polls|telegram_poll_jobs|finish_game|result_seconds|game_mode|stopPoll|data-poll-tab/);
  for(const id of ['send','savePoll','addSeries','schedulePoll','scheduleSeries','postSeries','preset','goSchedule']){
    assert.equal(ids[id],undefined,'Attendance has no game control '+id);
  }
  assert.equal(calls.length,5);
  assert.deepEqual(unexpected,[]);
  const stale=fixture();
  await tick();await stale.ids.attendanceWeekly.click();
  stale.state.id='guest';
  const poll=stale.cards()[0];
  await poll.send.click();
  assert.equal(stale.calls.length,0);
  assert.equal(poll.question.disabled,false,'Authentication failure must permit edits');
  stale.state.id=owner;
  stale.state.pending=new Promise(done=>resume=done);
  const pending=poll.send.click();
  stale.ids.attendanceCombinedDemo.click();
  resume();await pending;
  assert.equal(stale.calls.length,0,'Replaced preview must not send after sign-in');
  const stopped=fixture();
  await tick();await stopped.ids.attendanceWeekly.click();
  const [first,second]=stopped.cards();
  first.approve.toggle();second.approve.toggle();
  stopped.state.uncertain=true;
  await stopped.batch().click();
  assert.equal(stopped.calls.length,1,'Uncertain delivery must pause batch');
  assert.equal(first.send.disabled,true);
  assert.equal(second.send.disabled,false);
  assert.deepEqual([...stale.unexpected,...stopped.unexpected],[]);

  const weekly=fixture();
  await tick();await weekly.ids.attendanceNextWeek.click();
  assert.equal(weekly.ids.attendanceWeek.value,'2026-12-28');
  assert.match(weekly.ids.attendanceWeekLabel.textContent,/28 Dec 2026.*3 Jan 2027/);
  const control=weekly.control;
  assert.equal(control('attendanceScheduleAt').value,'2026-12-28T09:00');
  assert.equal(control('attendanceSchedule').disabled,true);
  assert.equal(weekly.calls.length,0);
  assert.ok(weekly.cards().every(x=>!x.approve.checked));
  const [night,combined]=weekly.cards();
  night.approve.toggle();combined.approve.toggle();
  const when=control('attendanceScheduleAt'),schedule=control('attendanceSchedule');
  const queueStatus=control('attendanceBatchStatus');
  assert.equal(schedule.disabled,false);
  when.value='2026-12-29T09:00';await schedule.click();
  assert.match(queueStatus.textContent,/first selected event/);
  when.value='2026-12-26T12:01';await schedule.click();
  assert.match(queueStatus.textContent,/2 minutes/);
  assert.equal(weekly.calls.length,0);
  when.value='2026-12-28T09:15';
  weekly.state.confirm=false;await schedule.click();
  assert.equal(weekly.calls.length,0);
  weekly.state.confirm=true;
  weekly.state.reject=true;await schedule.click();
  assert.match(queueStatus.textContent,/Events changed/);
  assert.equal(schedule.disabled,false);
  weekly.state.reject=false;
  await schedule.click();
  assert.deepEqual(weekly.calls.map(x=>x.action),['schedule_attendance','schedule_attendance','list_attendance']);
  const booked=weekly.calls[1];
  assert.equal(booked.environment,'test');
  assert.equal(booked.week,'2026-12-28');
  assert.equal(booked.local_time,'2026-12-28T09:15');
  assert.deepEqual(booked.items.map(x=>x.topic),['cjs','afterdark']);
  assert.deepEqual(booked.items[1].events,[
    {source:'clubs',id:'1',date:booked.week,title:'Club night',time:'',club:'Afterdark',association:''},
    {source:'socials',id:'4',date:booked.week,title:'Pre-drinks',time:'',club:'Bar',association:'Afterdark'}
  ]);
  assert.equal(booked.items[1].poll.anonymous,false);
  assert.match(queueStatus.textContent,/2 polls queued/);
  assert.match(night.result.textContent,/Queued for/);
  assert.ok(night.send.disabled&&combined.send.disabled&&schedule.disabled);
  assert.match(weekly.prompts.at(-1),/09:15 UK/);
  assert.match(weekly.prompts.at(-1),visibility);
  const rows=weekly.ids.attendanceBatchesRows;
  assert.match(rows.children[0].children[2].textContent,/2 queued/);
  const cancel=rows.children[0].children.at(-1);
  weekly.state.confirm=false;await cancel.click();
  assert.equal(weekly.calls.length,3);
  weekly.state.confirm=true;await cancel.click();
  assert.deepEqual(weekly.calls[3],{action:'cancel_attendance',environment:'test',batch_id:'test-batch'});
  assert.match(weekly.ids.attendanceBatchesStatus.textContent,/2 pending polls cancelled/);
  assert.ok(!rows.children[0].children.some(x=>x.tag==='button'));
  assert.ok(weekly.calls.every(x=>x.environment==='test'));
  await weekly.ids.attendanceThisWeek.click();
  assert.equal(weekly.ids.attendanceWeek.value,'2026-12-21');
  assert.ok(weekly.cards().every(x=>!x.approve.checked));
  const paused=fixture();await tick();
  paused.state.active=false;await paused.ids.attendanceBatchesLoad.click();
  assert.match(paused.ids.attendanceClock.textContent,/paused/);
  await paused.ids.attendanceNextWeek.click();
  paused.cards()[0].approve.toggle();
  await paused.control('attendanceSchedule').click();
  assert.equal(paused.calls.length,1);
  const interrupted=fixture();await tick();await interrupted.ids.attendanceNextWeek.click();
  const selected=interrupted.cards()[1];
  selected.approve.toggle();
  interrupted.state.uncertain=true;
  await interrupted.control('attendanceSchedule').click();
  assert.ok(selected.send.disabled&&selected.approve.disabled);
  assert.match(selected.result.textContent,/unconfirmed/);
  assert.equal(interrupted.calls.length,1);
  const changed=fixture();await tick();await changed.ids.attendanceNextWeek.click();
  changed.cards()[0].approve.toggle();
  changed.state.pending=new Promise(done=>resume=done);
  const scheduling=changed.control('attendanceSchedule').click();
  await changed.ids.attendanceThisWeek.click();
  resume();await scheduling;
  assert.equal(changed.calls.length,0);
  changed.ids.attendanceCombinedDemo.click();
  assert.ok(changed.cards()[0].send.disabled);
  assert.equal(changed.control('attendanceSchedule'),undefined);
  const overlap=fixture();await tick();
  overlap.state.sameId=true;
  overlap.state.repeated=true;
  await overlap.ids.attendanceNextWeek.click();
  assert.match(overlap.cards()[1].answers.value,/Pre-drinks only/);
  const shared=overlap.cards()[2];
  assert.match(shared.answers.value,/18:00/);
  assert.match(shared.answers.value,/19:30/);
  overlap.state.ambiguous=true;
  await overlap.ids.attendanceNextWeek.click();
  assert.ok(overlap.cards()[2].approve.disabled&&overlap.cards()[2].send.disabled);
  assert.equal(overlap.calls.length,0);
  console.log('Attendance fixtures passed · manual delivery, weekly previews, scheduling, cancellation, stale and uncertain requests.');
})().catch(err=>{console.error(err);process.exitCode=1});
