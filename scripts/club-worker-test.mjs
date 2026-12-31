// The real handler with an in-memory Deno host. No live endpoints, tokens or accounts.
import {test,beforeEach,afterEach,after} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
const entry=new URL('../supabase/functions/pineapple-attendance-test/index.ts',import.meta.url);
const loader=registerHooks({
  load(url,context,next){
    if(url!==entry.href)return next(url,context);
    const source=readFileSync(entry,'utf8')
      .replace(/const owner="[^"]+";/,'const owner="dummy-owner";')
      .replace(/const chat="[^"]+";/,'const chat="-12345";');
    return {format:'module-typescript',source,shortCircuit:true};
  }
});
const original={fetch:globalThis.fetch,Deno:globalThis.Deno,now:Date.now};
const base='https://fixture.invalid', week='2026-12-28', local_time=week+'T09:00';
const uid=n=>'aaaaaaaa-2222-4000-8000-'+String(n).padStart(12,'0');
const batch_id=uid(900), ticket=uid(901);
const event={source:'clubs',id:uid(1),date:'2026-12-30',title:'Sample event',time:'20:30',club:'Afterdark',association:''};
const social={...event,source:'socials',title:'Pre-drinks',time:'18:30',club:'Bar',association:'Afterdark'};
const poll={question:'Are you going?',options:['Attending','Maybe'],multiple_answers:false,anonymous:false};
const item={topic:'afterdark',events:[event],poll};
const schedule={action:'schedule_attendance',week,items:[item],local_time};
const immediate={action:'send_attendance',week,...item};
const claimed=(details=item,n=1)=>({status:'claimed',week,id:uid(100+n),item:details});
let handler,state;
const json=(data,status=200)=>Response.json(data,{status});
function rpc(op,data){
  state.ops.push({op,data});
  switch(op){
    case 'ticket':return {ok:state.tickets.delete(data.ticket)};
    case 'claim':return state.jobs.shift()||{status:'idle'};
    case 'finish':return state.finish||{status:'recorded'};
    case 'reserve':
      if(state.reservation)return state.reservation;
      if(!data.scheduled_at)return claimed(data.items[0]);
      state.batch={batch_id,week:data.week,scheduled_at:data.scheduled_at,counts:{queued:data.items.length}};
      return {status:'queued',batch_id,scheduled_at:data.scheduled_at,count:data.items.length,clock_active:true};
    case 'list':return {status:'ok',clock_active:state.active,batches:state.batch?[state.batch]:[]};
    case 'cancel':{
      const count=data.batch_id===state.batch?.batch_id?state.batch.counts.queued||0:0;
      if(count)state.batch.counts={cancelled:count};
      return {status:'cancelled',count};
    }
    default:state.unexpected.push('Unexpected RPC');throw Error('Unexpected RPC');
  }
}
async function offline(url,options){
  if(url===base+'/auth/v1/user'){
    state.auth++;
    if(options.headers.Authorization!=='Bearer offline')return json({},401);
    return json({id:state.owner?'dummy-owner':'guest'});
  }
  if(url===base+'/rest/v1/rpc/pine_club_week_v1'){
    const {op,data}=JSON.parse(options.body);
    if(op==='preview')return json(state.review);
    if(op==='check')return json({status:state.mode==='stale'?'changed':'current'});
    if(op==='book'){
      if(state.booked)return json({status:'overlap'});
      state.booked=data;
      return json({status:data.ref?'attached':'queued',scheduled_at:data.scheduled_at||state.review.clubs[0].booking.due});
    }
  }
  if(url.startsWith(base+'/rest/v1/calendar_test_deliveries')){
    if(options.method==='POST'&&state.mode==='duplicate')return json({},409);
    state.historyRow={...state.historyRow,...JSON.parse(options.body)};
    return json([state.historyRow]);
  }
  if(['https://api.telegram.org/botdummy/sendPhoto','https://api.telegram.org/botdummy/sendMessage'].includes(url)){
    const method=url.split('/').pop(), b=options.body;
    state.order.push(method);
    const m={message_id:10+state.order.length,chat:{id:b.get('chat_id')},message_thread_id:Number(b.get('message_thread_id'))};
    if(method==='sendPhoto'){
      if(state.mode==='photoTimeout')throw Error('Lost receipt');
      m.photo=[{}];
      if(state.mode==='wrongPhoto')m.message_thread_id++;
    }else{
      if(state.mode==='linksDeclined')return json({ok:false},400);
      m.text=b.get('text');
      m.entities=JSON.parse(b.get('entities'));
      state.noCards=JSON.parse(b.get('link_preview_options')).is_disabled;
      state.firstUrl=m.entities[0].url;
      state.secondUrl=m.entities[1].url;
      if(state.mode==='wrongLink')m.entities[0].url='https://wrong.example';
    }
    return json({ok:true,result:m});
  }
  if(url===base+'/rest/v1/rpc/pine_attendance_v1'){
    const {op,data}=JSON.parse(options.body);
    return json(rpc(op,data));
  }
  if(url.startsWith(base+'/rest/v1/attendance_test_deliveries?')){
    state.history++;return json([{topic:'afterdark',status:'sent',message_id:51}]);
  }
  if(url==='https://api.telegram.org/botdummy/sendPoll'){
    const p=JSON.parse(options.body);
    state.sends.push(p);state.order.push('sendPoll');
    if(state.mode==='timeout')throw Error('Mock timeout');
    if(state.mode==='failed')return json({ok:false},400);
    if(state.mode==='outage')return json({ok:false},503);
    const receipt={message_id:51,chat:{id:p.chat_id},message_thread_id:p.message_thread_id,
      poll:{id:'dummy-poll',question:p.question,options:p.options,type:'regular',is_closed:false,
        allows_multiple_answers:p.allows_multiple_answers,is_anonymous:false}};
    if(state.mode==='wrong topic')receipt.message_thread_id++;
    if(state.mode==='wrong question')receipt.poll.question='Different event';
    if(state.mode==='wrong choices')receipt.poll.options.reverse();
    if(state.mode==='anonymous')receipt.poll.is_anonymous=true;
    if(state.mode==='closed')receipt.poll.is_closed=true;
    return json({ok:true,result:receipt});
  }
  state.unexpected.push('Unexpected request'); throw Error('No network');
}
globalThis.Deno={env:{get:k=>k==='SUPABASE_URL'?base:'dummy'},serve:fn=>{handler=fn}};
globalThis.fetch=offline;
Date.now=()=>Date.parse('2026-12-26T14:00:00Z');
try{await import(entry.href)}finally{loader.deregister()}
beforeEach(()=>{state={order:[],owner:true,active:true,auth:0,history:0,ops:[],jobs:[],tickets:new Set([ticket]),sends:[],unexpected:[]}});
afterEach(()=>assert.deepEqual(state.unexpected,[]));
after(()=>{
  globalThis.fetch=original.fetch;Date.now=original.now;
  if(original.Deno===undefined)delete globalThis.Deno;else globalThis.Deno=original.Deno;
});
async function post(body,code=200,headers={Authorization:'Bearer offline'}){
  const res=await handler(new Request(base,{method:'POST',headers,body:JSON.stringify({environment:'test',...body})}));
  const data=await res.json();
  assert.equal(res.status,code,JSON.stringify(data));
  return data;
}
const wake=(code=200,key=ticket)=>post({action:'dispatch'},code,{'x-attendance-wake':key});
const operations=()=>state.ops.map(x=>x.op);
test('all actions are test-only; user actions require the owner',async()=>{
  for(const body of [schedule,immediate,{action:'dispatch'},{action:'history'},{action:'list_attendance'},{action:'cancel_attendance',batch_id}]){
    await post({...body,environment:'main'},400);
  }
  assert.equal(state.auth,0);
  await post(immediate,401,{});
  await post(schedule,401,{Authorization:'Bearer invalid'});
  state.owner=false;
  for(const body of [schedule,immediate,{action:'history'},{action:'list_attendance'},{action:'cancel_attendance',batch_id}]){
    await post(body,403);
  }
  assert.deepEqual([state.ops.length,state.sends.length,state.history],[0,0,0]);
});
test('invalid topics, anonymous voting, timing mixups and repeated events fail before reservation',async()=>{
  for(const body of [{...immediate,topic:'elsewhere'},{...immediate,local_time},{...immediate,poll:{...poll,anonymous:true}},
    {...schedule,local_time:undefined},{...schedule,items:[item,item]},{...immediate,events:[]}]){
    await post(body,400);
  }
  assert.deepEqual(operations(),[]);
  assert.equal(state.sends.length,0);
});
test('booking stores a reviewed snapshot with source-aware event identity, without publishing',async()=>{
  const pair={...item,events:[{...event,id:event.id.toUpperCase()},social]};
  const result=await post({...schedule,items:[pair]});
  assert.equal(result.status,'queued');
  assert.equal(result.count,1);
  assert.deepEqual(operations(),['reserve']);
  const reservation=state.ops[0].data;
  assert.equal(reservation.scheduled_at,'2026-12-28T09:00:00.000Z');
  assert.deepEqual(reservation.items[0].events,[event,social]);
  assert.match(reservation.items[0].fingerprint,/^[0-9a-f]{64}$/);
  assert.equal(state.sends.length,0);
});
test('immediate action sends exactly once then recognises an existing receipt',async()=>{
  const result=await post(immediate);
  assert.equal(result.status,'sent');
  assert.deepEqual(operations(),['reserve','finish']);
  assert.equal(state.ops[0].data.scheduled_at,null);
  const [sent]=state.sends;
  assert.equal(sent.chat_id,'-12345');
  assert.equal(sent.message_thread_id,result.topic);
  assert.equal(sent.question,'[TEST] '+poll.question);
  assert.equal(sent.is_anonymous,false);
  assert.equal(sent.close_date,undefined);
  assert.equal(sent.open_period,undefined);
  assert.deepEqual(state.ops[1].data,{id:claimed().id,result:'sent',message_id:51});
  state.reservation={status:'sent',duplicate:true,message_id:51};
  const duplicate=await post({...immediate,poll:{...poll,question:'Changed wording?'}});
  assert.equal(duplicate.duplicate,true);
  assert.equal(duplicate.message_id,51);
  assert.equal(duplicate.topic,result.topic);
  assert.equal(state.sends.length,1);
  assert.deepEqual(operations(),['reserve','finish','reserve']);
});
test('calendar changes, event overlap and paused clock are visible conflicts, not sends',async()=>{
  for(const status of ['changed','overlap','paused']){
    state.reservation={status};
    const result=await post(schedule,409);
    assert.match(result.error,/calendar|queued|paused/);
  }
  state.reservation={status:'overlap'};
  await post(immediate,409);
  assert.deepEqual(operations(),Array(4).fill('reserve'));
  assert.equal(state.sends.length,0);
});
test('history, listing and cancellation operate without a poll send',async()=>{
  const history=await post({action:'history'});
  assert.equal(history.deliveries.length,1);
  assert.equal(history.deliveries[0].message_id,51);
  assert.equal(history.deliveries[0].thread_id,(await post({action:'check',topic:'afterdark'})).topic);
  await post(schedule);
  state.active=false;
  const list=await post({action:'list_attendance'});
  assert.equal(list.clock_active,false);
  assert.equal(list.batches[0].counts.queued,1);
  await post({action:'cancel_attendance',batch_id:'bad'},400);
  const cancel={action:'cancel_attendance',batch_id};
  assert.deepEqual(await post(cancel),{status:'cancelled',count:1});
  await post(cancel,409);
  assert.equal((await post({action:'list_attendance'})).batches[0].counts.cancelled,1);
  assert.deepEqual(operations(),['reserve','list','cancel','cancel','list']);
  assert.equal(state.sends.length,0);
});
test('worker uses exactly one ticket and only sends each claimed job once',async()=>{
  await post({action:'dispatch'},403,{});
  await wake(403,'invalid');
  assert.deepEqual(operations(),[]);
  state.jobs=[claimed(),claimed({...item,events:[{...event,id:uid(3)}]},2)];
  assert.deepEqual(await wake(),{status:'ok',count:2});
  await wake(403);
  assert.equal(state.auth,0);
  assert.deepEqual(operations(),['ticket','claim','finish','claim','finish','claim','ticket']);
  assert.equal(state.sends.length,2);
});
test('idle, paused or held reservations never cause publication',async()=>{
  for(const status of ['held','paused','idle']){
    state.tickets.add(ticket);
    state.jobs=[{status},claimed()];
    assert.equal((await wake()).count,0);
    assert.equal(state.jobs.length,1);
  }
  assert.equal(state.sends.length,0);
  assert.equal(state.ops.some(x=>x.op==='finish'),false);
});
for(const mode of ['held','failed','timeout','outage','wrong topic','wrong question','wrong choices','anonymous','closed']){
  test('dispatch stops the batch on '+mode+' with no replay',async()=>{
    state.mode=mode;
    const first=mode==='held'?claimed({...item,events:[{...event,date:'2026-12-21'}]}):claimed();
    state.jobs=[first,claimed(item,2)];
    assert.equal((await wake()).count,0);
    assert.equal(state.jobs.length,1);
    assert.deepEqual(operations(),['ticket','claim','finish']);
    const result=['held','failed'].includes(mode)?mode:'uncertain';
    assert.deepEqual(state.ops[2].data,{id:first.id,result,message_id:null});
    await wake(403);
    assert.equal(state.sends.length,mode==='held'?0:1);
  });
}
test('lost confirmation of recorded delivery stops dispatch without another send',async()=>{
  state.finish={status:'unknown'};
  state.jobs=[claimed(),claimed(item,2)];
  assert.equal((await wake(500)).status,'uncertain');
  assert.equal(state.jobs.length,1);
  assert.equal(state.sends.length,1);
  assert.deepEqual(operations(),['ticket','claim','finish']);
});

