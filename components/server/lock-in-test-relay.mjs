// Test project only. A proof authorises either answer intake or the clock.
// All SQL and the Telegram destination are fixed on the server.
import {verifyTrialRelayProof} from './private-teaser-trial-proof.mjs';
const ref='iiykbpyfgqnzuhapvubp',username='pine_teaser_test_login';
const chat=-1003721235759,topic=806;
const identity=`select current_user::text as effective,session_user::text as session,
 current_database() as database,pg_has_role(current_user,'pine_teaser_worker','USAGE') as member,
 (select not (rolsuper or rolcreaterole or rolcreatedb or rolreplication or rolbypassrls)
 from pg_roles where rolname=current_user) as restricted,
 exists(select from pg_class where relnamespace='pine_lock_in_test'::regnamespace
 and relkind in ('r','p','v','m') and has_table_privilege(oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')) as direct`;
const sql=Object.freeze({
 submit:'select pine_lock_in_test.submit($1::text,$2::bigint,$3::bigint,$4::text,$5::bigint,$6::integer,$7::bigint,$8::text) as value',
 tick:'select pine_lock_in_test.tick($1::text,$2::bigint,$3::bigint) as value',
 claimNext:'select pine_lock_in_test.claim_next($1::text,$2::bigint,$3::bigint,$4::uuid) as value',
 readySend:'select pine_lock_in_test.ready_send($1::text,$2::bigint,$3::bigint,$4::bigint,$5::uuid) as value',
 finishSend:'select pine_lock_in_test.finish_send($1::text,$2::bigint,$3::bigint,$4::bigint,$5::uuid,$6::text) as value'
});
const keys=(v,n)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===n;
const positive=n=>Number.isSafeInteger(n)&&n>0;
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
function argsFor(op,p){
 if(op==='submit'){
  if(!keys(p,'clue,eventId,guess,playerId,sentAt')||typeof p.eventId!=='string'||!/^telegram:[0-9]{1,16}$/.test(p.eventId)||
     !positive(p.playerId)||!positive(p.clue)||p.clue>6||!Number.isSafeInteger(p.sentAt)||p.sentAt<0||
     (p.guess!==null&&(typeof p.guess!=='string'||!p.guess.trim()||p.guess.length>256||p.guess.includes('\0'))))return null;
  return [p.eventId,p.playerId,p.clue,p.sentAt,p.guess];
 }
 if(op==='tick')return keys(p,'')?[]:null;
 if(!keys(p,op==='claimNext'?'claim':op==='readySend'?'claim,seq':'claim,outcome,seq')||
    typeof p.claim!=='string'||!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(p.claim))return null;
 if(op==='claimNext')return [p.claim];
 if(!positive(p.seq))return null;
 if(op==='readySend')return [p.seq,p.claim];
 return ['sent','uncertain'].includes(p.outcome)?[p.seq,p.claim,p.outcome]:null;
}
function valid(op,v){
 if(op==='submit')return ['passed','locked','ignored','stale','already'].includes(v);
 if(op!=='claimNext')return typeof v==='boolean';
 return v===null||(keys(v,'body,clue,kind,seq')&&positive(v.seq)&&typeof v.body==='string'&&v.body.trim()&&v.body.length<=1000&&
  ((v.kind==='clue'&&positive(v.clue)&&v.clue<=6)||(v.kind==='reveal'&&v.clue===0)));
}
export function createLockInTestRelay({config,db,projectUrl,now=Date.now}){
 const {environment,enabled,roundId,opensAt,stepMs,closesAt,until,ingressDigest,workerDigest}=config;
 const scheduled=config.mode==='schedule';
 const {projectRef,password,ca,postgresFactory}=db;
 if(environment!=='isolated-test'||enabled!==true||projectUrl!=='https://'+ref+'.supabase.co'||projectRef!==ref||
    (!scheduled&&(typeof roundId!=='string'||!/^lock-[a-zA-Z0-9_-]{1,59}$/.test(roundId)||
    ![opensAt,stepMs,closesAt,until].every(Number.isSafeInteger)||opensAt<0||stepMs<1||stepMs>2147483647||
    closesAt!==opensAt+6*stepMs||until!==closesAt+300000))||typeof now!=='function'||
    !digest(ingressDigest)||!digest(workerDigest)||ingressDigest===workerDigest||
    typeof password!=='string'||password.length<16||password.length>512||
    typeof ca!=='string'||!ca.startsWith('-----BEGIN CERTIFICATE-----')||ca.length>20000||
    typeof postgresFactory!=='function')throw Error('Invalid isolated lock-in configuration');
 const inTime=op=>{
  if(scheduled)return true; // Postgres checks its clock in this invocation's transaction.
  const t=now();
  return Number.isSafeInteger(t)&&t>=0&&t<until&&(op==='tick'||op==='claimNext'||
   (t>=opensAt&&(op!=='submit'||t<closesAt)));
 };
 const deny=()=>new Response(null,{status:404});
 return async req=>{
  if(req.method!=='POST'||!inTime('tick'))return deny();
  let client;
  try{
   const proof=req.headers.get('x-pine-lock-proof');
   const ingress=await verifyTrialRelayProof(proof,ingressDigest);
   if(!ingress&&!await verifyTrialRelayProof(proof,workerDigest))return deny();
   const raw=await req.text();
   if(raw.length>2048)return deny();
   const body=JSON.parse(raw);
   const discover=scheduled&&body?.op==='discover';
   if(!keys(body,scheduled&&!discover?'op,params,roundId':'op,params'))return deny();
   const {op,params}=body;
   if(!discover&&(typeof op!=='string'||!Object.hasOwn(sql,op)||ingress!==(op==='submit')||!inTime(op)))return deny();
   if(scheduled&&!discover&&(typeof body.roundId!=='string'||!/^lock-[a-zA-Z0-9_-]{1,59}$/.test(body.roundId)))return deny();
   const args=discover?(keys(params,'')?[]:null):argsFor(op,params);
   if(!args)return deny();
   client=postgresFactory({host:'db.'+ref+'.supabase.co',port:5432,database:'postgres',username,password,
    ssl:{ca,rejectUnauthorized:true},prepare:false,max:1,connect_timeout:5,idle_timeout:10,
    connection:{statement_timeout:5000,lock_timeout:3000,application_name:'pineapple-lock-in-test'}});
   const value=await client.begin(async tx=>{
    const ids=await tx.unsafe(identity,[],{prepare:false}),r=ids[0];
    if(ids.length!==1||r.effective!==username||r.session!==username||r.database!=='postgres'||
       r.member!==true||r.restricted!==true||r.direct!==false||!inTime(op))throw Error();
    let bound=roundId;
    if(scheduled){
     const [row]=await tx.unsafe('select pine_lock_in_test.active_round() as active',[],{prepare:false});
     const active=row.active;
     if(discover)return active;
     if(!active||active.roundId!==body.roundId)throw Error('Inactive');
     bound=active.roundId;
    }
    const rows=await tx.unsafe(sql[op],[bound,chat,topic,...args],{prepare:false});
    if(rows.length!==1||!valid(op,rows[0].value))throw Error();
    return rows[0].value;
   });
   return Response.json({ok:true,value},{headers:{'cache-control':'no-store'}});
  }catch{return new Response(null,{status:503});}
  finally{try{await client?.end({timeout:2});}catch{}}
 };
}
