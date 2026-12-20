import assert from 'node:assert/strict';
import {createDailyCalendarHost} from '../components/server/daily-calendar-host.mjs';
const credential=Symbol('verified fixture'),calls=[],scopes=[];
let fail=false,invalid=false;
const config={environment:'isolated-test',excludedChatIds:[-456],now:()=>Date.parse('2027-03-26T12:00:00Z'),
 authorizeHost:async(c,action,scope)=>{scopes.push({action,scope});return {allowed:c===credential&&action==='save-disabled-daily-calendar'&&scope==='pineapple-games-test-806'};},
 store:{async materialize(rows,chat,topic){calls.push({rows,chat,topic});if(fail)throw Error('Private database detail');return {inserted:invalid?99:rows.length,revised:0,unchanged:0,secret:'not for browser'}}}};
const entry={date:'2027-03-27',contentId:'riddle-a',revision:1,approved:true,question:'Synthetic question',answer:'Private secret'};
const h=createDailyCalendarHost(config);
await assert.rejects(h.save({credential:'fake',entries:[entry]}),/access denied/);
await assert.rejects(h.save({credential,entries:[entry],enabled:true}),/access denied/);
await assert.rejects(h.save({credential,entries:[{...entry,approved:false}]}));
assert.equal(calls.length,0);
const r=await h.save({credential,entries:[entry]});
assert.equal(r.inserted,1);
assert.equal(calls[0].chat,-1003721235759);assert.equal(calls[0].topic,806);
assert.equal(calls[0].rows[0].enabled,false);assert.equal(calls[0].rows[0].answer,'private secret');
assert.ok(!JSON.stringify(r).toLowerCase().includes('secret'));
assert.ok(!JSON.stringify(r).includes('Synthetic question'));
assert.equal(scopes[1].action,'enable-daily-calendar');
assert.throws(()=>createDailyCalendarHost({...config,excludedChatIds:[-1003721235759]}));
fail=true;await assert.rejects(h.save({credential,entries:[entry]}),e=>e.message==='Calendar save failed');
fail=false;invalid=true;await assert.rejects(h.save({credential,entries:[entry]}),/not confirmed/);
console.log('PASS host calendar boundary: separate authorization, exact test scope, disabled default, private atomic store, sanitized results');
