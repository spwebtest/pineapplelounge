/** Disposable local SQLite fixture, NOT a production adapter or migration.
 * Trusted synthetic host only. No network, scheduler, real content or credentials.
 * SQLite BEGIN IMMEDIATE serialises selection and the unique date key prevents duplicates. */
import {DatabaseSync} from 'node:sqlite';
import {prepareTeaserRevision,teaserScheduleSummary} from '../../components/server/daily-teaser-library.mjs';
import {createDailyTeaserPlan} from '../../components/server/daily-teaser-plan.mjs';

export function createTeaserFixtureStore({environment,path,verifyHost}={}){
 if(environment!=='isolated-test'||typeof verifyHost!=='function'||typeof path!=='string'||!path.endsWith('.fixture.sqlite'))
  throw Error('Disposable isolated teaser fixture only');
 const db=new DatabaseSync(path);
 db.exec(`PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS teaser_revision(
 id TEXT NOT NULL, revision INTEGER NOT NULL, content TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('draft','approved','revoked')),
 PRIMARY KEY(id,revision));
 CREATE TABLE IF NOT EXISTS teaser_day(
 day TEXT PRIMARY KEY, id TEXT NOT NULL, revision INTEGER NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('reserved','cancelled')),
 FOREIGN KEY(id,revision) REFERENCES teaser_revision(id,revision));
 CREATE TABLE IF NOT EXISTS teaser_runtime(
 day TEXT PRIMARY KEY REFERENCES teaser_day(day), setup_hash TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK(revision>0), checkpoint TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS teaser_reply(
 event_id TEXT PRIMARY KEY, day TEXT NOT NULL REFERENCES teaser_day(day),
 recipient INTEGER NOT NULL CHECK(recipient>0), kind TEXT NOT NULL CHECK(kind IN ('recorded','passed')),
 state TEXT NOT NULL CHECK(state IN ('queued','inflight','sent','failed','uncertain')),
 attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 3),
 available_at INTEGER NOT NULL, claim TEXT, expires_at INTEGER);
 CREATE INDEX IF NOT EXISTS teaser_reply_due ON teaser_reply(day,state,available_at,event_id);`);
 function host(principal){if(verifyHost(principal)!==true)throw Error('Host access denied');}
 function tx(fn){db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}}
 function day(date){
  createDailyTeaserPlan({environment:'isolated-test',date,roundId:'validation'});
 }
 const get=db.prepare('SELECT d.day,d.status AS day_status,r.status,r.content FROM teaser_day d JOIN teaser_revision r USING(id,revision) WHERE d.day=?');
 function active(date){const r=get.get(date);return r?.status==='approved'&&r?.day_status==='reserved';}
 function replyScope(date,now){day(date);if(!Number.isSafeInteger(now)||now<0||now>Number.MAX_SAFE_INTEGER-3600000)throw Error('Invalid reply clock');}
 function claimToken(claim){if(typeof claim!=='string'||!/^[a-f0-9-]{36}$/.test(claim))throw Error('Invalid claim');}
 function expire(date,now){
  db.prepare("UPDATE teaser_reply SET state='uncertain',claim=NULL,expires_at=NULL WHERE day=? AND state='inflight' AND expires_at<=?").run(date,now);
  if(!active(date))db.prepare("UPDATE teaser_reply SET state='failed' WHERE day=? AND state='queued'").run(date);
 }
 function summary(row){if(!row)return null;const active=row.status==='approved'&&row.day_status==='reserved';
  return {...teaserScheduleSummary(JSON.parse(row.content),row.day,{active}),status:row.day_status==='cancelled'?'cancelled':row.status==='revoked'?'revoked':'reserved'};
 }
 function candidate(date){
   const candidates=db.prepare(`SELECT r.id,r.revision,r.content,MAX(d.day) AS last_day
    FROM teaser_revision r LEFT JOIN teaser_day d ON d.id=r.id
    WHERE r.status='approved' GROUP BY r.id,r.revision,r.content
    ORDER BY last_day IS NOT NULL,last_day,r.id,r.revision`).all();
   for(const r of candidates){
    try{teaserScheduleSummary(JSON.parse(r.content),date,{active:true});}
    catch(e){if(e.message==='Ambiguous or nonexistent local time')continue;throw e;}
    return r;
   }
   return null;
 }
 function preview(row,date,proposed=false){
  if(!row)return null;
  const prepared=JSON.parse(row.content);
  const plan=proposed?{...teaserScheduleSummary(prepared,date,{active:false}),status:'proposed'}:summary(row);
  return {...plan,firstClue:prepared.round.clues[0]};
 }
 function expectedMatches(expected,row){
  return expected===undefined||(expected&&typeof expected==='object'&&
    expected.teaserId===row?.id&&expected.revision===row?.revision);
 }
 return Object.freeze({
  add(principal,value){host(principal);const prepared=prepareTeaserRevision(value);
   db.prepare("INSERT INTO teaser_revision VALUES (?,?,?,'draft')").run(prepared.id,prepared.revision,JSON.stringify(prepared));},
  approve(principal,id,revision){host(principal);return tx(()=>{
   const row=db.prepare('SELECT status FROM teaser_revision WHERE id=? AND revision=?').get(id,revision);
   if(row?.status!=='draft')throw Error('Expected draft revision');
   // New approval supersedes earlier approved revisions, invalidating their reserved dates.
   const newer=db.prepare("SELECT 1 FROM teaser_revision WHERE id=? AND revision>? AND status IN ('approved','revoked')").get(id,revision);
   if(newer)throw Error('Cannot approve superseded revision');
   db.prepare("UPDATE teaser_revision SET status='revoked' WHERE id=? AND status='approved'").run(id);
   db.prepare("UPDATE teaser_revision SET status='approved' WHERE id=? AND revision=?").run(id,revision);
  });},
  revoke(principal,id,revision){host(principal);
   if(db.prepare("UPDATE teaser_revision SET status='revoked' WHERE id=? AND revision=? AND status='approved'").run(id,revision).changes!==1)throw Error('Expected approved revision');},
  preview(principal,date){host(principal);day(date);return tx(()=>{
   const existing=get.get(date);
   return existing?preview(existing,date):preview(candidate(date),date,true);
  });},
  reserve(principal,date,expected){host(principal);day(date);return tx(()=>{
   const existing=get.get(date);
   if(existing){
    const saved=summary(existing);
    if(expected!==undefined&&!expectedMatches(expected,{id:saved.teaserId,revision:saved.revision}))throw Error('Preview changed; refresh');
    return saved;
   }
   const r=candidate(date);
   if(!expectedMatches(expected,r))throw Error('Preview changed; refresh');
   if(!r)return null;
   db.prepare("INSERT INTO teaser_day VALUES (?,?,?,'reserved')").run(date,r.id,r.revision);
   return summary(get.get(date));
  });},
  read(principal,date){host(principal);day(date);return summary(get.get(date));},
  cancel(principal,date){host(principal);day(date);
   if(db.prepare("UPDATE teaser_day SET status='cancelled' WHERE day=? AND status='reserved'").run(date).changes!==1)throw Error('No active reservation');
   return summary(get.get(date));},
  // Private trusted worker methods: never included in the browser fixture API.
  loadRuntime(principal,date){host(principal);day(date);return tx(()=>{
   const row=get.get(date);
   if(!row||row.status!=='approved'||row.day_status!=='reserved')return null;
   const saved=db.prepare('SELECT setup_hash,revision,checkpoint FROM teaser_runtime WHERE day=?').get(date);
   return {prepared:JSON.parse(row.content),revision:saved?.revision??0,setupHash:saved?.setup_hash??null,
    checkpoint:saved?JSON.parse(saved.checkpoint):null};
  });},
  commitRuntime(principal,date,{revision,setupHash,checkpoint,canCommit}){host(principal);day(date);
   if(!Number.isSafeInteger(revision)||revision<0||revision>=Number.MAX_SAFE_INTEGER||typeof setupHash!=='string'||!/^[a-f0-9]{64}$/.test(setupHash)||
      typeof canCommit!=='function'||checkpoint?.version!==1||!Number.isSafeInteger(checkpoint.lastTime)||checkpoint.lastTime<0||!Array.isArray(checkpoint.entries))throw Error('Invalid runtime checkpoint');
   const json=JSON.stringify(checkpoint);if(Buffer.byteLength(json)>24000000)throw Error('Checkpoint too large');
   return tx(()=>{
    const row=get.get(date);
    if(!row||row.status!=='approved'||row.day_status!=='reserved')return false;
    const saved=db.prepare('SELECT setup_hash,revision,checkpoint FROM teaser_runtime WHERE day=?').get(date);
    if((saved?.revision??0)!==revision||(saved&&saved.setup_hash!==setupHash))return false;
    if(canCommit()!==true)return false; // trusted clock check inside the write lock
    const prior=saved?JSON.parse(saved.checkpoint):{lastTime:0,entries:[]};
    if(checkpoint.lastTime<prior.lastTime||checkpoint.entries.length<prior.entries.length||
       JSON.stringify(checkpoint.entries.slice(0,prior.entries.length))!==JSON.stringify(prior.entries))throw Error('Non-append-only checkpoint');
    const accepted=checkpoint.entries.slice(prior.entries.length).filter(e=>e.kind==='accepted');
    if(accepted.length>1)throw Error('Expected at most one accepted event');
    for(const event of accepted){
     const recipient=Number(event.playerId);
     if(typeof event.eventId!=='string'||!/^telegram:[0-9]{1,16}$/.test(event.eventId)||!Number.isSafeInteger(recipient)||recipient<=0||
        typeof event.passed!=='boolean'||!Number.isSafeInteger(event.time)||event.time<prior.lastTime||event.time>checkpoint.lastTime)throw Error('Unsafe reply event');
     // One event ID across the entire simulated bot, not merely within one date.
     if(db.prepare('SELECT 1 FROM teaser_reply WHERE event_id=?').get(event.eventId))return 'event-conflict';
     db.prepare("INSERT INTO teaser_reply(event_id,day,recipient,kind,state,available_at) VALUES(?,?,?,?,'queued',?)")
       .run(event.eventId,date,recipient,event.passed?'passed':'recorded',event.time);
    }
    if(saved)db.prepare('UPDATE teaser_runtime SET revision=?,checkpoint=? WHERE day=?').run(revision+1,json,date);
    else db.prepare('INSERT INTO teaser_runtime VALUES(?,?,?,?)').run(date,setupHash,1,json);
    return true;
   });
  },
  // Outbox is deliberately private and has no network methods.
  claimReply(principal,date,now,claim){host(principal);replyScope(date,now);claimToken(claim);return tx(()=>{
   expire(date,now);if(!active(date))return null;
   const r=db.prepare("SELECT event_id,recipient,kind,attempts FROM teaser_reply WHERE day=? AND state='queued' AND available_at<=? ORDER BY available_at,event_id LIMIT 1").get(date,now);
   if(!r)return null;
   db.prepare("UPDATE teaser_reply SET state='inflight',attempts=attempts+1,claim=?,expires_at=? WHERE event_id=?").run(claim,now+30000,r.event_id);
   return {eventId:r.event_id,recipient:r.recipient,kind:r.kind,attempts:r.attempts+1};
  });},
  readyReply(principal,date,eventId,claim,now){host(principal);replyScope(date,now);claimToken(claim);return tx(()=>{
   expire(date,now);
   return active(date)&&!!db.prepare("SELECT 1 FROM teaser_reply WHERE day=? AND event_id=? AND state='inflight' AND claim=? AND expires_at>?").get(date,eventId,claim,now);
  });},
  finishReply(principal,date,eventId,claim,now,outcome,delay=0){host(principal);replyScope(date,now);claimToken(claim);
   if(!['sent','failed','retry','uncertain'].includes(outcome)||!Number.isSafeInteger(delay)||
      (outcome==='retry'?(delay<1000||delay>3600000):delay!==0))throw Error('Invalid reply outcome');
   return tx(()=>{
    expire(date,now);
    const r=db.prepare("SELECT attempts FROM teaser_reply WHERE day=? AND event_id=? AND state='inflight' AND claim=? AND expires_at>?").get(date,eventId,claim,now);
    if(!r)return 'uncertain';
    const state=outcome==='retry'?(r.attempts<3&&active(date)?'queued':'failed'):outcome;
    db.prepare('UPDATE teaser_reply SET state=?,available_at=?,claim=NULL,expires_at=NULL WHERE event_id=?').run(state,now+delay,eventId);
    return state==='queued'?'retry':state;
   });
  },
  replyStates(principal,date){host(principal);day(date);return db.prepare('SELECT event_id AS eventId,recipient,kind,state,attempts FROM teaser_reply WHERE day=? ORDER BY event_id').all(date);},
  close(){db.close();}
 });
}
