// Disposable local-only rehearsal of the durable-store contract. Not a production DB adapter.
import {DatabaseSync} from 'node:sqlite';
export function openPublicTeaserFixture(path,{clock,teaser,seed=false}){
 const db=new DatabaseSync(path);
 db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS state(id INTEGER PRIMARY KEY CHECK(id=1), scope TEXT NOT NULL, active INTEGER NOT NULL, phase TEXT NOT NULL, hints INTEGER NOT NULL, version INTEGER NOT NULL, held INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS queue(id TEXT PRIMARY KEY,kind TEXT NOT NULL,body TEXT NOT NULL,status TEXT NOT NULL,claim TEXT,lease INTEGER);`);
 const scope=teaser.scope,s=teaser.schedule,scopeJSON=JSON.stringify(scope);
 if(seed)db.prepare("INSERT INTO state VALUES(1,?,1,'draft',0,0,0)").run(scopeJSON);
 const match=k=>Object.keys(scope).every(x=>k[x]===scope[x]);
 const row=()=>db.prepare('SELECT * FROM state WHERE id=1 AND scope=?').get(scopeJSON);
 const pending=()=>db.prepare("SELECT * FROM queue WHERE status IN ('queued','inflight')").get();
 const tx=f=>{db.exec('BEGIN IMMEDIATE');try{const x=f();db.exec('COMMIT');return x}catch(e){db.exec('ROLLBACK');throw e}};
 function expire(){
  const p=pending(),t=clock();
  if(p&&(p.status==='inflight'&&p.lease<=t||p.kind!=='reveal'&&t>=s.closeAt)){
   db.prepare("UPDATE queue SET status='uncertain',claim=NULL,lease=NULL WHERE id=?").run(p.id);
   db.exec('UPDATE state SET held=1,version=version+1 WHERE id=1');
  }
 }
 const proj=r=>({roundId:scope.roundId,revision:scope.revision,phase:r.phase,releasedHints:r.hints,version:r.version,active:!!r.active,held:!!r.held,pending:!!pending()});
 const store={
  load(k){return tx(()=>{if(!match(k)||!row())return null;expire();return proj(row())})},
  enqueue(k,version,due){return tx(()=>{
   if(!match(k))return false;expire();const r=row();
   if(!r||!r.active||r.held||pending()||r.version!==version)return false;
   const expected=teaser.nextDue(clock(),proj(r));
   if(!expected||JSON.stringify(expected)!==JSON.stringify(due))return false;
   if(due.kind==='close'){db.exec("UPDATE state SET phase='closed',version=version+1 WHERE id=1");return true}
   const body=due.kind==='reveal'?'🍍 Answer: '+teaser.privateRound.answer:due.text;
   db.prepare("INSERT INTO queue VALUES(?,?,?,'queued',NULL,NULL)").run(due.id,due.kind,body);
   db.prepare("UPDATE state SET phase=CASE WHEN ?='start' THEN 'starting' ELSE phase END,version=version+1 WHERE id=1").run(due.kind);return true
  })},
  claim(k){const claim=k.claim;return tx(()=>{if(!match(k))return null;expire();const r=row(),p=pending();
   if(!r?.active||r.held||!p||p.status!=='queued')return null;
   db.prepare("UPDATE queue SET status='inflight',claim=?,lease=? WHERE id=?").run(claim,clock()+30000,p.id);return {id:p.id,kind:p.kind,body:p.body}
  })},
  ready(k){return tx(()=>{if(!match(k))return false;expire();const r=row(),p=pending();return !!(r?.active&&!r.held&&p?.status==='inflight'&&p.id===k.id&&p.claim===k.claim)})},
  finish(k){return tx(()=>{if(!match(k))return false;expire();const r=row(),p=pending();
   if(!r?.active||r.held||!p||p.status!=='inflight'||p.id!==k.id||p.claim!==k.claim||!['sent','uncertain'].includes(k.outcome))return false;
   db.prepare('UPDATE queue SET status=?,claim=NULL,lease=NULL WHERE id=?').run(k.outcome,p.id);
   if(k.outcome==='uncertain')db.exec('UPDATE state SET held=1,version=version+1 WHERE id=1');
   else db.prepare("UPDATE state SET phase=CASE WHEN ?='start' THEN 'open' WHEN ?='reveal' THEN 'revealed' ELSE phase END,hints=hints+?,version=version+1 WHERE id=1").run(p.kind,p.kind,p.kind.startsWith('hint-')?1:0);
   return true
  })}
 };
 return {store,close:()=>db.close(),cancel:()=>tx(()=>db.exec("UPDATE state SET active=0,phase='cancelled',version=version+1 WHERE id=1"))};
}
