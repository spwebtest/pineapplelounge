import assert from 'node:assert/strict';
import postgres from 'postgres';
import {createCalendarOwnerAPI} from '../components/server/calendar-owner-api.mjs';
import {connectCalendarDrafts} from '../components/server/staging-calendar-drafts.mjs';
assert.equal(process.env.GITHUB_ACTIONS,'true');
const local={host:'127.0.0.1',port:5432,database:'postgres',password:'disposable-test-only',ssl:false};
const admin=postgres({...local,username:'postgres'});
try{
 await admin.unsafe("alter role pine_calendar_draft_login login password 'disposable-test-only'");
 const connect=()=>connectCalendarDrafts({projectRef:'iiykbpyfgqnzuhapvubp',ca:'-----BEGIN CERTIFICATE-----',
  password:local.password,postgresFactory:opts=>postgres({...opts,...local})});
 const api=createCalendarOwnerAPI({publishableKey:'test',connect,lookupGrant:async()=>({enabled:true,role:'owner'}),
  fetchImpl:async()=>({ok:true,json:async()=>({id:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'})})});
 const call=async body=>api(new Request('https://fixture.invalid',{method:'POST',body:JSON.stringify(body),
  headers:{origin:'https://thepineapplelounge.co.uk','content-type':'application/json',authorization:'Bearer synthetic'}}));
 const date=new Date(Date.now()+12*86400000).toISOString().slice(0,10);
 const entry={date,approved:true,revision:1,question:'Test only',answer:'secret',variants:[],hints:[],hintTimes:[],suspense:true,release:'07:00',close:'20:00'};
 const save=e=>call({op:'saveDraft',entries:[e]});
 assert.equal((await (await save(entry)).json()).inserted,1);
 assert.equal((await (await save(entry)).json()).unchanged,1);
 assert.equal((await save({...entry,question:'EDIT'})).status,409);
 assert.equal((await (await save({...entry,question:'EDIT',revision:2})).json()).revised,1);
 const response=await (await call({op:'dates'})).json();
 assert.equal(response.dates.length,8);
 const target=response.dates.find(r=>r.date===date);
 assert.equal(response.dates.filter(r=>r.locked).length,7);
 assert.equal(target.locked,false);
 assert.equal(target.revision,2);
 assert.ok(!JSON.stringify(response).includes('secret'));
 const draft=connect();
 try{await assert.rejects(draft.materialize([{enabled:true}]));}finally{await draft.close();}
 await admin.unsafe("update pine_daily_queue_test.rounds set enabled=true where round_id=$1",['daily-'+date]);
 assert.equal((await save({...entry,revision:3})).status,409);
 console.log('PASS owner draft isolation, status projection, repeat saves, revision conflict, active-round lock');
}finally{await admin.end();}
