import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createPublicDailyTeaser} from '../components/server/public-daily-teaser.mjs';
import {createPublicTeaserQueue} from '../components/server/public-teaser-queue.mjs';
import {openPublicTeaserFixture} from './fixtures/public-teaser-sqlite.mjs';
const dir=mkdtempSync(join(tmpdir(),'pine-queue-'));
const teaser=createPublicDailyTeaser({environment:'isolated-test',enabled:true,approved:true,testChatId:-123,topicId:806,date:'2026-12-20',teaserId:'test',revision:1,question:'Synthetic riddle',answer:'secret',hints:['Clue'],hintTimes:['12:00']});
const s=teaser.schedule;let t=s.releaseAt-1;const clock=()=>t;
const sent=[];const send=async(p,{canDispatch})=>{assert.equal(await canDispatch(),true);assert.equal(p.chat_id,-123);assert.equal(p.message_thread_id,806);sent.push(p.text);return {chat:{id:-123},message_thread_id:806,message_id:sent.length}};
const config={environment:'isolated-test',enabled:true,teaser,scope:teaser.scope,excludedChatIds:[-456],now:clock,send};
const open=(name,seed=false)=>openPublicTeaserFixture(join(dir,name+'.db'),{clock,teaser,seed});
const worker=(f,opts={})=>createPublicTeaserQueue({...config,store:f.store,...opts});
const fixtures=[];
function fixture(name,seed=false){const f=open(name,seed);fixtures.push(f);return f}
try{
 const a=fixture('normal',true),b=fixture('normal');const x=worker(a),y=worker(b);
 assert.throws(()=>worker(a,{excludedChatIds:[-123]}));
 assert.equal(await worker(a,{enabled:false}).tick(),'inactive');
 assert.equal(await x.tick(),'idle');t=s.releaseAt;
 assert.deepEqual((await Promise.all([x.tick(),y.tick()])).sort(),['idle','queued']);
 assert.equal(a.store.load(teaser.scope).phase,'starting');
 assert.deepEqual((await Promise.all([x.deliver(),y.deliver()])).sort(),['idle','sent']);
 assert.equal(b.store.load(teaser.scope).phase,'open');assert.equal(sent.length,1);assert.ok(!sent[0].includes('secret'));
 t=s.hintTimes[0];assert.equal(await y.tick(),'queued');assert.equal(await x.deliver(),'sent');assert.equal(sent[1],'Clue');
 t=s.closeAt-1;assert.equal(await x.tick(),'idle');t=s.closeAt;
 assert.equal(await x.tick(),'queued');assert.equal(a.store.load(teaser.scope).phase,'closed');assert.equal(await y.tick(),'queued');assert.equal(await y.deliver(),'sent');assert.equal(sent[2],'🍍 Answer: secret');assert.equal(await x.tick(),'idle');
 assert.equal(a.store.load({...teaser.scope,revision:2}),null);
 t=s.releaseAt;const c=fixture('uncertain',true),u=worker(c,{send:async()=>{throw Error('ambiguous')}});assert.equal(await u.tick(),'queued');assert.equal(await u.deliver(),'uncertain');
 const reopened=fixture('uncertain');assert.equal(await worker(reopened).deliver(),'idle');assert.equal(reopened.store.load(teaser.scope).held,true);
 const d=fixture('crash',true);assert.equal(await worker(d).tick(),'queued');assert.ok(d.store.claim({...teaser.scope,claim:'lost-claim'}));t+=30001;const restarted=fixture('crash');assert.equal(await worker(restarted).deliver(),'idle');assert.equal(restarted.store.load(teaser.scope).held,true);
 t=s.releaseAt;const e=fixture('cancel',true);assert.equal(await worker(e).tick(),'queued');e.cancel();assert.equal(await worker(e).deliver(),'idle');
 t=s.closeAt;const f=fixture('late',true);assert.equal(await worker(f).tick(),'idle');
 console.log('PASS durable SQLite rehearsal: concurrent claims, restart, ordered start/hint/close/reveal, cancellation, expired lease and uncertain delivery held, test scope');
}finally{for(const f of fixtures)f.close();rmSync(dir,{recursive:true,force:true})}
