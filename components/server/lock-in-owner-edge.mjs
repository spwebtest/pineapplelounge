// Only the dedicated login may execute owner actions. The bootstrap account
// reads one fixed Vault secret and never receives request parameters.
const ref='iiykbpyfgqnzuhapvubp';
export function lockOwnerStore({getEnv,postgresFactory}){
 if(getEnv('SUPABASE_URL')!=='https://'+ref+'.supabase.co')throw Error('Wrong project');
 const ca=getEnv('PINE_TEASER_STAGE_DB_CA');
 if(!ca?.startsWith('-----BEGIN CERTIFICATE-----')||ca.length>20000)throw Error('Missing CA');
 const base={host:'db.'+ref+'.supabase.co',port:5432,database:'postgres',ssl:{ca,rejectUnauthorized:true},
  max:1,prepare:false,connect_timeout:5,idle_timeout:5,connection:{statement_timeout:5000,lock_timeout:3000,application_name:'pine-test-lock-owner'}};
 return async p=>{
  const url=new URL(getEnv('SUPABASE_DB_URL'));
  if(!['postgres:','postgresql:'].includes(url.protocol)||!url.password||!['postgres','postgres.'+ref].includes(decodeURIComponent(url.username)))throw Error('Unavailable');
  const vault=postgresFactory({...base,username:'postgres',password:decodeURIComponent(url.password)});
  let password;
  try{
   const rows=await vault.unsafe("select decrypted_secret as credential from vault.decrypted_secrets where name='pine_lock_in_scheduler_owner_v1'");
   if(rows.length!==1||!rows[0].credential)throw Error('Unavailable');
   password=rows[0].credential;
  }finally{await vault.end({timeout:2});}
  const db=postgresFactory({...base,username:'pine_lock_owner_login',password});
  try{return await db.begin(async tx=>{
   const [role]=await tx.unsafe(`select current_user=session_user and current_user='pine_lock_owner_login'
    and not (rolsuper or rolcreatedb or rolcreaterole or rolreplication or rolbypassrls or rolinherit)
    and not exists(select from pg_auth_members where member=r.oid)
    and not exists(select from pg_class c where c.relnamespace in
       ('pine_lock_in_test'::regnamespace,'pine_week_test'::regnamespace,'pine_host_test'::regnamespace)
      and relkind in ('r','p','m','v') and has_table_privilege(c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE'))
    and not exists(select from pg_proc f where f.pronamespace='pine_lock_in_test'::regnamespace
      and proname not in ('owner_schedule','owner_list','owner_cancel') and has_function_privilege(f.oid,'EXECUTE'))
    and not exists(select from pg_proc f where f.pronamespace='pine_week_test'::regnamespace
      and proname not in ('overview','cards','approve','schedule') and has_function_privilege(f.oid,'EXECUTE'))
    and not exists(select from pg_proc f where f.pronamespace='pine_host_test'::regnamespace
      and proname not in ('dashboard','control','banter','save_banter') and has_function_privilege(f.oid,'EXECUTE'))
    as ok from pg_roles r where rolname=current_user`);
   if(!role?.ok)throw Error('Wrong role');
   if(p.op==='dashboard'){
    const [row]=await tx.unsafe('select pine_host_test.dashboard() as value');
    return row.value;
   }
   if(p.op==='control'){
    const [row]=await tx.unsafe('select pine_host_test.control($1::text,$2::text,$3::integer,$4::integer) as value',
     [p.roundId,p.action,p.published,p.version],{prepare:false});
    return row.value;
   }
   if(p.op==='banter'){
    const [row]=await tx.unsafe('select pine_host_test.banter() as value');
    return row.value;
   }
   if(p.op==='saveBanter'){
    const [row]=await tx.unsafe('select pine_host_test.save_banter($1::integer,$2::text::jsonb) as value',
     [p.revision,JSON.stringify(p.lines)],{prepare:false});
    return row.value;
   }
   // Generation is read-only. Only explicit approval may reserve any dates,
   // in one transaction with answer and weekend data resolved by the server.
   if(p.op==='week'){
    const [row]=await tx.unsafe(`select pine_week_test.overview()
     || jsonb_build_object('customLines',pine_host_test.banter()->'lines') as value`);
    return row.value;
   }
   if(p.op==='weekCards'){
    const [row]=await tx.unsafe('select pine_week_test.cards($1::text::jsonb) as value',[JSON.stringify(p.ids)],{prepare:false});
    return row.value;
   }
   if(p.op==='approveWeek'){
    const [row]=await tx.unsafe('select pine_week_test.approve($1::text,$2::text::jsonb) as value',
     [p.tone,JSON.stringify(p.days)],{prepare:false});
    return row.value;
   }
   // A manual game never enters the bot queue. Only manualPlayed updates shared usage.
   if(p.op==='manualPrepare'){
    const [row]=await tx.unsafe(`select pine_lock_bank_test.manual_prepare($1::text,$2::text,$3::text,
     array(select jsonb_array_elements_text($4::text::jsonb)),$5::text) as value`,
     [p.id,p.game,p.difficulty,JSON.stringify(p.clues),p.answer],{prepare:false});
    return row.value;
   }
   if(p.op==='manualTake'){
    const [row]=await tx.unsafe('select pine_lock_bank_test.manual_take($1::uuid) as value',[p.ticket],{prepare:false});
    return row.value;
   }
   if(p.op==='manualPlayed'){
    const [row]=await tx.unsafe('select pine_lock_bank_test.manual_played($1::text,$2::text) as value',[p.id,p.game],{prepare:false});
    return row.value;
   }
   if(p.op==='bank'){
    const [row]=await tx.unsafe('select pine_lock_bank_test.catalogue() as value');
    return row.value;
   }
   if(p.op==='pick'){
    const [row]=await tx.unsafe('select pine_lock_bank_test.pick($1::text) as value',[p.id],{prepare:false});
    return row.value;
   }
   if(p.op==='preferences'){
    const {revision,difficulty,indirect,byGame}=p.preferences;
    const [row]=await tx.unsafe('select pine_lock_bank_test.save_preferences($1::integer,$2::text,$3::boolean,$4::text::jsonb) as value',
     [revision,difficulty,indirect,JSON.stringify(byGame)],{prepare:false});
    return row.value;
   }
   if(p.op==='schedule'){
    const args=[p.game,p.opensAt,p.minutes,JSON.stringify(p.clues),p.answer,JSON.stringify(p.aliases)];
    if(p.tone==='friendly'||p.tone==='cheeky'){
     await tx.unsafe(`select pine_week_test.schedule($1::text,$2::bigint,$3::integer,
      array(select jsonb_array_elements_text($4::text::jsonb)),$5::text,array(select jsonb_array_elements_text($6::text::jsonb)),$7::text)`,
      [...args,p.tone],{prepare:false});
    }else{
     await tx.unsafe(`select pine_lock_in_test.owner_schedule($1::text,$2::bigint,$3::integer,
      array(select jsonb_array_elements_text($4::text::jsonb)),$5::text,array(select jsonb_array_elements_text($6::text::jsonb)))`,
      args,{prepare:false});
    }
   }else if(p.op==='cancel'){
    const [row]=await tx.unsafe('select pine_lock_in_test.owner_cancel($1::text) as cancelled',[p.roundId],{prepare:false});
    if(!row.cancelled)throw Object.assign(Error('Conflict'),{code:'23P01'});
   }else if(p.op!=='list')throw Error('Invalid');
   const [data]=await tx.unsafe('select pine_lock_in_test.owner_list() as rounds');
   if(!Array.isArray(data.rounds))throw Error('Unavailable');
   return data.rounds;
  });}finally{await db.end({timeout:2});}
 };
}
