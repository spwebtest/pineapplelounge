// Trusted backend configuration only. The returned interface never exposes the store.
import {createHostAuthorizer} from './host-authorizer.mjs';
import {createDailyCalendarHost} from './daily-calendar-host.mjs';

const project='iiykbpyfgqnzuhapvubp';
const username='pine_calendar_test_writer';
const checkWriter=`select current_user=session_user and current_user='pine_calendar_test_writer'
 and current_database()='postgres' and not (rolsuper or rolcreaterole or rolcreatedb
 or rolreplication or rolbypassrls or rolinherit)
 and not exists(select from pg_catalog.pg_auth_members where member=r.oid)
 and not exists(select from pg_catalog.pg_class c where c.relnamespace='pine_daily_queue_test'::regnamespace
   and c.relkind in ('r','p','v','m') and has_table_privilege(c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE'))
 and not has_function_privilege('pine_daily_queue_test.materialize_calendar(jsonb,bigint,bigint)','EXECUTE')
 and has_function_privilege('pine_daily_queue_test.save_test_calendar(jsonb)','EXECUTE') as ok
 from pg_catalog.pg_roles r where rolname=current_user`;
export function createStagingCalendarHost({environment,projectRef,password,ca,postgresFactory,
 excludedChatIds,lookupGrant,publishableKey,fetchImpl,now}={}){
 if(environment!=='isolated-test'||projectRef!==project||typeof password!=='string'||password.length<16||
 password.length>512||typeof ca!=='string'||!ca.startsWith('-----BEGIN CERTIFICATE-----')||
 ca.length>20000||typeof postgresFactory!=='function')throw Error('Invalid calendar writer configuration');
 const authorizeHost=createHostAuthorizer({authOrigin:'https://'+project+'.supabase.co',publishableKey,lookupGrant,fetchImpl});
 let closed=false;
 const store={async materialize(rows){
  if(closed||!rows.length)throw Error('Unavailable');
  return client.begin(async tx=>{
   const identity=await tx.unsafe(checkWriter,[],{prepare:false});
   if(identity.length!==1||identity[0].ok!==true)throw Error('Writer rejected');
   const result=await tx.unsafe('select pine_daily_queue_test.save_test_calendar($1::text::jsonb) as counts',
    [JSON.stringify(rows)],{prepare:false});
   const counts=result[0]?.counts;
   if(result.length!==1||!counts||Object.keys(counts).sort().join(',')!=='inserted,revised,unchanged'||
     Object.values(counts).some(n=>!Number.isSafeInteger(n)||n<0)||
     counts.inserted+counts.revised+counts.unchanged!==rows.length)throw Error('Invalid receipt');
   return counts;
  });
 }};
 const host=createDailyCalendarHost({environment,authorizeHost,excludedChatIds,store,now});
 const client=postgresFactory({host:'db.'+project+'.supabase.co',port:5432,database:'postgres',username,password,
  ssl:{ca,rejectUnauthorized:true},prepare:false,max:1,connect_timeout:5,idle_timeout:10,
  connection:{statement_timeout:5000,lock_timeout:3000,application_name:'pine-calendar-test-writer'}});
 return Object.freeze({save:host.save,async close(){
  if(!closed){closed=true;try{await client.end({timeout:2});}catch{throw Error('Calendar writer close failed');}}
 }});
}
