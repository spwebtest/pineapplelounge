/** Restricted test-project DB adapter. No direct table access, no host approval/grants.
 * A trusted configured worker supplies scope; no inbound user can choose it. */
const hostname='db.iiykbpyfgqnzuhapvubp.supabase.co',username='pine_teaser_test_login';
const identity="select current_user::text as effective, session_user::text as session, current_database() as database, pg_has_role(current_user,'pine_teaser_worker','USAGE') as member, (select not (rolsuper or rolcreaterole or rolcreatedb or rolreplication or rolbypassrls) from pg_roles where rolname=current_user) as restricted";
const ops=Object.freeze({
 tickDue:'select pine_daily_queue_test.tick($1::text,$2::bigint,$3::bigint,$4::integer) as value',
 claim:'select pine_daily_queue_test.claim($1::text,$2::bigint,$3::bigint,$4::integer,$5::uuid) as value',
 ready:'select pine_daily_queue_test.ready($1::text,$2::bigint,$3::bigint,$4::integer,$5::text,$6::uuid) as value',
 finish:'select pine_daily_queue_test.finish($1::text,$2::bigint,$3::bigint,$4::integer,$5::text,$6::uuid,$7::text) as value',
 accept:'select pine_daily_queue_test.accept_guess($1::text,$2::bigint,$3::bigint,$4::integer,$5::text,$6::bigint,$7::text) as value'
});
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(s);
export function createStagingDailyQueuePostgres({environment,projectRef,password,ca,postgresFactory,scope,excludedChatIds}={}){
 if(environment!=='isolated-test'||projectRef!=='iiykbpyfgqnzuhapvubp'||typeof password!=='string'||password.length<16||password.length>512||typeof ca!=='string'||!ca.startsWith('-----BEGIN CERTIFICATE-----')||ca.length>20000||typeof postgresFactory!=='function'||
 !scope||typeof scope.roundId!=='string'||!/^[a-z0-9-]{1,64}$/.test(scope.roundId)||!Number.isSafeInteger(scope.testChatId)||scope.testChatId>=0||!Number.isSafeInteger(scope.topicId)||scope.topicId<=0||!Number.isInteger(scope.revision)||scope.revision<1||scope.revision>2147483647||
 !Array.isArray(excludedChatIds)||!excludedChatIds.length||excludedChatIds.some(x=>!Number.isSafeInteger(x)||x>=0)||excludedChatIds.includes(scope.testChatId))throw Error('Explicit staging daily queue scope required');
 const key=Object.freeze({...scope});
 const client=postgresFactory({host:hostname,port:5432,database:'postgres',username,password,ssl:{ca,rejectUnauthorized:true},prepare:false,max:1,connect_timeout:5,idle_timeout:10,connection:{statement_timeout:5000,lock_timeout:3000,application_name:'pineapple-daily-test'}});
 let closed=false;
 async function call(op,p){
  if(closed||!p||['roundId','testChatId','topicId','revision'].some(k=>p[k]!==key[k]))throw Error('Invalid daily queue scope');
  const args=[key.roundId,key.testChatId,key.topicId,key.revision];
  if(op==='accept'){
   if(typeof p.eventId!=='string'||!/^telegram:[0-9]{1,16}$/.test(p.eventId)||!Number.isSafeInteger(p.playerId)||p.playerId<=0||typeof p.guess!=='string'||!p.guess.trim()||p.guess.length>256)throw Error('Invalid public guess');
   const guess=p.guess.normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase();
   if(guess.length>256)throw Error('Invalid normalized guess');args.push(p.eventId,p.playerId,guess);
  }else if(op!=='tickDue'){
   if(!uuid(p.claim))throw Error('Invalid claim');
   if(op!=='claim'){
    if(typeof p.id!=='string'||!p.id.startsWith('public-teaser:'+key.roundId+':'+key.revision+':')||!/^(start|hint-([1-9]|10)|notice|reveal)$/.test(p.id.split(':').at(-1)))throw Error('Invalid intent');
    args.push(p.id);
   }
   args.push(p.claim);
   if(op==='finish'){if(!['sent','uncertain'].includes(p.outcome))throw Error('Invalid outcome');args.push(p.outcome);}
  }
  try{return await client.begin(async tx=>{
   const rows=await tx.unsafe(identity,[],{prepare:false}),r=rows[0];
   if(rows.length!==1||r.effective!==username||r.session!==username||r.database!=='postgres'||r.member!==true||r.restricted!==true)throw Error('Identity rejected');
   const result=await tx.unsafe(ops[op],args,{prepare:false});
   if(result.length!==1)throw Error('Invalid response');
   return op==='claim'?result[0].value:result[0].value===true;
  });}catch{throw Error('Staging daily operation unavailable');}
 }
 return Object.freeze({store:Object.freeze(Object.fromEntries(Object.keys(ops).map(op=>[op,p=>call(op,p)]))),async close(){if(!closed){closed=true;try{await client.end({timeout:2});}catch{throw Error('Staging daily close unavailable');}}}});
}
