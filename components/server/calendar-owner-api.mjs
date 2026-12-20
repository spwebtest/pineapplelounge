// Fixed-origin, owner-only interface for the isolated disabled planner.
// A production user is verified by the original Auth provider before opening
// a dedicated draft connection. Never pass the caller's session to PostgreSQL.
import {createHostAuthorizer} from './host-authorizer.mjs';
import {createDailyCalendarHost} from './daily-calendar-host.mjs';
const origins=new Set(['https://thepineapplelounge.co.uk','https://www.thepineapplelounge.co.uk']);
const issuer='https://gbmsovbnvokdqxvihyek.supabase.co';
const maxBytes=98304;
async function payload(req){
 if(!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')??'')||
   Number(req.headers.get('content-length'))>maxBytes||!req.body)throw Error();
 const reader=req.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
 let length=0,data='';
 while(true){
  const {value,done}=await reader.read();if(done)break;
  length+=value.length;if(length>maxBytes){await reader.cancel();throw Error();}
  data+=decoder.decode(value,{stream:true});
 }
 return JSON.parse(data+decoder.decode());
}
function parse(body){
 const keys=Object.keys(body).sort().join(',');
 if(keys==='op'&&body.op==='dates')return null;
 if(keys!=='entries,op'||body.op!=='saveDraft'||!Array.isArray(body.entries)||!body.entries.length||body.entries.length>7)throw Error();
 return body.entries.map(e=>{
  if(Object.keys(e).sort().join(',')!=='answer,approved,close,date,hintTimes,hints,question,release,revision,suspense,variants'||
   e.approved!==true||typeof e.suspense!=='boolean'||typeof e.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(e.date)||
   !Number.isInteger(e.revision)||e.revision<1||e.revision>2147483647||
   ![e.question,e.answer,e.release,e.close].every(v=>typeof v==='string'&&v.trim())||
   !Array.isArray(e.hints)||!Array.isArray(e.hintTimes)||!Array.isArray(e.variants))throw Error();
  return {...e,contentId:'teaser-'+e.date,reveal:'scheduled'};
 });
}
export function createCalendarOwnerAPI({publishableKey,lookupGrant,connect,fetchImpl,now=Date.now}){
 const authorize=createHostAuthorizer({authOrigin:issuer,publishableKey,lookupGrant,fetchImpl});
 return async req=>{
  const origin=req.headers.get('origin');
  const headers={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin'};
  const reply=(status,body={ok:false})=>new Response(JSON.stringify(body),{status,headers});
  if(!origins.has(origin))return reply(403);
  Object.assign(headers,{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'});
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(req.method!=='POST')return reply(405);
  const credential=req.headers.get('authorization');
  if(!credential)return reply(401);
  const capability='save-disabled-daily-calendar',scope='pineapple-games-test-806';
  const grant=await authorize(credential,capability,scope);
  if(!grant.allowed)return reply(403);
  let entries;
  try{entries=parse(await payload(req));}catch{return reply(400);}
  let db;
  try{
   db=await connect();
   if(!entries){
    const dates=await db.dates();
    if(!Array.isArray(dates)||dates.length>35||dates.some(d=>!d||Object.keys(d).sort().join(',')!=='closeAt,date,locked,releaseAt,revision'||
     typeof d.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d.date)||typeof d.locked!=='boolean'||!Number.isInteger(d.revision)||d.revision<1||
     !Number.isSafeInteger(d.releaseAt)||!Number.isSafeInteger(d.closeAt)||d.closeAt<=d.releaseAt))throw Error();
    return reply(200,{ok:true,dates});
   }
   const host=createDailyCalendarHost({environment:'isolated-test',excludedChatIds:[-1],now,
    authorizeHost:async(c,a,s)=>({allowed:c===credential&&a===capability&&s===scope&&grant.allowed===true}),
    store:db});
   const saved=await host.save({credential,entries,enabled:false});
   return reply(200,{ok:true,...saved});
  }catch(e){
   if(e.message==='Calendar save failed')return reply(409);
   return reply(503);
  }finally{try{await db?.close();}catch{}}
 };
}
