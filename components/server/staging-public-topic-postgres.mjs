/** Restricted staging-only public topic adapter. Exact SQL, bound arguments and
 * effective/session role check. No private-mode tables or production DB connections. */
const host='db.iiykbpyfgqnzuhapvubp.supabase.co',username='pine_teaser_test_login';
const identity="select current_user::text as effective, session_user::text as session, current_database() as database, pg_has_role(current_user,'pine_teaser_worker','USAGE') as member, (select not (rolsuper or rolcreaterole or rolcreatedb or rolreplication or rolbypassrls) from pg_roles where rolname=current_user) as restricted";
const allowed={startRound:'select pine_public_topic_test.start_round($1::text,$2::bigint,$3::bigint) as value',abortStart:'select pine_public_topic_test.abort_start($1::text,$2::bigint,$3::bigint) as value',revealRound:'select pine_public_topic_test.reveal_round($1::text,$2::bigint,$3::bigint) as value',accept:'select pine_public_topic_test.accept_guess($1::text,$2::bigint,$3::bigint,$4::text,$5::bigint,$6::text) as value',claimNotice:'select pine_public_topic_test.claim_notice($1::text,$2::bigint,$3::bigint,$4::uuid) as value',readyNotice:'select pine_public_topic_test.ready_notice($1::text,$2::bigint,$3::bigint,$4::uuid) as value',finishNotice:'select pine_public_topic_test.finish_notice($1::text,$2::bigint,$3::bigint,$4::uuid,$5::text) as value'};
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(s);
export function createStagingPublicTopicPostgres({environment,projectRef,password,ca,postgresFactory,roundId,chatId,topicId,allowedIds}={}){
 if(environment!=='isolated-test'||projectRef!=='iiykbpyfgqnzuhapvubp'||typeof password!=='string'||password.length<16||password.length>512||typeof ca!=='string'||!ca.startsWith('-----BEGIN CERTIFICATE-----')||ca.length>20000||typeof postgresFactory!=='function'||typeof roundId!=='string'||!/^[a-z0-9-]{1,64}$/.test(roundId)||!Number.isSafeInteger(chatId)||chatId>=0||!Number.isSafeInteger(topicId)||topicId<=0||!Array.isArray(allowedIds)||!allowedIds.length||allowedIds.some(id=>!Number.isSafeInteger(id)||id<=0))throw Error('Explicit staging public scope required');
 const client=postgresFactory({host,port:5432,database:'postgres',username,password,ssl:{ca,rejectUnauthorized:true},prepare:false,max:1,connect_timeout:5,idle_timeout:10,connection:{statement_timeout:5000,lock_timeout:3000,application_name:'pineapple-public-test'}});
 let closed=false;
 const call=async(op,params)=>{
  if(closed||params.roundId!==roundId)throw Error('Invalid public trial scope');
  const args=[roundId,chatId,topicId];
  if(op==='accept'){
   if(!allowedIds.includes(params.playerId)||typeof params.eventId!=='string'||!/^telegram:[0-9]{1,16}$/.test(params.eventId)||typeof params.guess!=='string'||params.guess.length<1||params.guess.length>256)throw Error('Invalid public guess');
   args.push(params.eventId,params.playerId,params.guess);
  }else if(!['startRound','abortStart','revealRound'].includes(op)){if(!uuid(params.claim))throw Error('Invalid notice claim');args.push(params.claim);if(op==='finishNotice'){if(!['sent','uncertain'].includes(params.outcome))throw Error('Invalid notice outcome');args.push(params.outcome);}}
  try{return await client.begin(async tx=>{const rows=await tx.unsafe(identity,[],{prepare:false});const r=rows[0];if(rows.length!==1||r.effective!==username||r.session!==username||r.database!=='postgres'||r.member!==true||r.restricted!==true)throw Error('Identity rejected');const result=await tx.unsafe(allowed[op],args,{prepare:false});return op==='revealRound'?(result.length===1?result[0].value:null):result.length===1&&result[0].value===true;});}catch{throw Error('Staging public operation unavailable');}
 };
 return Object.freeze({store:Object.freeze({startRound:p=>call('startRound',p),abortStart:p=>call('abortStart',p),revealRound:p=>call('revealRound',p),accept:p=>call('accept',p),claimNotice:p=>call('claimNotice',p),readyNotice:p=>call('readyNotice',p),finishNotice:p=>call('finishNotice',p)}),async close(){if(!closed){closed=true;try{await client.end({timeout:2});}catch{throw Error('Staging public close unavailable');}}}});
}
