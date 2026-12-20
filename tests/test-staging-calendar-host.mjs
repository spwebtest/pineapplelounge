import assert from 'node:assert/strict';
import {createStagingCalendarHost} from '../components/server/staging-calendar-host.mjs';
const id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',credential='Bearer fixture';
let role='restricted-host',valid=true,receipt={inserted:1,revised:0,unchanged:0},writes=0,rollbacks=0,checks=0,closed=0;
const config={environment:'isolated-test',projectRef:'iiykbpyfgqnzuhapvubp',excludedChatIds:[-42],
 password:'fixture-password-only',ca:'-----BEGIN CERTIFICATE-----',publishableKey:'fixture',
 fetchImpl:async(url,options)=>({ok:options.headers.Authorization===credential,json:async()=>({id})}),
 lookupGrant:async user=>({enabled:user===id,role}),now:()=>Date.parse('2027-03-26T12:00Z'),
 postgresFactory:opts=>{
  assert.equal(opts.username,'pine_calendar_test_writer');assert.equal(opts.ssl.rejectUnauthorized,true);
  return {end:async()=>closed++,begin:async fn=>{
   try{return await fn({unsafe:async(sql,args)=>{
    if(!args.length){checks++;return [{ok:valid}];}
    assert.match(sql,/save_test_calendar/);assert.ok(!sql.includes('secret'));
    assert.equal(JSON.parse(args[0])[0].enabled,false);writes++;
    return [{counts:receipt}];
   }});}catch(e){rollbacks++;throw e;}
  }};
 }};
const entries=[{date:'2027-03-27',contentId:'riddle-a',revision:1,approved:true,question:'Synthetic question',answer:'secret'}];
assert.throws(()=>createStagingCalendarHost({...config,projectRef:'other'}));
const host=createStagingCalendarHost(config);
await assert.rejects(host.save({credential,entries,enabled:true}),/denied/);
role='owner';
await assert.rejects(host.save({credential:'Bearer invalid',entries}),/denied/);
assert.equal(checks,0);
valid=false;
await assert.rejects(host.save({credential,entries}),/save failed/);
assert.equal(writes,0);
valid=true;
const saved=await host.save({credential,entries});
assert.equal(saved.inserted,1);assert.ok(!JSON.stringify(saved).includes('secret'));
receipt={inserted:0,revised:0,unchanged:0};
await assert.rejects(host.save({credential,entries}),/save failed/);
assert.equal(rollbacks,2);
await host.close();await host.close();assert.equal(closed,1);
await assert.rejects(host.save({credential,entries}),/save failed/);
assert.equal(writes,2);
console.log('PASS isolated host authentication, writer checks, private save and rollback');
