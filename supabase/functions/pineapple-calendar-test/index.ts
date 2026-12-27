import {createRemoteJWKSet,jwtVerify} from "npm:jose@5.10.0";
const githubKeys=createRemoteJWKSet(new URL("https://token.actions.githubusercontent.com/.well-known/jwks"));
const url=Deno.env.get("SUPABASE_URL")!,key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,bot=Deno.env.get("TELEGRAM_BOT_TOKEN")!;
const owner="b5646017-ed08-4ee0-8979-bf80fa0b070e",chat="-1003721235759";
const topics:Record<string,number>={cjs:777,afterdark:776,ecclesia:775,socials:781};
const db={apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"};
const table=url+"/rest/v1/calendar_test_deliveries";
function validMessage(id:unknown):id is number {
  return typeof id==="number" && Number.isSafeInteger(id) && id>0;
}
// A pack has one receipt per picture followed by one for its announcement.
function complete(ids:unknown,expected?:number){
  return Array.isArray(ids) && ids.length>=2 && ids.length<=7 &&
    (expected===undefined || ids.length===expected) &&
    ids.every(validMessage) && new Set(ids).size===ids.length;
}
// Club drafts contain two label / URL pairs. Keep the original text for
// free-form edits and independent socials. Never parse owner text as markup.
function announcementBody(topic:string, draft:string){
  const body=new FormData();
  const prefix="[TEST] ";
  body.set("text",prefix+draft.trim());
  if(topic==="socials")return body;
  const parts=draft.trim().split(/\r?\n/);
  if(parts.length!==5 || parts[2]!=="")return body;
  let text=prefix;
  const entities=[];
  for(const i of [0,3]){
    const label=parts[i].trim(), url=parts[i+1].trim();
    if(!label || label.length>150 || url.length>512 || !/^https:\/\/[^/]/i.test(url) ||
       /[\s\\<>"]/.test(url))return body;
    try{
      const link=new URL(url);
      if(link.username || link.password || !link.hostname.includes("."))return body;
    }catch{return body}
    if(i)text+="\n";
    entities.push({type:"text_link",offset:text.length,length:label.length,url});
    text+=label;
  }
  body.set("text",text);
  body.set("entities",JSON.stringify(entities));
  body.set("link_preview_options",JSON.stringify({is_disabled:true}));
  return body;
}
Deno.serve(async req=>{
const cors={"Access-Control-Allow-Origin":"https://thepineapplelounge.co.uk","Access-Control-Allow-Headers":"authorization,apikey,content-type","Access-Control-Allow-Methods":"POST,OPTIONS"};
const reply=(x:unknown,status=200)=>Response.json(x,{status,headers:cors});
if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
if(req.method!=="POST")return reply({error:"Method not allowed"},405);
let fingerprint="",ids:number[]=[];
async function record(status:string){const r=await fetch(table+"?fingerprint=eq."+fingerprint,{method:"PATCH",headers:db,body:JSON.stringify({status,message_ids:ids,updated_at:new Date().toISOString()})});if(!r.ok)throw Error("History update failed")}
try{
const bearer=req.headers.get("Authorization");if(!bearer?.startsWith("Bearer "))return reply({error:"Sign in required"},401);
let worker=false;
try {
const {payload:p}=await jwtVerify(bearer.slice(7),githubKeys,{issuer:"https://token.actions.githubusercontent.com",audience:"pineapple-calendar-test",algorithms:["RS256"],requiredClaims:["exp","iat","sub"],maxTokenAge:"5m"});
worker=p.repository==="spwebtest/pineapplelounge"&&p.ref==="refs/heads/main"&&p.workflow_ref==="spwebtest/pineapplelounge/.github/workflows/pineapple-calendar-delivery.yml@refs/heads/main"&&p.repository_id==="1401864250"&&p.repository_owner_id==="8846625"&&p.sub==="repo:spwebtest@8846625/pineapplelounge@1401864250:ref:refs/heads/main"&&(p.event_name==="workflow_dispatch"||(p.event_name==="schedule"&&new Date().toISOString().slice(0,10)==="2026-12-18"));
if(!worker)return reply({error:"Forbidden workflow"},403);
}catch {
const auth=await fetch(url+"/auth/v1/user",{headers:{apikey:key,Authorization:bearer}});
if(!auth.ok)return reply({error:"Sign in required"},401);
if((await auth.json()).id!==owner)return reply({error:"Forbidden"},403);
}
if(worker&&req.headers.get("content-type")?.includes("application/json"))return reply({status:"worker_authenticated",destination:"test"});
if(req.headers.get("content-type")?.includes("application/json")){
const b=await req.json();if(b.environment!=="test")return reply({error:"Test only"},400);
if(b.action==="history"){const r=await fetch(table+"?select=topic,status,message_ids,created_at,updated_at&order=created_at.desc&limit=100",{headers:db});if(!r.ok)return reply({error:"History unavailable"},502);return reply({deliveries:(await r.json()).map((x:any)=>({
  ...x,thread_id:topics[x.topic],
  status:x.status==="sent" && (!Object.hasOwn(topics,x.topic) || !complete(x.message_ids)) ? "uncertain" : x.status
}))})}
if(b.action==="check")return reply({status:"configured",destination:"test",topics});
return reply({error:"Invalid action"},400);
}
const size=Number(req.headers.get("content-length")||0);if(size>12000000)return reply({error:"Pack too large"},413);
const f=await req.formData(),topic=f.get("topic"),announcement=f.get("announcement"),files=f.getAll("images");
if(f.get("environment")!=="test"||f.get("approved")!=="true"||typeof topic!=="string"||!Object.hasOwn(topics,topic)||typeof announcement!=="string"||!announcement.trim()||announcement.length>4000||files.length<1||files.length>6)return reply({error:"Invalid approved test pack"},400);
const hashes:string[]=[];const hex=async (b:BufferSource)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",b)),x=>x.toString(16).padStart(2,"0")).join("");
for(const file of files){if(!(file instanceof File)||file.type!=="image/png"||file.size<24||file.size>5000000)return reply({error:"PNG required (max 5 MB each)"},400);const bytes=new Uint8Array(await file.arrayBuffer());if(![137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v))return reply({error:"Invalid PNG"},400);const v=new DataView(bytes.buffer),w=v.getUint32(16),h=v.getUint32(20);if(!w||!h||w+h>10000||Math.max(w/h,h/w)>20)return reply({error:"Invalid image dimensions"},400);hashes.push(await hex(bytes))}
const fp=await hex(new TextEncoder().encode(JSON.stringify([topic,announcement.trim(),hashes])));
const reserve=await fetch(table,{method:"POST",headers:db,body:JSON.stringify({fingerprint:fp,topic,status:"sending"})});
if(!reserve.ok){const old=await fetch(table+"?fingerprint=eq."+fp,{headers:db});const rows=old.ok?await old.json():[];if(rows.length===1 && rows[0]?.topic===topic && rows[0].status==="sent" && complete(rows[0].message_ids,files.length+1)){
  return reply({status:"sent",duplicate:true,message_ids:rows[0].message_ids,thread_id:topics[topic]});
}return reply({error:"Existing or unavailable reservation; inspect test topic before retrying"},409)}
fingerprint=fp;
async function send(method:string,body:FormData){body.set("chat_id",chat);body.set("message_thread_id",String(topics[topic as string]));const r=await fetch("https://api.telegram.org/bot"+bot+"/"+method,{method:"POST",body,signal:AbortSignal.timeout(20000)});const d=await r.json();
const m=d.result;
if(!r.ok || d.ok!==true || !validMessage(m?.message_id) || ids.includes(m.message_id) ||
  m.chat?.id!==Number(chat) || m.message_thread_id!==topics[topic as string]){
  throw Error("Delivery not confirmed");
}
ids.push(m.message_id);
await record("sending");
}
for(const file of files){const body=new FormData();body.set("photo",file);body.set("caption","[TEST] Upcoming events — month ahead");await send("sendPhoto",body)}
await send("sendMessage",announcementBody(topic,announcement));
if(!complete(ids,files.length+1))throw Error("Incomplete calendar receipts");
await record("sent");return reply({status:"sent",message_ids:ids,thread_id:topics[topic]});
}catch{if(fingerprint){try{await record("uncertain")}catch{}}return reply({status:"uncertain",message_ids:ids,error:"Delivery not confirmed; inspect test topic before retrying"},502)}
});