// Attendance-only test delivery. No game jobs or voter storage.
const url=Deno.env.get("SUPABASE_URL")!,key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,token=Deno.env.get("TELEGRAM_BOT_TOKEN")!;
const owner="b5646017-ed08-4ee0-8979-bf80fa0b070e";
const chat="-1003721235759";
const topics:Record<string,number>={cjs:777,afterdark:776,ecclesia:775,socials:781};
Deno.serve(async req=>{
 const cors={"Access-Control-Allow-Origin":"https://thepineapplelounge.co.uk","Access-Control-Allow-Headers":"authorization,apikey,content-type","Access-Control-Allow-Methods":"POST,OPTIONS"};
 const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:cors});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return reply({error:"Method not allowed"},405);
 try{
 const bearer=req.headers.get("Authorization");
 if(!bearer?.startsWith("Bearer "))return reply({error:"Sign in required"},401);
 const auth=await fetch(url+"/auth/v1/user",{headers:{apikey:key,Authorization:bearer}});
 if(!auth.ok)return reply({error:"Sign in required"},401);
 if((await auth.json()).id!==owner)return reply({error:"Forbidden"},403);
 const b=await req.json();
 if(b.action==="history"&&b.environment==="test"){
 const r=await fetch(url+"/rest/v1/attendance_test_deliveries?select=topic,status,message_id,created_at,updated_at&order=created_at.desc&limit=100",{headers:{apikey:key,Authorization:"Bearer "+key}});
 if(!r.ok)return reply({error:"Could not load delivery history"},502);
 return reply({status:"ok",deliveries:(await r.json()).map((x:any)=>({...x,thread_id:topics[x.topic]}))});
 }

 if(b.environment!=="test"||typeof b.topic!=="string"||!Object.hasOwn(topics,b.topic))return reply({error:"Approved test topic required"},400);
 if(b.action==="check")return reply({status:"configured",destination:"test",topic:topics[b.topic]});
 if(!["send_test","send_attendance"].includes(b.action))return reply({error:"Invalid action"},400);
 let question="🍍 Attendance TEST — club and pre-drinks (not a real event)",answers=["Pre-drinks only","Club only","Both","Still deciding","Can't make it"],multiple=false,anonymous=false;
 if(b.action==="send_attendance"){
 const q=b.poll;
 if(!q||typeof q.question!=="string"||!q.question.trim()||q.question.trim().length>290||!Array.isArray(q.options)||q.options.length<2||q.options.length>12||q.options.some((a:unknown)=>typeof a!=="string"||!a.trim()||a.trim().length>100)||typeof q.multiple_answers!=="boolean"||typeof q.anonymous!=="boolean")return reply({error:"Invalid attendance poll"},400);
 answers=q.options.map((a:string)=>a.trim());
 if(new Set(answers.map(a=>a.toLowerCase())).size!==answers.length)return reply({error:"Duplicate answers"},400);
 question="[TEST] "+q.question.trim();multiple=q.multiple_answers;anonymous=q.anonymous;
 }
 const dbHeaders={apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json",Prefer:"return=representation"};
 let fingerprint="";
 if(b.action==="send_attendance"){
 const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify([b.topic,question,answers,multiple,anonymous])));
 fingerprint=Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,"0")).join("");
 const reservation=await fetch(url+"/rest/v1/attendance_test_deliveries",{method:"POST",headers:dbHeaders,body:JSON.stringify({fingerprint,topic:b.topic,status:"sending"})});
 if(!reservation.ok){
 const old=await fetch(url+"/rest/v1/attendance_test_deliveries?fingerprint=eq."+fingerprint,{headers:dbHeaders});
 const rows=old.ok?await old.json():[];
 if(rows[0]?.status==="sent")return reply({status:"sent",duplicate:true,destination:"test",topic:topics[b.topic],message_id:rows[0].message_id});
 return reply({status:"uncertain",error:"Existing or unavailable delivery reservation; check Telegram before retrying"},409);
 }
 }
 async function record(status:string,message_id:number|null=null){if(!fingerprint)return;const r=await fetch(url+"/rest/v1/attendance_test_deliveries?fingerprint=eq."+fingerprint,{method:"PATCH",headers:dbHeaders,body:JSON.stringify({status,message_id,updated_at:new Date().toISOString()})});if(!r.ok)throw Error("Delivery history not confirmed")}
 const options=answers.map(text=>({text}));
 const r=await fetch("https://api.telegram.org/bot"+token+"/sendPoll",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({chat_id:chat,message_thread_id:topics[b.topic],question,options,type:"regular",is_anonymous:anonymous,allows_multiple_answers:multiple}),signal:AbortSignal.timeout(15000)});
 const d=await r.json();
 if(!d.ok||!d.result?.message_id){await record(r.status>=500?"uncertain":"failed");return reply({status:r.status>=500?"uncertain":"failed",error:"Telegram did not confirm delivery; check topic before retrying"},502);}
 if(String(d.result.chat?.id)!==chat||Number(d.result.message_thread_id)!==topics[b.topic])return reply({status:"uncertain",error:"Destination confirmation mismatch; check test group"},502);
 await record("sent",d.result.message_id);
 return reply({status:"sent",destination:"test",topic:topics[b.topic],message_id:d.result.message_id,poll_id:d.result.poll?.id});
 }catch{return reply({status:"uncertain",error:"Request not confirmed; check test topic before retrying"},500)}
});
