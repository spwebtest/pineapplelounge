// Private adapter for the isolated queue's one durable wake record. The
// dispatcher owns delivery of due versions. No SQL or destination from callers.
const chat=-1003721235759,username='pine_teaser_test_login';
const identity=`select current_user::text as effective, session_user::text as session,
 current_database() as database, pg_has_role(current_user,'pine_teaser_worker','USAGE') as member,
 (select not (rolsuper or rolcreaterole or rolcreatedb or rolreplication or rolbypassrls)
  from pg_catalog.pg_roles where rolname=current_user) as restricted,
 has_table_privilege('pine_daily_queue_test.calendar_timer','SELECT,UPDATE,INSERT,DELETE,TRUNCATE') as direct`;
const readSQL='select pine_daily_queue_test.timer_read() as value';
const replaceSQL='select pine_daily_queue_test.timer_replace($1::bigint,$2::text::jsonb) as value';
const natural=n=>Number.isSafeInteger(n)&&n>=0;
function record(value){
 if(!value||Object.keys(value).sort().join(',')!=='dueAt,retries,status,version')throw Error('Invalid timer record');
 const {version,status,dueAt,retries}=value;
 if(!natural(version)||version>=Number.MAX_SAFE_INTEGER||!natural(retries)||retries>3||
    !['idle','armed','running','pending','retry','review'].includes(status)||
    (['idle','review'].includes(status)?dueAt!==null:!natural(dueAt))||
    (['idle','armed','review'].includes(status)&&retries!==0)||
    (status==='retry'&&retries===0))throw Error('Invalid timer record');
 return Object.freeze({version,status,dueAt,retries});
}
export function createStagingCalendarTimer({environment,projectRef,password,ca,postgresFactory,excludedChatIds}={}){
 if(environment!=='isolated-test'||projectRef!=='iiykbpyfgqnzuhapvubp'||typeof password!=='string'||
    password.length<16||password.length>512||typeof ca!=='string'||!ca.startsWith('-----BEGIN CERTIFICATE-----')||
    ca.length>20000||typeof postgresFactory!=='function'||!Array.isArray(excludedChatIds)||!excludedChatIds.length||
    excludedChatIds.some(x=>!Number.isSafeInteger(x)||x>=0||x===chat))throw Error('Explicit test timer configuration required');
 const client=postgresFactory({host:'db.iiykbpyfgqnzuhapvubp.supabase.co',port:5432,database:'postgres',username,password,
  ssl:{ca,rejectUnauthorized:true},prepare:false,max:1,connect_timeout:5,idle_timeout:10,
  connection:{statement_timeout:5000,lock_timeout:3000,application_name:'pineapple-calendar-timer'}});
 let closed=false;
 async function invoke(sql,args){
  if(closed)throw Error('Calendar timer closed');
  try{return await client.begin(async tx=>{
   const rows=await tx.unsafe(identity,[],{prepare:false}),r=rows[0];
   if(rows.length!==1||r.effective!==username||r.session!==username||r.database!=='postgres'||
      r.member!==true||r.restricted!==true||r.direct!==false)throw Error('Identity rejected');
   const result=await tx.unsafe(sql,args,{prepare:false});
   if(result.length!==1)throw Error('Invalid response');
   const v=result[0].value;
   if(sql===readSQL)return record(v);
   if(typeof v!=='boolean')throw Error('Unconfirmed timer write');
   return v;
  });}catch{throw Error('Calendar timer unavailable');}
 }
 return Object.freeze({
  read:()=>invoke(readSQL,[]),
  async replace(expectedVersion,proposed){
   const next=record(proposed);
   if(!natural(expectedVersion)||next.version!==expectedVersion+1)throw Error('Invalid timer version');
   return invoke(replaceSQL,[expectedVersion,JSON.stringify(next)]);
  },
  async close(){
   if(!closed){closed=true;try{await client.end({timeout:2});}catch{throw Error('Calendar timer close unavailable');}}
  }
 });
}
