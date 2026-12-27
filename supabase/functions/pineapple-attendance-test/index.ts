import {deliverClub,prepareBooking,validWeek} from './club-week.mjs';
import {validateBatch} from './weekly.mjs';
// Attendance-only test delivery. No game jobs or voter storage.
const url=Deno.env.get("SUPABASE_URL")!,key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,token=Deno.env.get("TELEGRAM_BOT_TOKEN")!;
const owner="b5646017-ed08-4ee0-8979-bf80fa0b070e";
const chat="-1003721235759";
const topics:Record<string,number>={cjs:777,afterdark:776,ecclesia:775,socials:781};
const headers={apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"};
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const cors={"Access-Control-Allow-Origin":"https://thepineapplelounge.co.uk","Access-Control-Allow-Headers":"authorization,apikey,content-type","Access-Control-Allow-Methods":"POST,OPTIONS","Cache-Control":"no-store"};
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:cors});
const unclear='Delivery unconfirmed. Check the test topic before taking any further action.';
const conflicts:Record<string,string>={
  changed:'The calendar has changed. Generate the week again and review it.',
  overlap:'At least one event is already queued or has a delivery record. Check the batches and posting history.',
  paused:'The test poll schedule is paused. Check Bot Hub before scheduling.',
  invalid:'Check the selected week, time and events.'
};
async function rpc(op:string,data:unknown={}){
 const r=await fetch(url+'/rest/v1/rpc/pine_attendance_v1',{method:'POST',headers,body:JSON.stringify({op,data}),redirect:'error',signal:AbortSignal.timeout(7000)});
 if(!r.ok)throw Error('Attendance unavailable');
 return await r.json();
}
async function clubRpc(op:string,data:unknown){
 const r=await fetch(url+'/rest/v1/rpc/pine_club_week_v1',{method:'POST',headers,body:JSON.stringify({op,data}),redirect:'error',signal:AbortSignal.timeout(12000)});
 if(!r.ok)throw Error('Club week unavailable');
 return await r.json();
}
async function clubAction(b:any){
 if(!validWeek(b.week))return reply({error:'Choose a valid Monday.'},400);
 const review=await clubRpc('preview',{week:b.week});
 if(review.status!=='ok')return reply({error:'Choose this week or one of the next eight weeks.'},400);
 if(b.action==='club_preview')return reply(review);
 let data;
 try{data=await prepareBooking(b,review,identify)}
 catch{return reply({error:'Check the saved poll, calendar and time. Refresh the club previews.'},409)}
 const saved=await clubRpc('book',data);
 if(saved&&Object.hasOwn(conflicts,saved.status))return reply({error:conflicts[saved.status]},409);
 if(saved?.status!==(b.ref?'attached':'queued'))throw Error('Booking not confirmed');
 return reply({status:saved.status,scheduled_at:saved.scheduled_at});
}
async function identify(item:any){
 // Preserve the previous receipt check for older polls. Events are locked
 // independently of wording and option order by the database transaction.
 const p=item.poll;
 const old=JSON.stringify([item.topic,'[TEST] '+p.question,p.options,p.multiple_answers,false]);
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(old));
 return {...item,fingerprint:Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('')};
}

async function publish(item:any){
 const {topic,poll}=item;
 if(!Object.hasOwn(topics,topic)||poll.anonymous!==false)throw Error('Invalid test destination');
 const question='[TEST] '+poll.question;
 const payload={chat_id:chat,message_thread_id:topics[topic],question,options:poll.options.map((text:string)=>({text})),type:'regular',is_anonymous:false,allows_multiple_answers:poll.multiple_answers};
 try{
  const r=await fetch('https://api.telegram.org/bot'+token+'/sendPoll',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),redirect:'error',signal:AbortSignal.timeout(15000)});
  const d=await r.json(),m=d?.result,p=m?.poll;
  if(r.ok&&d.ok===true&&Number.isSafeInteger(m?.message_id)&&m.message_id>0&&String(m.chat?.id)===chat&&
     m.message_thread_id===topics[topic]&&p?.is_anonymous===false&&p.is_closed===false&&p.type==='regular'&&
     typeof p.id==='string'&&p.id.length>0&&p.question===question&&p.allows_multiple_answers===poll.multiple_answers&&
     Array.isArray(p.options)&&p.options.length===poll.options.length&&p.options.every((o:any,i:number)=>o.text===poll.options[i]))
    return {status:'sent',destination:'test',topic:topics[topic],message_id:m.message_id,poll_id:p.id};
  if(r.status>=400&&r.status<500&&d?.ok===false)return {status:'failed',error:'Telegram declined this attendance poll. Check the test topic.'};
 }catch{/* No automatic retries or replacement posts. */}
 return {status:'uncertain',error:unclear};
}

