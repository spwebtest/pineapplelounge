import assert from 'node:assert/strict';
import {createStagingCalendarWorkerStore} from '../components/server/staging-calendar-worker-store.mjs';
let clients=0,ended=0,calls=[];
const worker=createStagingCalendarWorkerStore({environment:'isolated-test',projectRef:'iiykbpyfgqnzuhapvubp',
 password:'private-test-fixture',ca:'-----BEGIN CERTIFICATE-----',excludedChatIds:[-1],postgresFactory:opts=>{
 clients++;assert.equal(opts.username,'pine_teaser_test_login');assert.equal(opts.ssl.rejectUnauthorized,true);
 return {end:async()=>ended++,begin:fn=>fn({unsafe:async(sql,args)=>{
  if(!args.length)return [{effective:opts.username,session:opts.username,database:'postgres',member:true,restricted:true}];
  calls.push(args);return [{value:true}];
 }})};
}});
const key={testChatId:-1003721235759,topicId:806,roundId:'daily-2027-01-01',revision:1};
await worker.store.tickDue(key);
await worker.store.tickDue({...key,roundId:'daily-2027-01-02',revision:2});
for(const changes of [{testChatId:-1},{topicId:999},{roundId:'fake'},{revision:0}])await assert.rejects(worker.store.tickDue({...key,...changes}));
assert.equal(clients,1);assert.deepEqual(calls.map(x=>x[3]),[1,2]);
await worker.close();await worker.close();assert.equal(ended,1);await assert.rejects(worker.store.tickDue(key));
console.log('PASS restricted worker store, fixed topic and one shared connection pool');
