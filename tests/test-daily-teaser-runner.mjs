import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createTeaserFixtureStore} from './fixtures/daily-teaser-store.mjs';
import {createDailyTeaserRunner} from '../components/server/daily-teaser-runner.mjs';
const dir=mkdtempSync(join(tmpdir(),'pine-teaser-runner-')),path=join(dir,'runtime.fixture.sqlite');
const open=()=>createTeaserFixtureStore({environment:'isolated-test',path,verifyHost:p=>p==='worker'});
let s=open(),s2=open(),now=0;
const date='2026-12-19',roundId='pear-'+date,roster=[{playerId:'101',alias:'Pine Star'},{playerId:'102',alias:'Pine Rocket'},{playerId:'103',alias:'Pine Cloud'}];
const config={environment:'isolated-test',workerPrincipal:'worker',date,roster,testGroupId:'-123',mainGroupId:'-456',
 serverNow:()=>now,verifyHost:p=>p==='host',verifyTestMember:({playerId})=>['101','102','103'].includes(playerId)};
const runner=(store=s,overrides={})=>createDailyTeaserRunner({...config,store,...overrides});
const event=(id,player,guess,round=roundId)=>({update_id:id,message:{chat:{type:'private',id:player},from:{id:player},text:'/guess '+round+' '+guess}});
const verified={verifiedWebhook:true};
try{
 assert.throws(()=>runner(s,{testGroupId:'-456'}));
 assert.throws(()=>runner(s,{environment:'production'}));
 assert.equal((await runner().tick()).status,'inactive');
 s.add('worker',{id:'pear',revision:1,clues:['A fruit','Often green','Grows on trees'],answer:'pear',hints:['12:00','16:00']});
 s.approve('worker','pear',1);
 const day=s.reserve('worker',date);
 now=day.releaseAt-1;
 assert.equal((await runner().tick()).action,null);
 assert.equal((await runner().intake(event(1,101,'pear'),verified)).reply,null);
 now=day.releaseAt;
 const starts=await Promise.all([runner().tick(),runner(s2).tick()]);
 assert.equal(starts.filter(x=>x.action?.endsWith(':start')).length,1);
 assert.equal(starts[1].view.quiz.round.clues.length,1);
 assert.equal((await runner().intake(event(1,101,'pear'),{})).reply,null);
 assert.equal((await runner().intake(event(2,999,'pear'),verified)).reply,null);
 const guesses=await Promise.all([runner().intake(event(1,101,'pear'),verified),runner(s2).intake(event(2,102,'secret-wrong'),verified)]);
 assert.equal(guesses[0].reply.text,guesses[1].reply.text);
 assert.equal((await runner().tick()).view.quiz.round.suspense,true);
 assert.equal((await runner().intake(event(1,101,'pear'),verified)).reply.text,guesses[0].reply.text);
 let saved=s.loadRuntime('worker',date);
 assert.equal(saved.checkpoint.entries.filter(e=>e.kind==='accepted').length,2);
 assert.equal(saved.checkpoint.entries.filter(e=>e.kind==='host'&&e.action==='start').length,1);
 assert.ok(!JSON.stringify(saved.checkpoint).includes('secret-wrong'));
 assert.ok(!JSON.stringify(guesses[0].view).includes('"answer"'));
 await assert.rejects(()=>runner(s,{roster:roster.slice(0,2)}).tick(),/setup mismatch/);
 await assert.rejects(()=>runner().reveal('unauthorised'),/Host access denied/);
 assert.equal((await runner().reveal('host')).status,'not-closed');
 s.close();s=open(); // reopen the database and restore the original saved session
 now=day.hintTimes[0];
 const hints=await Promise.all([runner().tick(),runner(s2).tick()]);
 assert.equal(hints.filter(x=>x.action?.endsWith(':hint-1')).length,1);
 assert.equal((await runner().tick()).view.quiz.round.clues.length,2);
 // A guess verified before closing but delayed until the commit lock must not be accepted.
 now=day.closeAt-1;
 const delayed=runner(s,{beforeCommit:({kind,attempt})=>{if(kind==='intake'&&attempt===0)now=day.closeAt;}});
 assert.equal((await delayed.intake(event(3,103,'pear'),verified)).reply,null);
 saved=s.loadRuntime('worker',date);
 assert.equal(saved.checkpoint.entries.filter(e=>e.kind==='accepted').length,2);
 now=day.closeAt-5000; // persisted monotonic time prevents a backward clock reopening intake
 assert.equal((await runner().intake(event(4,103,'pear'),verified)).reply,null);
 const closes=await Promise.all([runner().tick(),runner(s2).tick()]);
 assert.equal(closes.filter(x=>x.action?.endsWith(':close')).length,1);
 assert.equal((await runner().tick()).view.quiz.round.clues.length,2); // no missed hint unleashed after close
 assert.ok(!JSON.stringify((await runner().tick()).view).includes('"answer"'));
 const revealed=await runner().reveal('host');
 assert.equal(revealed.view.quiz.round.answer,'pear');
 assert.equal(revealed.view.published,null);
 assert.equal((await runner().reveal('host')).status,'not-closed');
 // Expired, unstarted date stays unstarted even if the clock moves backwards.
 const expired='2026-12-20',exp=s.reserve('worker',expired);
 now=exp.closeAt;
 assert.equal((await runner(s,{date:expired}).tick()).action,null);
 now=exp.releaseAt;
 assert.equal((await runner(s,{date:expired}).tick()).action,null);
 // Explicitly scheduled reveal on a separate approved revision/date.
 s.add('worker',{id:'auto',revision:1,clues:['A colour'],answer:'blue',reveal:'scheduled'});s.approve('worker','auto',1);
 const autoDate='2026-12-21',auto=s.reserve('worker',autoDate);
 assert.equal(auto.teaserId,'auto');now=auto.releaseAt;
 await runner(s,{date:autoDate}).tick();
 now=auto.closeAt;assert.ok((await runner(s,{date:autoDate}).tick()).action.endsWith(':close'));
 assert.ok((await runner(s,{date:autoDate}).tick()).action.endsWith(':reveal'));
 assert.equal((await runner(s,{date:autoDate}).tick()).view.quiz.round.answer,'blue');
 // Cancellation wins even during a speculative worker operation.
 const cancelled='2026-12-22',can=s.reserve('worker',cancelled);now=can.releaseAt;
 const cancelling=runner(s,{date:cancelled,beforeCommit:()=>s2.cancel('worker',cancelled)});
 assert.equal((await cancelling.tick()).status,'inactive');
 assert.equal(s.loadRuntime('worker',cancelled),null);
 // Approval withdrawal also stops an already-running reservation.
 s.revoke('worker','auto',1);
 assert.equal((await runner(s,{date:autoDate}).tick()).status,'inactive');
 console.log('PASS persistent daily teaser: concurrent starts/guesses/hints/close, restart, replay, fixed window, backward clock, host and auto reveal, cancelled/revoked, no score publication');
}finally{s.close();s2.close();rmSync(dir,{recursive:true,force:true});}