async function deliver(job:any){
 let result:any;
 try{
  const clean=validateBatch({week:job.week,items:[job.item]});
  result=Object.hasOwn(job.item,'clubPack')?
    await deliverClub(job,{url,headers,token,chat,topics,clubRpc,publish}):
    await publish(clean.items[0]);
 }catch{
  // A missed start or changed input is held before making a delivery attempt.
  result={status:'held',error:'Check the event details and the time before continuing.'};
 }
 const stored=await rpc('finish',{id:job.id,result:result.status,message_id:result.message_id??null});
 if(stored?.status!=='recorded')throw Error('History unconfirmed');
 return result;
}
async function dispatch(req:Request){
 const ticket=req.headers.get('x-attendance-wake');
 if(!ticket||!uuid.test(ticket)||(await rpc('ticket',{ticket}))?.ok!==true)return reply({error:'Denied'},403);
 const started=Date.now();
 let count=0;
 while(count<16&&Date.now()-started<16000){
   const job=await rpc('claim');
   if(job?.status!=='claimed')break;
   const result=await deliver(job);
   if(result.status!=='sent')break;
   count++;
 }
 return reply({status:'ok',count});
}

Deno.serve(async (req:Request)=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(req.method!=='POST')return reply({error:'Method not allowed'},405);
 try{
  const size=Number(req.headers.get('content-length'));
  if(size>6400000)return reply({error:'Batch too large'},413);
  const b=await req.json().catch(()=>null);
  if(!b||b.environment!=='test')return reply({error:'Test group only'},400);
  if(size>256000&&b.action!=='book_club_week')return reply({error:'Batch too large'},413);
  if(b.action==='dispatch')return await dispatch(req);
  const bearer=req.headers.get('Authorization');
  if(!bearer?.startsWith('Bearer '))return reply({error:'Sign in required'},401);
  const auth=await fetch(url+'/auth/v1/user',{headers:{apikey:key,Authorization:bearer},redirect:'error',signal:AbortSignal.timeout(7000)});
  if(!auth.ok)return reply({error:'Sign in required'},401);
  if((await auth.json()).id!==owner)return reply({error:'Forbidden'},403);
  if(b.action==='club_preview'||b.action==='book_club_week')return await clubAction(b);
  if(b.action==='history'){
   const r=await fetch(url+'/rest/v1/attendance_test_deliveries?select=topic,status,message_id,created_at,updated_at&order=created_at.desc&limit=100',{headers,redirect:'error'});
   if(!r.ok)return reply({error:'Could not load delivery history'},502);
   return reply({status:'ok',deliveries:(await r.json()).map((x:any)=>({...x,thread_id:topics[x.topic]}))});
  }
  if(b.action==='list_attendance')return reply(await rpc('list'));
  if(b.action==='cancel_attendance'){
    if(typeof b.batch_id!=='string'||!uuid.test(b.batch_id))return reply({error:'Select a batch.'},400);
    const cancelled=await rpc('cancel',{batch_id:b.batch_id});
    return cancelled.count?reply(cancelled):reply({error:'No pending polls to cancel. Refresh the batch list.'},409);
  }
  const schedule=b.action==='schedule_attendance';
  if(!schedule&&(typeof b.topic!=='string'||!Object.hasOwn(topics,b.topic)))return reply({error:'Select a test topic.'},400);
  if(b.action==='check')return reply({status:'configured',destination:'test',topic:topics[b.topic]});
  if(b.action==='send_test'){
    const example=await publish({topic:b.topic,poll:{question:'Attendance TEST — club and pre-drinks (not a real event)',options:['Pre-drinks only','Club only','Both','Still deciding',"Can't make it"],multiple_answers:false,anonymous:false}});
    return reply(example,example.status==='sent'?200:502);
  }
  if(!schedule&&b.action!=='send_attendance')return reply({error:'Invalid action'},400);
  if(schedule?typeof b.local_time!=='string':('local_time' in b||'scheduled_at' in b))return reply({error:'Check delivery time.'},400);
  let checked;
  try{
   checked=validateBatch({week:b.week,items:schedule?b.items:[b],local_time:schedule?b.local_time:null});
  }catch(err){
   return reply({error:err instanceof Error&&err.constructor===Error?err.message:'Check the selected events.'},400);
  }
  const saved=await rpc('reserve',{...checked,items:await Promise.all(checked.items.map(identify))});
  if(saved&&Object.hasOwn(conflicts,saved.status))return reply({error:conflicts[saved.status]},409);
  if(schedule){
    if(saved?.status!=='queued')throw Error('Booking not confirmed');
    return reply(saved);
  }
  if(saved?.status==='sent'&&saved.duplicate===true)return reply({...saved,topic:topics[b.topic],destination:'test'});
  if(saved?.status!=='claimed')throw Error('Delivery not confirmed');
  const delivered=await deliver(saved);
  return reply(delivered,delivered.status==='sent'?200:502);
 }catch{
   return reply({status:'uncertain',error:'Request unconfirmed. Check the batch list, posting history and test topic.'},500);
 }
});