// Test-only transport. All requests are handled by the in-memory fetch above.
function clubSetup(topic='afterdark',existing=false,n=1){
  const club={afterdark:'Afterdark',cjs:"CJ's",ecclesia:'Ecclesia'}[topic];
  const booking=existing?{ref:uid(83),poll,due:week+'T09:00:00Z',status:'queued',attached:false}:null;
  const events=Array.from({length:n},(_,i)=>({category:'Club Events',club,event_date:i?'2027-01-20':event.date,
    id:uid(1+i),title:'Party '+i,event_time:'20:30'}));
  state.review={status:'ok',range_start:week,clock_active:true,links:{pineUrl:'https://example.org/diary',[topic+'Url']:'https://'+topic+'.example.org/'},
    clubs:[{topic,events,version:'reviewed',booking}]};
  const data=Buffer.alloc(55);
  data.set([137,80,78,71,13,10,26,10]);
  data.write('IHDR',12);data.writeUInt32BE(1080,16);data.writeUInt32BE(1200,20);data.write('IEND',47);
  return {action:'book_club_week',week,topic,poll,version:'reviewed',ref:booking?.ref||null,local_time:booking?null:local_time,
    images:Array(Math.ceil(n/10)).fill(data.toString('base64'))};
}
for(const topic of ['cjs','afterdark','ecclesia']){
  test('No send until claim, then confirmed artwork, labels and named poll · '+topic,async()=>{
    const data=clubSetup(topic,topic==='cjs',topic==='afterdark'?16:2);
    assert.equal((await post({action:'club_preview',week})).clubs.length,1);
    const booking=await post(data);
    assert.equal(booking.status,topic==='cjs'?'attached':'queued');
    assert.equal(state.order.length,0);
    await post(data,409);
    assert.equal(state.booked.item.events.length,1);
    state.jobs=[claimed(state.booked.item)];
    assert.equal((await wake()).count,1);
    assert.deepEqual(state.order,[...data.images.map(()=>'sendPhoto'),'sendPoll','sendMessage']);
    assert.equal(state.firstUrl,'https://example.org/diary');
    assert.equal(state.secondUrl,'https://'+topic+'.example.org/');
    assert.equal(state.noCards,true);
    assert.equal(state.historyRow.message_ids.length,data.images.length+1);
    assert.equal(state.historyRow.status,'sent');
    assert.equal(state.sends[0].is_anonymous,false);
    assert.equal(state.ops.find(o=>o.op==='finish').data.result,'sent');
  });
}
for(const mode of ['stale','duplicate','photoTimeout','wrongPhoto']){
 test('No poll or automatic replay if '+mode,async()=>{
  await post(clubSetup());
  state.mode=mode;
  state.jobs=[claimed(state.booked.item),claimed(item,2)];
  assert.equal((await wake()).count,0);
  assert.equal(state.jobs.length,1);
  assert.equal(state.sends.length,0);
  if(['stale','duplicate'].includes(mode))assert.equal(state.order.length,0);
  else assert.equal(state.historyRow.status,'uncertain');
  assert.equal(state.ops.find(x=>x.op==='finish').data.result,mode==='stale'?'held':'uncertain');
 });
}
for(const mode of ['linksDeclined','wrongLink']){
 test('Confirmed poll remains sent when links need review · '+mode,async()=>{
  await post(clubSetup());state.mode=mode;
  state.jobs=[claimed(state.booked.item),claimed(item,2)];
  assert.equal((await wake()).count,2);
  assert.deepEqual(state.order,['sendPhoto','sendPoll','sendMessage','sendPoll']);
  assert.equal(state.historyRow.status,'uncertain');
  assert.equal(state.ops.filter(o=>o.op==='finish')[0].data.result,'sent');
  assert.equal(state.ops.filter(o=>o.op==='finish')[0].data.message_id,51);
  assert.equal(state.sends.length,2);
 });
}
for(const mode of ['failed','timeout','wrong topic']){
 test('Unconfirmed poll holds remaining links, no replay · '+mode,async()=>{
  await post(clubSetup());state.mode=mode;state.jobs=[claimed(state.booked.item)];
  assert.equal((await wake()).count,0);
  assert.deepEqual(state.order,['sendPhoto','sendPoll']);
  assert.equal(state.historyRow.status,'uncertain');
 });
}
test('Invalid club week, missed consent, stale bookings, wrong topic and oversized input cannot book',async()=>{
 const data=clubSetup('cjs',true);
 await post({...data,environment:'main'},400);
 await post({...data,week:'2026-12-29'},400);
 for(const patch of [{ref:null},{ref:uid(99)},{version:'old'},{topic:'socials'},{local_time},{images:[]},{images:['not an image']}]){
   await post({...data,...patch},409);
 }
 state.review.clubs[0].booking.attached=true;
 await post(data,409);
 state.owner=false;
 await post(data,403);
 assert.equal(state.booked,undefined);assert.equal(state.order.length,0);
});
