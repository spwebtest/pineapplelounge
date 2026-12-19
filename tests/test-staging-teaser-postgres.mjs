import assert from 'node:assert/strict';
import {createStagingTeaserPostgres} from '../components/server/staging-teaser-postgres.mjs';
const settings={environment:'isolated-test',projectRef:'iiykbpyfgqnzuhapvubp',host:'db.iiykbpyfgqnzuhapvubp.supabase.co',username:'pine_teaser_test_login',
 password:'fictional-test-only-password',ca:'-----BEGIN CERTIFICATE----- fixture only',verifyWorker:p=>p==='worker'};
let opened=0,ended=0,calls=[],identity={effective:settings.username,session:settings.username,database:'postgres',member:true,restricted:true},response=null,fail=false;
const postgresFactory=options=>{
 opened++;
 assert.equal(options.host,settings.host);assert.equal(options.username,settings.username);assert.equal(options.port,5432);assert.equal(options.ssl.rejectUnauthorized,true);assert.equal(options.ssl.ca,settings.ca);
 assert.equal(options.prepare,false);assert.equal(options.max,1);assert.equal(options.connection.statement_timeout,5000);
 return {begin:async callback=>callback({unsafe:async(sql,args,opts)=>{
  calls.push([sql,args]);assert.equal(opts.prepare,false);
  if(fail)throw Error('raw sensitive error '+settings.password);
  if(sql.startsWith('select current_user'))return [identity];
  return [{value:response}];
 }}),end:async()=>{ended++;}};
};
for(const invalid of [{environment:'production'},{projectRef:'gbmsovbnvokdqxvihyek'},{host:'db.gbmsovbnvokdqxvihyek.supabase.co'},{host:settings.host+'.invalid'},{username:'postgres'},{password:'short'},{password:'x'.repeat(15)},{ca:'invalid'}]){
 assert.throws(()=>createStagingTeaserPostgres({...settings,postgresFactory,...invalid}),/staging-only/);
}
assert.equal(opened,0);
const generatedLengthConnection=createStagingTeaserPostgres({...settings,password:'x'.repeat(16),postgresFactory});
await generatedLengthConnection.close();
assert.equal(opened,1);
opened=0;ended=0;
const {store,close}=createStagingTeaserPostgres({...settings,postgresFactory});
await assert.rejects(store.loadRuntime('other','2000-01-02'),/Worker access denied/);
assert.equal(calls.length,0);
assert.equal(await store.loadRuntime('worker','2000-01-02'),null);
assert.equal(calls.length,2);assert.deepEqual(calls[1][1],['2000-01-02']);
for(const change of [{effective:'postgres'},{session:'postgres'},{database:'other'},{member:false},{restricted:false}]){
 const before=calls.length,old=identity;identity={...old,...change};await assert.rejects(store.loadRuntime('worker','2000-01-02'),/Staging database connection unavailable/);assert.equal(calls.length,before+1);identity=old;
}
await assert.rejects(store.loadRuntime('worker',"2000-01-02'; select 1;--"),/Invalid date/);
response='ok';
assert.equal(await store.commitRuntime('worker','2000-01-02',{revision:0,setupHash:'a'.repeat(64),checkpoint:{test:"' ; --"},canCommit:()=>true}),true);
assert.equal(calls.at(-1)[0].includes("test:"),false);assert.deepEqual(calls.at(-1)[1][3],{test:"' ; --"});
fail=true;await assert.rejects(store.loadRuntime('worker','2000-01-02'),err=>err.message==='Staging database connection unavailable'&&!err.message.includes(settings.password));fail=false;
await close();await close();assert.equal(ended,1);
await assert.rejects(store.loadRuntime('worker','2000-01-02'),/Staging database connection unavailable/);
for(const code of ['28P01','must-not-leak']) {
 const diagnostics=[];
 const failing=createStagingTeaserPostgres({...settings,onDiagnostic:d=>diagnostics.push(d),postgresFactory:()=>({begin:async()=>{throw Object.assign(Error('secret '+settings.password),{code});},end:async()=>{}})});
 await assert.rejects(failing.store.loadRuntime('worker','2000-01-02'),/Staging database connection unavailable/);
 assert.deepEqual(diagnostics,[{phase:'query',code:code==='28P01'?code:'unknown'}]);
 await failing.close();
}
console.log('PASS staging Postgres connector contract: host/project/role/TLS, identity per transaction, parameter binding, redacted failures, close');
