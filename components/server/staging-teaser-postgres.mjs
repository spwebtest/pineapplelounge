/** Server-only Postgres.js-compatible connector for the dedicated staging DB.
 * The factory is supplied by the trusted Edge entrypoint, not the browser.
 * No driver is installed or live credentials included in this candidate.
 */
import {createPrivateTeaserDbAdapter} from './private-teaser-db-adapter.mjs';

const stagingHost='db.iiykbpyfgqnzuhapvubp.supabase.co';
const workerLogin='pine_teaser_test_login';
const identity="select current_user::text as effective, session_user::text as session, current_database() as database, pg_has_role(current_user,'pine_teaser_worker','USAGE') as member, (select not (rolsuper or rolcreaterole or rolcreatedb or rolreplication or rolbypassrls) from pg_roles where rolname=current_user) as restricted";
const statements=new Map([
 ['select pine_teaser_private.load_runtime($1::date) as value',1],
 ['select pine_teaser_private.commit_runtime($1::date,$2::bigint,$3::text,$4::jsonb) as value',4],
 ['select pine_teaser_private.claim_reply($1::date,$2::uuid) as value',2],
 ['select pine_teaser_private.ready_reply($1::date,$2::text,$3::uuid) as value',3],
 ['select pine_teaser_private.finish_reply($1::date,$2::text,$3::uuid,$4::text,$5::bigint) as value',5],
]);
const correctIdentity=rows=>Array.isArray(rows)&&rows.length===1&&rows[0].effective===workerLogin&&rows[0].session===workerLogin&&rows[0].database==='postgres'&&rows[0].member===true&&rows[0].restricted===true;
const reject=()=>new Error('Staging database connection unavailable');
export function createStagingTeaserPostgres({environment,projectRef,host,username,password,ca,postgresFactory,verifyWorker,onDiagnostic}={}){
 if(environment!=='isolated-test'||projectRef!=='iiykbpyfgqnzuhapvubp'||host!==stagingHost||username!==workerLogin||
 typeof password!=='string'||password.length<20||password.length>512||typeof ca!=='string'||ca.length>20000||!ca.startsWith('-----BEGIN CERTIFICATE-----')||
 typeof postgresFactory!=='function'||typeof verifyWorker!=='function')throw Error('Explicit staging-only database configuration required');
 const diagnostic=(phase,error)=>{try{if(typeof onDiagnostic==='function'){const code=error?.code;const safe=['28P01','28000','42501','3D000','ETIMEDOUT','ECONNREFUSED','ENETUNREACH','EHOSTUNREACH','ENOTFOUND','EAI_AGAIN','CONNECT_TIMEOUT','CONNECTION_CLOSED','UNABLE_TO_VERIFY_LEAF_SIGNATURE','SELF_SIGNED_CERT_IN_CHAIN','ERR_TLS_CERT_ALTNAME_INVALID','CERT_HAS_EXPIRED'].includes(code)?code:'unknown';onDiagnostic({phase,code:safe});}}catch{}};
 let client;
 try{
  client=postgresFactory({host,port:5432,database:'postgres',username,password,
   ssl:{ca,rejectUnauthorized:true},prepare:false,max:1,connect_timeout:5,idle_timeout:10,
   connection:{statement_timeout:5000,lock_timeout:3000,application_name:'pineapple-teaser-test'}});
  if(!client||typeof client.begin!=='function'||typeof client.end!=='function')throw Error();
 }catch(error){diagnostic('open',error);throw reject();}
 let closed=false;
 async function query(statement,args){
  if(closed||!statements.has(statement)||!Array.isArray(args)||args.length!==statements.get(statement))throw reject();
  try{
   // Identity and operation execute on the same reserved session/transaction.
   // No arbitrary SQL can come from the adapter or webhook.
   return await client.begin(async tx=>{
    if(!correctIdentity(await tx.unsafe(identity,[],{prepare:false}))){diagnostic('identity',null);throw reject();}
    // Postgres.js serializes a parameter described as JSONB itself. The
    // generic adapter supplies encoded JSON; decode it once to avoid a JSON string.
    const bound=args.length===4&&statement.includes('.commit_runtime(')?[...args.slice(0,3),JSON.parse(args[3])]:args;
    return await tx.unsafe(statement,bound,{prepare:false});
   });
  }catch(error){diagnostic('query',error);throw reject();} // Driver failures can contain credentials or query arguments.
 }
 const store=createPrivateTeaserDbAdapter({environment,query,verifyWorker});
 async function close(){if(!closed){closed=true;try{await client.end({timeout:2});}catch{throw reject();}}}
 return Object.freeze({store,close});
}
