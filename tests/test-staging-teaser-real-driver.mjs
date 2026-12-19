import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import postgres from '../components/server/staging-db-driver/node_modules/postgres/src/index.js';
import {createStagingTeaserPostgres} from '../components/server/staging-teaser-postgres.mjs';
import {createStagingTeaserDriver} from '../components/server/staging-db-driver/index.mjs';

if(process.env.PINE_STAGING_DRIVER_FIXTURE!=='1'||process.env.PGHOST!=='127.0.0.1'||process.env.PGDATABASE!=='postgres'||process.env.PGUSER!=='postgres'||!/^\d{1,5}$/.test(process.env.PGPORT??''))throw Error('Disposable loopback database only');
const port=Number(process.env.PGPORT);
const ca=readFileSync(process.env.PINE_FIXTURE_CA,'utf8');
const config={environment:'isolated-test',projectRef:'iiykbpyfgqnzuhapvubp',host:'db.iiykbpyfgqnzuhapvubp.supabase.co',username:'pine_teaser_test_login',password:'fixture-only-staging-driver',ca,verifyWorker:p=>p==='worker'};
// Real package import, rejected before any production network call.
assert.throws(()=>createStagingTeaserDriver({...config,host:'127.0.0.1'}),/staging-only/);
const owner=postgres({host:'127.0.0.1',port,database:'postgres',username:'postgres',password:'fixture-only',ssl:{ca,rejectUnauthorized:true,servername:'localhost'},max:1,prepare:false});
const localFactory=opts=>postgres({...opts,host:'127.0.0.1',port,ssl:{...opts.ssl,servername:'localhost'}});
const connection=createStagingTeaserPostgres({...config,postgresFactory:localFactory});
const {store}=connection;
try{
 const ssl=await owner`select ssl from pg_stat_ssl where pid=pg_backend_pid()`;
 assert.equal(ssl[0].ssl,true);
 assert.equal(await store.loadRuntime('worker','2000-01-02'),null);
 const date='2000-01-02';
 const t=Number((await owner`select floor(extract(epoch from clock_timestamp())*1000)::bigint as t`)[0].t);
 await owner`insert into pine_teaser_private.reservations(day,prepared,release_at,close_at,active) values(${date},${JSON.stringify({id:'sample'})}::jsonb,${t-60000},${t+60000},true)`;
 assert.equal(await store.loadRuntime('worker',date),null);
 await owner`update pine_teaser_private.control set intake_enabled=true where singleton`;
 const snapshot=await store.loadRuntime('worker',date);
 assert.equal(snapshot.revision,0);assert.equal(snapshot.prepared.id,'sample');
 const start={version:1,lastTime:t,entries:[{kind:'host',time:t,action:'start'}]};
 const commit=(revision,checkpoint)=>store.commitRuntime('worker',date,{revision,setupHash:'a'.repeat(64),checkpoint,canCommit:()=>true});
 assert.equal(await commit(0,start),true);assert.equal(await commit(0,start),false);
 const guess={version:1,lastTime:t,entries:[...start.entries,{kind:'accepted',time:t,eventId:'telegram:90',roundId:'sample-'+date,playerId:'101',passed:false,correct:true}]};
 assert.equal(await commit(1,guess),true);
 const claim='00000000-0000-4000-8000-000000000001';
 assert.equal(await store.claimReply('worker',date,0,claim),null);
 await owner`update pine_teaser_private.control set delivery_enabled=true where singleton`;
 const reply=await store.claimReply('worker',date,0,claim);
 assert.equal(reply.recipient,101);assert.equal(reply.kind,'recorded');
 assert.equal(await store.readyReply('worker',date,'telegram:90',claim,0),true);
 assert.equal(await store.finishReply('worker',date,'telegram:90',claim,0,'sent'), 'sent');
 await owner`update pine_teaser_private.control set intake_enabled=false,delivery_enabled=false where singleton`;
 assert.equal(await store.loadRuntime('worker',date),null);
 assert.equal((await owner`select state from pine_teaser_private.replies where event_id='telegram:90'`)[0].state,'sent');
 // Driver must actually reject a valid CA certificate for a different hostname.
 const wrong=createStagingTeaserPostgres({...config,postgresFactory:opts=>postgres({...opts,host:'127.0.0.1',port,ssl:{...opts.ssl,servername:'wrong.invalid'}})});
 try{await assert.rejects(wrong.store.loadRuntime('worker',date),/Staging database connection unavailable/);}finally{await wrong.close();}
 console.log('PASS real pinned Postgres driver, TLS and wrong-host rejection, worker identity, start/guess/outbox/stop');
}finally{await connection.close();await owner.end({timeout:2});}
