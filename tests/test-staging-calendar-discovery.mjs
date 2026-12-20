import assert from 'node:assert/strict';
import {createStagingCalendarDiscovery} from '../components/server/staging-calendar-discovery.mjs';
const key={roundId:'daily-2027-03-27',revision:1,testChatId:-1003721235759,topicId:806};
let restricted=true,value=key,calls=0,ended=false;
const config={environment:'isolated-test',projectRef:'iiykbpyfgqnzuhapvubp',password:'synthetic-password-only',ca:'-----BEGIN CERTIFICATE----- fixture',excludedChatIds:[-456],postgresFactory:opts=>{
 assert.equal(opts.ssl.rejectUnauthorized,true);assert.equal(opts.username,'pine_teaser_test_login');
 return {begin:fn=>fn({unsafe:async(sql,args)=>{
 if(sql.startsWith('select current_user'))return [{effective:opts.username,session:opts.username,database:'postgres',member:true,restricted}];
 calls++;assert.deepEqual(args,[-1003721235759,806]);assert.match(sql,/^select pine_daily_queue_test\.(current_calendar_round|next_calendar_wake|calendar_windows)\(/);return [{value}];
 }}),end:async()=>{ended=true}};
}};
const x=createStagingCalendarDiscovery(config);
assert.deepEqual(await x.current(),key);
value={...key,dueAt:1790000000000};assert.deepEqual(await x.nextWake(),value);
value=null;assert.equal(await x.current(),null);
for(const bad of [{...key,topicId:807},{...key,testChatId:-1},{...key,answer:'private'},{...key,revision:0}]){value=bad;await assert.rejects(x.current(),/unavailable/);}
const row={roundId:key.roundId,revision:1,enabled:true,releaseAt:Date.parse('2027-03-27T07:00Z'),closeAt:Date.parse('2027-03-27T18:00Z')};
value=[row];const schedule=await x.schedule();assert.deepEqual(schedule,[row]);assert.ok(Object.isFrozen(schedule[0]));
value=[];assert.deepEqual(await x.schedule(),[]);
for(const bad of [null,[row,row],[{...row,answer:'hidden'}],[{...row,enabled:false}],[{...row,roundId:'daily-2027-03-28'}],[{...row,closeAt:row.releaseAt}]]){
 value=bad;await assert.rejects(x.schedule(),/unavailable/);
}
restricted=false;const before=calls;await assert.rejects(x.current());assert.equal(calls,before);
assert.throws(()=>createStagingCalendarDiscovery({...config,excludedChatIds:[key.testChatId]}));
await x.close();assert.equal(ended,true);await assert.rejects(x.nextWake(),/closed/);
console.log('PASS restricted calendar discovery: strict TLS and identity config, fixed test scope, answer-free response, closed on malformed result');
