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
 if(b.environment!=="test"||typeof b.topic!=="string"||!Object.hasOwn(topics,b.topic))return reply({error:"Approved test topic required"},400);
 if(b.action==="check")return reply({status:"configured",destination:"test",topic:topics[b.topic]});
 if(b.action!=="send_test")return reply({error:"Invalid action"},400);
 // Only synthetic test polls until attendance delivery is verified.
 const question="🍍 Attendance TEST — club and pre-drinks (not a real event)";
 const options=["Pre-drinks only","Club only","Both","Still deciding","Can't make it"].map(text=>({text}));
 const r=await fetch("https://api.telegram.org/bot"+token+"/sendPoll",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({chat_id:chat,message_thread_id:topics[b.topic],question,options,type:"regular",is_anonymous:false,allows_multiple_answers:false}),signal:AbortSignal.timeout(15000)});
 const d=await r.json();
 if(!d.ok||!d.result?.message_id)return reply({status:r.status>=500?"uncertain":"failed",error:"Telegram did not confirm delivery; check topic before retrying"},502);
 if(String(d.result.chat?.id)!==chat||Number(d.result.message_thread_id)!==topics[b.topic])return reply({status:"uncertain",error:"Destination confirmation mismatch; check test group"},502);
 return reply({status:"sent",destination:"test",topic:topics[b.topic],message_id:d.result.message_id,poll_id:d.result.poll?.id});
 }catch{return reply({status:"uncertain",error:"Request not confirmed; check test topic before retrying"},500)}
});
