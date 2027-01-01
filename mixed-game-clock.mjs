// Private worker adapter. A caller cannot specify messages, polls, chat IDs
// or topics. The clock gets one action from the server per single-use ticket.
const validID=n=>Number.isSafeInteger(n)&&n>0;
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(s);
const pollID=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(s);
const present=(s,n)=>typeof s==='string'&&s.trim()!==''&&[...s].length<=n;
function check(job){
 const {claim,op,title,round,count,item,message,poll,horizon}=job;
 if(!uuid(claim)||!['open','reveal','close'].includes(op)||!present(title,100)||!validID(round)||
   !validID(count)||round>count||count>100||!validID(horizon)||horizon>65000)throw Error('Invalid action');
 const {type,question,answer,options,seconds}=item;
 if(!validID(seconds)||seconds<15||seconds>600||!Array.isArray(options)||
   !['open','poll','true-false'].includes(type)||!present(question,type==='open'?1000:300))throw Error('Invalid round');
 if(type==='open'){
  if(options.length||!present(answer,256)||poll!==null||op==='close')throw Error('Invalid open round');
 }else{
  if(!options.every(x=>present(x,100)&&!/[\u0000-\u001f\u007f]/.test(x))||options.length<2||options.length>12||
    new Set(options.map(x=>x.trim().toLowerCase().replace(/\s+/g,' '))).size!==options.length||
    (answer!==''&&!options.includes(answer))||
    (type==='true-false'&&(!answer||JSON.stringify(options)!=='["True","False"]')))throw Error('Invalid poll');
  if(op!=='open'&&!pollID(poll))throw Error('Unconfirmed poll');
 }
 if(op==='open'?message!==null||poll!==null:!validID(message))throw Error('Unconfirmed opening');
}
function action({op,title,round,count,item,message},room){
 const {type,question,answer,options,seconds}=item;
 const step=round+' / '+count;
 const header=title+' · '+step;
 const common={chat_id:room.chat,message_thread_id:room.topic,disable_notification:true};
 if(op==='close')return ['stopPoll',{chat_id:room.chat,message_id:message}];
 if(op==='open'&&type!=='open'){
  const label=header+'\n\n'+question;
  return ['sendPoll',{...common,question:label.length<=300?label:question,
   options:options.map(text=>({text})),type:'regular',allows_multiple_answers:false,
   is_anonymous:false,open_period:seconds}];
 }
 const optionsOff={link_preview_options:{is_disabled:true}};
 if(op==='open')return ['sendMessage',{...common,...optionsOff,
   text:header+'\n\n'+question+'\n\nPost your guesses in this topic. You have '+seconds+' seconds.'}];
 const result=answer?'Answer · '+answer:'Voting has closed. See the poll for the final result.';
 return ['sendMessage',{...common,...optionsOff,
  text:header+'\n\n'+result+(round===count?'\n\nThat’s the final round. Thanks for playing!':''),
  reply_parameters:{message_id:message,allow_sending_without_reply:true}}];
}
function receipt(msg,method,job,room){
 if(method==='stopPoll'){
  if(msg?.id!==job.poll||msg?.is_closed!==true)throw Error('Stop unconfirmed');
  return {poll:msg.id};
 }
 if(msg?.chat?.id!==room.chat||msg?.message_thread_id!==room.topic||
  !validID(msg.message_id)||!validID(msg.date))throw Error('Test receipt unconfirmed');
 if(method==='sendPoll'){
  const p=msg.poll;
  if(!pollID(p?.id)||p.type!=='regular'||p.is_anonymous!==false||
    p.allows_multiple_answers!==false||!Array.isArray(p.options)||p.options.length!==job.item.options.length||
    p.options.some((x,i)=>x.text!==job.item.options[i]))throw Error('Test poll unconfirmed');
  return {message:msg.message_id,date:msg.date,poll:p.id};
 }
 return {message:msg.message_id,date:msg.date};
}

export async function dispatchMixed(ticket,{rpc,free,api,room}){
 if(!uuid(ticket)||!Number.isSafeInteger(room?.chat)||room.chat>=0||!validID(room.topic))return false;
 const job=await rpc('claim',{ticket});
 if(!uuid(job?.claim))return false;
 const guard={claim:job.claim};
 try{
  check(job);
  // Stop is always allowed, even if games have just been paused.
  if(job.op!=='close'&&await free(job.horizon)!==true){
   await rpc('blocked',guard);return true;
  }
  const [method,body]=action(job,room);
  if((await rpc('ready',guard))?.ok!==true)return true;
  const details=receipt(await api(method,body),method,job,room);
  const op={open:'opened',close:'closed',reveal:'revealed'}[job.op];
  if((await rpc(op,{...guard,...details}))?.ok!==true)throw Error('Receipt lost');
  return true;
 }catch{
  // Ambiguous delivery is terminal. Never retry sends or move the game on.
  await rpc('failed',guard);
  throw Error('Review the test topic');
 }
}

export function mixedHandler({url,key,token,room,gamesURL,slotKey,proof,request=fetch}){
 if(url!=='https://gbmsovbnvokdqxvihyek.supabase.co'||gamesURL!=='https://iiykbpyfgqnzuhapvubp.supabase.co'
    ||!key||!token||!slotKey||!/^[a-f0-9]{64}$/.test(proof))throw Error('Unavailable');
 async function post(endpoint,body,headers,ms){
  const r=await request(endpoint,{
    method:'POST',headers:{'Content-Type':'application/json',...headers},
    body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(ms)
  });
  if(!r.ok)throw Error('Unavailable');
  return r.json();
 }
 const rpc=(op,p)=>post(url+'/rest/v1/rpc/pine_mixed_worker_v1',{op,p},
  {apikey:key,Authorization:'Bearer '+key},4500);
 const free=horizon=>post(gamesURL+'/rest/v1/rpc/pine_mixed_slot_v1',{proof,horizon},{apikey:slotKey},5500);
 const api=async(method,body)=>{
  const r=await post('https://api.telegram.org/bot'+token+'/'+method,body,{},10000);
  if(r?.ok!==true)throw Error('Unconfirmed');
  return r.result;
 };
 return async req=>{
  if(req.method!=='POST')return new Response(null,{status:403});
  try{
   const ok=await dispatchMixed(req.headers.get('x-mixed-ticket'),{rpc,free,api,room});
   return new Response(null,{status:ok?204:403});
  }catch{return new Response(null,{status:503});}
 };
}
