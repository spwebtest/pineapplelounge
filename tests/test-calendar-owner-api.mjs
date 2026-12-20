import assert from 'node:assert/strict';
import {createCalendarOwnerAPI} from '../components/server/calendar-owner-api.mjs';
let connections=0,writes=0,role='restricted-host',valid=true,leak=false;
const origin='https://thepineapplelounge.co.uk';
const handler=createCalendarOwnerAPI({publishableKey:'fixture',now:()=>Date.parse('2027-01-01T01:00Z'),
 fetchImpl:async(url,opt)=>({ok:url==='https://gbmsovbnvokdqxvihyek.supabase.co/auth/v1/user'&&valid&&opt.headers.Authorization==='Bearer abc',
  json:async()=>({id:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'})}),lookupGrant:async()=>({enabled:true,role}),
 connect:async()=>{connections++;return {close:async()=>{},dates:async()=>leak?[{answer:'secret'}]:[],
 materialize:async rows=>{assert.equal(rows[0].enabled,false);writes++;return {inserted:1,revised:0,unchanged:0};}}}});
const call=(data,overrides={})=>handler(new Request('https://fixture.invalid',{method:'POST',headers:{origin,authorization:'Bearer abc','content-type':'application/json',...overrides},body:JSON.stringify(data)}));
const entry={date:'2027-01-02',approved:true,revision:1,question:'Host question',answer:'secret',variants:[],hints:[],hintTimes:[],suspense:true,release:'07:00',close:'20:00'};
const batch={op:'saveDraft',entries:[entry]};
assert.equal((await call(batch)).status,403);
role='owner';valid=false;assert.equal((await call(batch)).status,403);
valid=true;assert.equal((await call(batch,{origin:'https://other.invalid'})).status,403);
assert.equal((await call(batch,{authorization:''})).status,401);
for(const body of [{...batch,enabled:true},{op:'enable'},{op:'dates',owner:true},{...batch,entries:[{...entry,approved:false}]},{...batch,entries:Array(8).fill(entry)},'a'.repeat(99000)])
 assert.equal((await call(body)).status,400);
assert.equal(connections,0);
const saved=await call(batch);assert.equal(saved.status,200);assert.equal(writes,1);
assert.ok(!JSON.stringify(await saved.json()).includes('secret'));
assert.deepEqual(await (await call({op:'dates'})).json(),{ok:true,dates:[]});
leak=true;assert.equal((await call({op:'dates'})).status,503);
console.log('PASS owner API, original issuer, permission, origin, body size, activation and leak controls');
