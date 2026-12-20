// Server only. Use one durable timer per isolated test deployment. The timer
// adapter must atomically replace the record AND its scheduled callback. It
// returns true on commit and false on a version conflict. A null dueAt disarms
// it. The callback carries only the version and must be authenticated upstream.
// Initial record: {version:0,status:'idle',dueAt:null,retries:0}.
// Save/guess handlers signal after committing. Also signal at startup so an
// interrupted save-to-signal handoff can be recovered without polling all day.
const maxRetries=3, leaseMs=60000, backoffMs=15000;
const timestamp=n=>Number.isSafeInteger(n)&&n>=0;
const timed=['armed','running','pending','retry'];
const outcome=status=>({status});
function record(value){
 if(!value||!timestamp(value.version)||value.version===Number.MAX_SAFE_INTEGER||
    !timestamp(value.retries)||value.retries>maxRetries||
    !(timed.includes(value.status)?timestamp(value.dueAt):
     ['idle','review'].includes(value.status)&&value.dueAt===null))throw Error('Invalid calendar timer');
 return Object.freeze({version:value.version,status:value.status,dueAt:value.dueAt,retries:value.retries});
}
export function createCalendarWakeCoordinator({environment,enabled=false,until,now=Date.now,runner,timer}={}){
 if(environment!=='isolated-test'||typeof enabled!=='boolean'||!timestamp(until)||
    typeof now!=='function'||typeof runner?.wake!=='function'||typeof timer?.read!=='function'||
    typeof timer.replace!=='function')throw Error('Invalid calendar wake configuration');
 const clock=()=>{const t=now();if(!timestamp(t))throw Error('Invalid clock');return t;};
 const read=async()=>record(await timer.read());
 async function change(previous,status,dueAt=null,retries=0){
  const next=record({version:previous.version+1,status,dueAt,retries});
  const written=await timer.replace(previous.version,next);
  if(written!==true&&written!==false)throw Error('Unconfirmed timer write');
  return written?next:null;
 }
 const summary=r=>r.dueAt===null?outcome(r.status):{status:r.status,dueAt:r.dueAt,version:r.version};
 async function signal(){
  try{
   if(!enabled||clock()>=until)return outcome('inactive');
   for(let i=0;i<4;i++){
    const saved=await read(),t=clock();
    if(t>=until)return outcome('inactive');
    if(saved.status==='review'||saved.status==='pending'||saved.status==='retry'||
       (saved.status==='armed'&&saved.dueAt<=t))return summary(saved);
    // Never run a second worker while the current one is deciding its next
    // deadline. A pending signal is consumed by that worker or its replacement.
    const next=saved.status==='running'?
     await change(saved,'pending',saved.dueAt,saved.retries):
     await change(saved,'armed',t);
    if(next)return summary(next);
   }
  }catch{/* Caller can retry a failed timer handoff without exposing errors. */}
  return outcome('unavailable');
 }
 function plan(result,saved,t){
  if(t>=until)return ['idle'];
  if(result?.status==='review')return ['review'];
  if(result?.status==='idle'||result?.status==='waiting'){
   if(result.status==='waiting'&&!timestamp(result.dueAt))return ['review'];
   if(saved.status==='pending')return ['armed',t];
   if(result.status==='idle'||result.dueAt>=until)return ['idle'];
   if(result.dueAt>t)return ['armed',result.dueAt];
   // A fresh deadline can fall due between the runner lookup and our commit.
  }else if(result?.status!=='retry'&&result?.status!=='inactive')return ['review'];
  if(result.status==='retry'&&!timestamp(result.dueAt))return ['review'];
  if(saved.retries>=maxRetries)return ['review'];
  const dueAt=Math.max(t+backoffMs*2**saved.retries,result.status==='retry'?result.dueAt:0);
  return dueAt<until?['retry',dueAt,saved.retries+1]:['idle'];
 }
 async function wake(version){
  try{
   if(!enabled||clock()>=until)return outcome('inactive');
   if(!timestamp(version))return outcome('stale');
   const saved=await read(),t=clock();
   if(t>=until)return outcome('inactive');
   if(saved.version!==version||saved.dueAt===null)return outcome('stale');
   if(saved.dueAt>t)return outcome('early');
   const abandoned=saved.status==='running'||saved.status==='pending';
   const retries=saved.retries+(abandoned?1:0);
   if(retries>maxRetries){
    const stop=await change(saved,'review');
    return stop?summary(stop):outcome('stale');
   }
   // Persist recovery BEFORE invoking the queue. If this process dies the
   // replacement reloads DB state. The queue owns claim safety and uncertain
   // outcomes. Nothing here retries a message body or bypasses a hold.
   const lease=await change(saved,'running',Math.min(until,t+leaseMs),retries);
   if(!lease||clock()>=lease.dueAt)return outcome('stale');
   let result;
   try{result=await runner.wake();}catch{result={status:'review'};}
   let owner=lease;
   for(let i=0;i<2;i++){
    const updated=await change(owner,...plan(result,owner,clock()));
    if(updated)return summary(updated);
    owner=await read();
    if(owner.version!==lease.version+1||owner.status!=='pending'||owner.dueAt!==lease.dueAt)
     return outcome('stale');
   }
   return outcome('stale');
  }catch{return outcome('unavailable');}
 }
 return Object.freeze({signal,wake});
}
