/** Reviewed connection candidate. The caller supplies a parameterised direct SQL query
 * restricted to a dedicated worker login in the private schema. No client credentials,
 * REST exposure, production activation or DDL here. Never inject a browser/client query. */
const day=d=>{if(typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d))throw Error('Invalid date');return d;};
const integer=n=>{if(!Number.isSafeInteger(n)||n<0)throw Error('Invalid number');return n;};
const token=(v,re)=>{if(typeof v!=='string'||!re.test(v))throw Error('Invalid worker value');return v;};
const claim=c=>token(c,/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/);
const event=e=>token(e,/^telegram:[0-9]{1,16}$/);
export function createPrivateTeaserDbAdapter({environment,query,verifyWorker}={}){
 if(environment!=='isolated-test'||typeof query!=='function'||typeof verifyWorker!=='function')throw Error('Explicit isolated DB adapter required');
 const check=p=>{if(verifyWorker(p)!==true)throw Error('Worker access denied');};
 async function call(sql,args){const rows=await query(sql,args);if(!Array.isArray(rows)||rows.length!==1||!Object.hasOwn(rows[0],'value'))throw Error('Unexpected DB response');return rows[0].value;}
 return Object.freeze({
  async loadRuntime(p,d){check(p);const v=await call('select pine_teaser_private.load_runtime($1::date) as value',[day(d)]);
   if(v===null)return null;
   if(!v||!v.prepared||typeof v!=='object'||!Number.isSafeInteger(v.revision)||v.revision<0||
      !Number.isSafeInteger(v.databaseNow)||v.databaseNow<0||!Number.isSafeInteger(v.releaseAt)||!Number.isSafeInteger(v.closeAt)||v.closeAt<=v.releaseAt||
      (v.setupHash!==null&&!/^[a-f0-9]{64}$/.test(v.setupHash)))throw Error('Invalid private DB snapshot');
   return v;},
  async commitRuntime(p,d,{revision,setupHash,checkpoint,canCommit}){check(p);
   if(typeof canCommit!=='function'||canCommit()!==true)return false;
   const encoded=JSON.stringify(checkpoint);if(typeof encoded!=='string'||encoded.length>24000000)throw Error('Invalid checkpoint');
   const r=await call('select pine_teaser_private.commit_runtime($1::date,$2::bigint,$3::text,$4::jsonb) as value',[day(d),integer(revision),token(setupHash,/^[a-f0-9]{64}$/),encoded]);
   if(r==='ok')return true;if(r==='conflict')return false;if(r==='event-conflict')return r;throw Error('Invalid DB commit response');},
  async claimReply(p,d,_now,c){check(p);return call('select pine_teaser_private.claim_reply($1::date,$2::uuid) as value',[day(d),claim(c)]);},
  async readyReply(p,d,e,c,_now){check(p);return (await call('select pine_teaser_private.ready_reply($1::date,$2::text,$3::uuid) as value',[day(d),event(e),claim(c)]))===true;},
  async finishReply(p,d,e,c,_now,outcome,delay=0){check(p);
   const result=await call('select pine_teaser_private.finish_reply($1::date,$2::text,$3::uuid,$4::text,$5::bigint) as value',[day(d),event(e),claim(c),token(outcome,/^(sent|retry|failed|uncertain)$/),integer(delay)]);
   if(!['sent','retry','failed','uncertain'].includes(result))throw Error('Invalid DB reply outcome');return result;}
 });
}
