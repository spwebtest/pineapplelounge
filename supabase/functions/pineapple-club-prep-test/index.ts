// No bot credential, delivery action, or caller-specified booking. Only the
// private weekly timer can give this worker a club to prepare.
import {buildClub} from './prepare.mjs';
import {validWeek} from '../pineapple-attendance-test/club-week.mjs';
const url=Deno.env.get('SUPABASE_URL')!, key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const owner="b5646017-ed08-4ee0-8979-bf80fa0b070e";
const cors={'Access-Control-Allow-Origin':'https://thepineapplelounge.co.uk','Access-Control-Allow-Headers':'authorization,apikey,content-type','Access-Control-Allow-Methods':'POST,OPTIONS','Cache-Control':'no-store'};
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:cors});
const denied=()=>reply({error:'Access denied.'},403);
async function rpc(op:string,data:unknown){
  const r=await fetch(url+'/rest/v1/rpc/pine_club_auto_v1',{
    method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},
    body:JSON.stringify({op,data}),redirect:'error',signal:AbortSignal.timeout(14000)
  });
  if(!r.ok)throw Error('Unavailable');
  return await r.json();
}
Deno.serve(async(req:Request)=>{
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
  if(req.method!=='POST')return denied();
  try{
    if(Number(req.headers.get('content-length'))>2048)return denied();
    const b=await req.json();
    if(b?.environment!=='test')return denied();
    if(b.action==='prepare'){
      const ticket=req.headers.get('x-club-prep');
      if(!ticket||!(/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(ticket)))return denied();
      const job=await rpc('start',{ticket});
      if(job?.status!=='ready')return denied();
      let result;
      try{result=await buildClub(job.review,job.topic)}
      catch{result={status:'review'}}
      const saved=await rpc('complete',{lease:job.lease,...result});
      return reply({status:saved.status});
    }
    if(b.action!=='settings'||!validWeek(b.week))return denied();
    const bearer=req.headers.get('Authorization');
    if(!bearer?.startsWith('Bearer '))return denied();
    const auth=await fetch(url+'/auth/v1/user',{headers:{apikey:key,Authorization:bearer},redirect:'error',signal:AbortSignal.timeout(6000)});
    if(!auth.ok||(await auth.json()).id!==owner)return denied();
    if('mode' in b&&(!['auto','manual'].includes(b.mode)||!Number.isSafeInteger(b.revision)))return denied();
    const view=await rpc('settings',{week:b.week,mode:b.mode,revision:b.revision});
    return reply(view,view.status==='ok'?200:409);
  }catch{
    return reply({error:'Refresh the weekly settings to check preparation.'},503);
  }
});
