// Database adapter for the owner UI. Activation and worker calls are deliberately
// absent. Only the isolated server's private credential resolver can open it.
const username='pine_calendar_draft_login',host='db.iiykbpyfgqnzuhapvubp.supabase.co';
const identity=`select current_user=session_user and current_user='pine_calendar_draft_login'
 and current_database()='postgres' and not (rolsuper or rolcreaterole or rolcreatedb or rolreplication or rolbypassrls or rolinherit)
 and not exists(select from pg_catalog.pg_auth_members where member=r.oid)
 and not exists(select from pg_catalog.pg_class c where c.relnamespace='pine_daily_queue_test'::regnamespace
  and c.relkind in ('r','p','v','m') and has_table_privilege(c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE'))
 and not exists(select from pg_catalog.pg_proc p where p.pronamespace='pine_daily_queue_test'::regnamespace
  and p.proname not in ('owner_dates','save_disabled_week') and has_function_privilege(p.oid,'EXECUTE'))
 as ok from pg_catalog.pg_roles r where rolname=current_user`;
export function connectCalendarDrafts({projectRef,postgresFactory,password,ca}){
 if(projectRef!=='iiykbpyfgqnzuhapvubp'||typeof password!=='string'||password.length<16||password.length>512||
  typeof ca!=='string'||!ca.startsWith('-----BEGIN CERTIFICATE-----')||ca.length>20000)throw Error('Invalid draft configuration');
 const client=postgresFactory({host,username,port:5432,database:'postgres',password,ssl:{ca,rejectUnauthorized:true},max:1,
  prepare:false,connect_timeout:5,idle_timeout:5,connection:{statement_timeout:5000,lock_timeout:3000,application_name:'pine-test-drafts'}});
 let closed=false;
 async function operation(batch){
  if(closed)throw Error('Closed');
  return client.begin(async tx=>{
   const check=await tx.unsafe(identity);
   if(check.length!==1||check[0].ok!==true)throw Error('Draft identity rejected');
   if(!batch)return (await tx.unsafe('select pine_daily_queue_test.owner_dates() as value'))[0].value;
   const result=await tx.unsafe('select pine_daily_queue_test.save_disabled_week($1::text::jsonb) as value',[JSON.stringify(batch)],{prepare:false});
   const c=result[0]?.value;
   if(result.length!==1||!c||Object.keys(c).sort().join(',')!=='inserted,revised,unchanged'||
    Object.values(c).some(v=>!Number.isSafeInteger(v)||v<0)||c.inserted+c.revised+c.unchanged!==batch.length)throw Error('Invalid receipt');
   return c;
  });
 }
 return Object.freeze({dates:()=>operation(),materialize:rows=>operation(rows),
  async close(){if(!closed){closed=true;await client.end({timeout:2});}}});
}
