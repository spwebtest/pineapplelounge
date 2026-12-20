/** Narrow staging-only driver. Uses existing isolated role and verified TLS;
 * never grants table access or queries arbitrary SQL from a request. */
const host='db.iiykbpyfgqnzuhapvubp.supabase.co',username='pine_teaser_test_login';
const identity="select current_user::text as effective, session_user::text as session, current_database() as database, pg_has_role(current_user,'pine_teaser_worker','USAGE') as member, (select not (rolsuper or rolcreaterole or rolcreatedb or rolreplication or rolbypassrls) from pg_roles where rolname=current_user) as restricted";
const ops=Object.freeze({
 startRound:'select pine_hot_cold_test.start_round($1::text,$2::bigint,$3::bigint) as value',
 accept:'select pine_hot_cold_test.accept_guess($1::text,$2::bigint,$3::bigint,$4::text,$5::bigint,$6::text) as value',
 revealRound:'select pine_hot_cold_test.reveal_round($1::text,$2::bigint,$3::bigint) as value',
 deadline:'select pine_hot_cold_test.reveal_if_unsolved($1::text,$2::bigint,$3::bigint) as value',
 claimNext:'select pine_hot_cold_test.claim_next($1::text,$2::bigint,$3::bigint,$4::uuid) as value',
 readySend:'select pine_hot_cold_test.ready_send($1::text,$2::bigint,$3::bigint,$4::bigint,$5::uuid) as value',
 finishSend:'select pine_hot_cold_test.finish_send($1::text,$2::bigint,$3::bigint,$4::bigint,$5::uuid,$6::text) as value'
});
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(s);
export function createStagingHotColdPostgres({environment,projectRef,password,ca,postgresFactory,roundId,chatId,topicId}={}){
 if(environment!=='isolated-test'||projectRef!=='iiykbpyfgqnzuhapvubp'||typeof password!=='string'||password.length<16||password.length>512||typeof ca!=='string'||!ca.startsWith('-----BEGIN CERTIFICATE-----')||ca.length>20000||typeof postgresFactory!=='function'||typeof roundId!=='string'||!/^[a-z0-9-]{1,64}$/.test(roundId)||!Number.isSafeInteger(chatId)||chatId>=0||!Number.isSafeInteger(topicId)||topicId<=0)throw Error('Explicit staging scope required');
 const client=postgresFactory({host,port:5432,database:'postgres',username,password,ssl:{ca,rejectUnauthorized:true},prepare:false,max:1,connect_timeout:5,idle_timeout:10,connection:{statement_timeout:5000,lock_timeout:3000,application_name:'pineapple-hot-cold-test'}});
 let closed=false;
 async function call(op,p){
  if(closed||p?.roundId!==roundId||!Object.hasOwn(ops,op))throw Error('Invalid hot/cold scope');
  const args=[roundId,chatId,topicId];
  if(op==='accept'){
   if(Object.keys(p).sort().join(',')!=='eventId,guess,playerId,roundId'||!Number.isSafeInteger(p.playerId)||p.playerId<=0||typeof p.eventId!=='string'||!/^telegram:[0-9]{1,16}$/.test(p.eventId)||typeof p.guess!=='string'||!p.guess.trim()||p.guess.length>120)throw Error('Invalid guess');
   const normalized=p.guess.normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase();if(normalized.length>120)throw Error('Invalid normalized guess');args.push(p.eventId,p.playerId,normalized);
  }else if(['startRound','revealRound','deadline'].includes(op)){if(Object.keys(p).join(',')!=='roundId')throw Error('Invalid host command');}
  else{
   const expected=op==='claimNext'?'claim,roundId':op==='readySend'?'claim,roundId,seq':'claim,outcome,roundId,seq';
   if(Object.keys(p).sort().join(',')!==expected||!uuid(p.claim))throw Error('Invalid claim');
   if(op!=='claimNext'){if(!Number.isSafeInteger(p.seq)||p.seq<=0)throw Error('Invalid sequence');args.push(p.seq);}
   args.push(p.claim);
   if(op==='finishSend'){if(!['sent','uncertain'].includes(p.outcome))throw Error('Invalid outcome');args.push(p.outcome);}
  }
  try{return await client.begin(async tx=>{
   const rows=await tx.unsafe(identity,[],{prepare:false}),r=rows[0];
   if(rows.length!==1||r.effective!==username||r.session!==username||r.database!=='postgres'||r.member!==true||r.restricted!==true)throw Error('Identity rejected');
   const result=await tx.unsafe(ops[op],args,{prepare:false});
   if(result.length!==1)throw Error('Invalid result');
   return op==='claimNext'?result[0].value:result[0].value===true;
  });}catch{throw Error('Staging Hot or Cold operation unavailable');}
 }
 return Object.freeze({store:Object.freeze(Object.fromEntries(Object.keys(ops).map(op=>[op,p=>call(op,p)]))),async close(){if(!closed){closed=true;try{await client.end({timeout:2});}catch{throw Error('Staging Hot or Cold close unavailable');}}}});
}
