import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {createTeaserFixtureStore} from './fixtures/daily-teaser-store.mjs';
import {prepareTeaserRevision,bindTeaserDate} from '../components/server/daily-teaser-library.mjs';

const open=path=>createTeaserFixtureStore({environment:'isolated-test',path,verifyHost:p=>p==='host'});
if(!isMainThread){
 const s=open(workerData.path);try{parentPort.postMessage(s.reserve('host',workerData.date));}finally{s.close();}
}else{
 const dir=mkdtempSync(join(tmpdir(),'pine-teaser-'));
 const path=join(dir,'days.fixture.sqlite');
 let s;
 try{
  assert.throws(()=>createTeaserFixtureStore({environment:'production',path,verifyHost:()=>true}));
  s=open(path);
  const a={id:'a',revision:1,clues:['Fruit','Grows on trees'],answer:'pear',hints:['12:00']};
  const b={id:'b',revision:1,clues:['Capital city'],answer:'Paris'};
  assert.throws(()=>s.add('guest',a));
  assert.throws(()=>s.add('host',{...a,hints:[]}));
  s.add('host',a);s.add('host',b);
  assert.throws(()=>s.add('host',a));
  assert.equal(s.reserve('host','2026-12-19'),null);
  s.approve('host','a',1);s.approve('host','b',1);
  const date='2026-12-19';
  const proposed=s.preview('host',date);
  assert.equal(proposed.status,'proposed');assert.equal(proposed.active,false);
  assert.equal(proposed.firstClue,'Fruit');assert.equal(s.read('host',date),null);
  assert.throws(()=>s.reserve('host',date,{teaserId:'b',revision:1}),/Preview changed/);
  assert.equal(s.read('host',date),null);
  const reserveWorker=()=>new Promise((resolve,reject)=>{
   const w=new Worker(new URL(import.meta.url),{workerData:{path,date}});
   w.once('message',resolve);w.once('error',reject);w.once('exit',code=>{if(code!==0)reject(Error('Worker failed'));});
  });
  const [first,second]=await Promise.all([reserveWorker(),reserveWorker()]);
  assert.deepEqual(first,second);
  assert.equal(first.teaserId,'a');assert.equal(first.active,true);
  assert.equal(first.roundId,'a-'+date);assert.ok(!JSON.stringify(first).includes('pear'));assert.ok(!JSON.stringify(first).includes('Fruit'));
  assert.throws(()=>s.reserve('host','2026-12-20',{teaserId:proposed.teaserId,revision:proposed.revision}),/Preview changed/);
  assert.equal(s.reserve('host','2026-12-20').teaserId,'b');
  assert.equal(s.reserve('host','2026-12-21').teaserId,'a');
  s.close();s=open(path);
  assert.deepEqual(s.read('host',date),first);
  assert.throws(()=>s.read('guest',date));
  s.add('host',{...a,revision:2,answer:'apple'}); // Draft edit cannot alter an existing reservation.
  assert.deepEqual(s.read('host',date),first);
  s.approve('host','a',2);
  assert.equal(s.read('host',date).status,'revoked');
  assert.equal(s.reserve('host',date).active,false);
  assert.equal(s.cancel('host','2026-12-20').active,false);
  assert.equal(s.reserve('host','2026-12-20').status,'cancelled');
  s.revoke('host','b',1);assert.throws(()=>s.approve('host','b',1));
  assert.equal(s.reserve('host','2026-12-22').revision,2);
  s.revoke('host','a',2);
  s.add('host',{...b,id:'dst',release:'01:30'});s.approve('host','dst',1);
  assert.equal(s.reserve('host','2027-03-28'),null); // No approved safe schedule on clock-change day.
  assert.equal(s.reserve('host','2027-03-29').teaserId,'dst');
  assert.throws(()=>s.reserve('host','2026-02-30'));
  const bound=bindTeaserDate(prepareTeaserRevision(a),date,{active:true});
  assert.equal(bound.round.id,first.roundId);assert.equal(bound.plan.releaseAt,first.releaseAt);
  assert.equal(bound.plan.acceptsAt(first.closeAt),false);
  console.log('PASS daily teaser library: drafts, approval, date uniqueness under concurrent workers, rotation, restart, revision binding, revocation, cancellation, DST, safe summary');
 }finally{s?.close();rmSync(dir,{recursive:true,force:true});}
}
