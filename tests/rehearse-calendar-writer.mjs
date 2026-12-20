// Only for the disposable local PostgreSQL service in calendar-writer CI.
import assert from 'node:assert/strict';
import postgres from 'postgres';
import {createStagingCalendarHost} from '../components/server/staging-calendar-host.mjs';
const local={host:'127.0.0.1',port:5432,database:'postgres',password:'disposable-test-only',ssl:false};
const admin=postgres({...local,username:'postgres'});
const host=createStagingCalendarHost({
 environment:'isolated-test',projectRef:'iiykbpyfgqnzuhapvubp',excludedChatIds:[-42],
 password:local.password,ca:'-----BEGIN CERTIFICATE-----',publishableKey:'fixture',
 fetchImpl:async()=>({ok:true,json:async()=>({id:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'})}),
 lookupGrant:async()=>({role:'owner',enabled:true}),
 postgresFactory:opts=>postgres({...opts,...local})
});
try{
 await admin.unsafe("alter role pine_calendar_test_writer login password 'disposable-test-only'");
 const [priv]=await admin.unsafe(`select bool_or(has_function_privilege(rolname,'pine_daily_queue_test.save_test_calendar(jsonb)','EXECUTE')) as exposed
 from pg_roles where rolname in ('anon','authenticated','service_role','pine_teaser_worker')`);
 assert.equal(priv.exposed,false);
 const entries=Array.from({length:7},(_,i)=>({date:new Date(Date.now()+(i+2)*86400000).toISOString().slice(0,10),
  contentId:'fixture-'+i,revision:1,approved:true,question:'Synthetic question '+i,answer:'secret '+i}));
 const save=(items,enabled=false)=>host.save({credential:'Bearer fixture',entries:items,enabled});
 const result=await save(entries);
 assert.equal(result.inserted,7);assert.ok(!JSON.stringify(result).includes('secret'));
 assert.equal((await save(entries)).unchanged,7);
 const revised=entries.map(e=>({...e,revision:2}));
 await assert.rejects(save([...revised.slice(0,6),{...entries[6],answer:'conflict'}],true),/save failed/);
 const [state]=await admin.unsafe('select count(*)::int as n from pine_daily_queue_test.rounds where revision=1 and not enabled');
 assert.equal(state.n,7);
 assert.equal((await save(revised,true)).revised,7);
 const [next]=await admin.unsafe('select pine_daily_queue_test.next_calendar_wake(-1003721235759,806) as wake');
 assert.equal(next.wake.dueAt,result.schedule[0].releaseAt);
 assert.equal(next.wake.revision,2);
 console.log('PASS seven days, idempotence, batch rollback, activation and next wake');
}finally{await host.close();await admin.end();}
