/** Test-project, restricted-worker calendar lookups only. No answers, direct
 * tables, caller-selected scope or write/approval privileges.
 */
const chat=-1003721235759,topic=806,username='pine_teaser_test_login';
const identity="select current_user::text as effective, session_user::text as session, current_database() as database, pg_has_role(current_user,'pine_teaser_worker','USAGE') as member, (select not (rolsuper or rolcreaterole or rolcreatedb or rolreplication or rolbypassrls) from pg_roles where rolname=current_user) as restricted";
// Up to 32 future days plus current and recovery windows. SQL returns
// one overflow row so an oversized result cannot silently drop a round.
function windows(rows){
 if(!Array.isArray(rows)||rows.length>35)throw Error('Invalid calendar');
 const ids=new Set();
 const uk=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit'});
 const date=t=>uk.format(t).split('/').reverse().join('-');
 return Object.freeze(rows.map(r=>{
  if(!r||Object.keys(r).sort().join(',')!=='closeAt,enabled,releaseAt,revision,roundId'||
   r.enabled!==true||!Number.isInteger(r.revision)||r.revision<1||r.revision>2147483647||
   !Number.isSafeInteger(r.releaseAt)||r.releaseAt<0||!Number.isSafeInteger(r.closeAt)||
   r.closeAt<=r.releaseAt||r.closeAt-r.releaseAt>86400000||date(r.releaseAt)!==date(r.closeAt)||
   r.roundId!=='daily-'+date(r.releaseAt)||ids.has(r.roundId))throw Error('Invalid window');
  ids.add(r.roundId);
  return Object.freeze({...r});
 }));
}
const queries=Object.freeze({
 schedule:'select pine_daily_queue_test.calendar_windows($1::bigint,$2::bigint) as value',
 current:'select pine_daily_queue_test.current_calendar_round($1::bigint,$2::bigint) as value',
 nextWake:'select pine_daily_queue_test.next_calendar_wake($1::bigint,$2::bigint) as value'
});
export function createStagingCalendarDiscovery({environment,projectRef,password,ca,postgresFactory,excludedChatIds}={}){
 if(environment!=='isolated-test'||projectRef!=='iiykbpyfgqnzuhapvubp'||typeof password!=='string'||password.length<16||password.length>512||typeof ca!=='string'||!ca.startsWith('-----BEGIN CERTIFICATE-----')||ca.length>20000||typeof postgresFactory!=='function'||
 !Array.isArray(excludedChatIds)||!excludedChatIds.length||excludedChatIds.some(x=>!Number.isSafeInteger(x)||x>=0||x===chat))throw Error('Explicit test discovery configuration required');
 const client=postgresFactory({host:'db.iiykbpyfgqnzuhapvubp.supabase.co',port:5432,database:'postgres',username,password,ssl:{ca,rejectUnauthorized:true},prepare:false,max:1,connect_timeout:5,idle_timeout:10,connection:{statement_timeout:5000,lock_timeout:3000,application_name:'pineapple-calendar-test'}});
 let closed=false;
 async function lookup(op){
  if(closed)throw Error('Calendar discovery closed');
  try{return await client.begin(async tx=>{
   const rows=await tx.unsafe(identity,[],{prepare:false}),r=rows[0];
   if(rows.length!==1||r.effective!==username||r.session!==username||r.database!=='postgres'||r.member!==true||r.restricted!==true)throw Error('Identity rejected');
   const result=await tx.unsafe(queries[op],[chat,topic],{prepare:false});
   if(result.length!==1)throw Error('Invalid response');
   const v=result[0].value;
   if(op==='schedule')return windows(v);
   if(v===null)return null;
   const keys=op==='nextWake'?'dueAt,revision,roundId,testChatId,topicId':'revision,roundId,testChatId,topicId';
   if(!v||Object.keys(v).sort().join(',')!==keys||v.testChatId!==chat||v.topicId!==topic||typeof v.roundId!=='string'||!/^daily-\d{4}-\d{2}-\d{2}$/.test(v.roundId)||
   !Number.isInteger(v.revision)||v.revision<1||v.revision>2147483647||(op==='nextWake'&&(!Number.isSafeInteger(v.dueAt)||v.dueAt<0)))throw Error('Invalid discovery scope');
   return Object.freeze({...v});
  });}catch{throw Error('Calendar discovery unavailable');}
 }
 return Object.freeze({schedule:()=>lookup('schedule'),current:()=>lookup('current'),nextWake:()=>lookup('nextWake'),async close(){if(!closed){closed=true;try{await client.end({timeout:2});}catch{throw Error('Calendar discovery close unavailable');}}}});
}
