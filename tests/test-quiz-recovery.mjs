import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,stat,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {openFixtureQuiz} from './fixtures/quiz-recovery-store.mjs';
const dir=await mkdtemp(join(tmpdir(),'pine-quiz-'));
const file=join(dir,'checkpoint.json'),key=randomBytes(32);
let now=1000,fail=false;
const config={environment:'isolated-test',presetId:'quick-fire',testGroupId:'-12345',
 rounds:[{id:'r1',clues:['Fruit'],answer:'pear',variants:['pears']},{id:'r2',clues:['Colour'],answer:'blue'}],
 roster:[{playerId:'101',alias:'Pine Star'},{playerId:'102',alias:'Pine Rocket'}],
 verifyHost:p=>p==='fixture-host',verifyTestMember:()=>true,serverNow:()=>now};
let store;
const reopen=async()=>{if(store)await store.close();store=await openFixtureQuiz({file,key,config,writeFault:()=>{if(fail)throw Error('Simulated storage failure')}})};
const host=(action,roundId,mode)=>store.hostAction('fixture-host',{action,roundId,mode});
const guess=(id,playerId,roundId,answer)=>store.intake({update_id:id,message:{from:{id:playerId},chat:{id:playerId,type:'private'},text:'/guess '+roundId+' '+answer}},{verifiedWebhook:true});
try{
 await reopen();await host('start');now=1001;
 const ack=await guess(1,101,'r1','pears');
 await guess(2,102,'r1','UNIQUE_PRIVATE_WRONG_GUESS');
 const persisted=await readFile(file,'utf8');
 assert.ok(!persisted.includes('UNIQUE_PRIVATE_WRONG_GUESS'));
 assert.ok(!persisted.includes('pears'));assert.ok(!persisted.includes('pear'));
 assert.equal((await stat(file)).mode&0o777,0o600);
 await reopen();assert.equal((await host('view')).counts.correct,1);
 assert.deepEqual(await guess(1,101,'r1','pears'),ack);
 assert.equal((await host('view')).scores.individual.rows.length,0);
 now=31000;await reopen();const expired=await store.publicView();
 assert.equal(expired.quiz.round.phase,'closed');assert.ok(!('answer' in expired.quiz.round));
 now=500;await reopen();assert.equal((await store.publicView()).quiz.round.phase,'closed');
 await host('reveal','r1');await host('advance','r1');
 assert.match((await guess(1,101,'r2','blue')).text,/could not be recorded/);
 fail=true;await assert.rejects(guess(3,101,'r2','blue'),/Simulated storage failure/);
 fail=false;assert.equal((await host('view')).counts.answered,0);
 await Promise.all([guess(3,101,'r2','blue'),guess(3,101,'r2','blue')]);
 assert.equal((await host('view')).counts.answered,1);
 await host('close','r2');await host('reveal','r2');await host('advance','r2');
 await reopen();assert.equal((await store.publicView()).published,null);
 await host('publish-results',undefined,'individual');await reopen();
 const final=await store.publicView();assert.deepEqual(final.published.results.rows.map(r=>[r.alias,r.points]),[['Pine Star',4],['Pine Rocket',0]]);
 await assert.rejects(store.hostAction('intruder',{action:'view'}),/Host access denied/);
 await store.close();
 // A different Node process, with no in-memory state, reads only the saved file.
 const child=spawnSync(process.execPath,['--input-type=module','-e',`
   import {openFixtureQuiz} from ${JSON.stringify(new URL('./fixtures/quiz-recovery-store.mjs',import.meta.url).href)};
   const cfg=JSON.parse(process.env.FIXTURE_CFG);
   const store=await openFixtureQuiz({file:process.env.FIXTURE_FILE,key:Buffer.from(process.env.FIXTURE_KEY,'hex'),
     config:{...cfg,verifyHost:()=>false,verifyTestMember:()=>false,serverNow:()=>500}});
   console.log(JSON.stringify(await store.publicView()));await store.close();
 `],{encoding:'utf8',env:{...process.env,FIXTURE_FILE:file,FIXTURE_KEY:key.toString('hex'),FIXTURE_CFG:JSON.stringify(config)}});
 assert.equal(child.status,0,child.stderr);
 assert.deepEqual(JSON.parse(child.stdout),final);
 await assert.rejects(openFixtureQuiz({file,key,config:{...config,presetId:'classic'}}),/setup mismatch/);
 const good=await readFile(file,'utf8');await writeFile(file,good.replace('Pine Star','Changed').replace(/"mac":"/,'"mac":"0'));
 await assert.rejects(openFixtureQuiz({file,key,config}),/integrity check failed/);
 console.log('PASS: private checkpoint recovery, absolute deadline and clock rollback, deduplication, failed-write rollback, concurrent local retries, final publication, integrity and setup binding');
}finally{if(store)await store.close();await rm(dir,{recursive:true,force:true})}
