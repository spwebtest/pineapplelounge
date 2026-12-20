import assert from 'node:assert/strict';
import {createStagingPublicTopicPostgres} from '../components/server/staging-public-topic-postgres.mjs';
let requests=[],identity={effective:'pine_teaser_test_login',session:'pine_teaser_test_login',database:'postgres',member:true,restricted:true};
const fixture={environment:'isolated-test',projectRef:'iiykbpyfgqnzuhapvubp',password:'fixture-password-123',ca:'-----BEGIN CERTIFICATE----- fixture',roundId:'round-test',chatId:-123,topicId:806,allowedIds:[101],postgresFactory:o=>{
 assert.equal(o.host,'db.iiykbpyfgqnzuhapvubp.supabase.co');assert.equal(o.ssl.rejectUnauthorized,true);
 return {begin:async cb=>cb({unsafe:async(sql,args)=>{requests.push([sql,args]);return sql.startsWith('select current_user')?[identity]:[{value:true}];}}),end:async()=>{}};
}};
assert.throws(()=>createStagingPublicTopicPostgres({...fixture,projectRef:'production'}));
const c=createStagingPublicTopicPostgres(fixture);
const q={roundId:'round-test',eventId:'telegram:1',playerId:101,guess:'fruit'};
assert.equal(await c.store.accept(q),true);assert.deepEqual(requests.at(-1)[1],['round-test',-123,806,'telegram:1',101,'fruit']);assert.equal(requests.at(-1)[0].includes('fruit'),false);
await assert.rejects(()=>c.store.accept({...q,playerId:999}));await assert.rejects(()=>c.store.accept({...q,roundId:'else'}));
identity={...identity,restricted:false};await assert.rejects(()=>c.store.accept(q),/unavailable/);await c.close();await assert.rejects(()=>c.store.accept(q));
console.log('PASS staging public adapter: exact scope, role/TLS and parameter binding, closed connection');

identity={...identity,restricted:true};
const broad=createStagingPublicTopicPostgres({...fixture,allMembers:true});
assert.equal(await broad.store.accept({...q,playerId:999}),true);
await assert.rejects(()=>broad.store.accept({...q,playerId:-1}));
await assert.rejects(()=>broad.store.accept({...q,playerId:'999'}));
await broad.close();
console.log('PASS explicit all-member adapter accepts valid new participant, rejects invalid IDs');
