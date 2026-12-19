/** Single-writer, local-file recovery fixture for synthetic data ONLY.
 * No production database, credentials, user/session access, or public route.
 * HMAC detects altered checkpoints; owner-only storage is not encryption.
 * A single running instance owns the file; callers must stop it before reopening. */
import {createHash,createHmac,timingSafeEqual,randomBytes} from 'node:crypto';
import {open,readFile,rename,unlink,lstat} from 'node:fs/promises';
import {dirname} from 'node:path';
import {createTestQuizController} from '../../components/server/quiz-host-controller.mjs';
const MAX_BYTES=24*1024*1024;
export async function openFixtureQuiz({file,key,config,writeFault=null}){
  if(config?.environment!=='isolated-test'||typeof file!=='string'||!Buffer.isBuffer(key)||key.length<32)throw new TypeError('Isolated fixture file and integrity key required');
  const privateDir=await lstat(dirname(file));
  if(!privateDir.isDirectory()||(privateDir.mode&0o077)!==0)throw new Error('Private fixture directory required');
  // Preserve the exact trusted setup independently from the private event journal.
  const cfg=structuredClone({presetId:config.presetId,rounds:config.rounds,roster:config.roster,
    teams:config.teams??null,doubleRounds:config.doubleRounds??[],testGroupId:config.testGroupId});
  const setupHash=createHash('sha256').update(JSON.stringify(cfg)).digest('hex');
  const trusted={...config,...cfg,recovery:null};
  const sign=body=>createHmac('sha256',key).update(body).digest('hex');
  let saved=null,revision=0,closed=false,tail=Promise.resolve();
  async function read(){
    let stat;
    try{stat=await lstat(file)}catch(e){if(e.code==='ENOENT')return null;throw e}
    if(!stat.isFile()||(stat.mode&0o077)!==0||stat.size>MAX_BYTES)throw new Error('Unsafe fixture checkpoint file');
    const env=JSON.parse(await readFile(file,'utf8'));
    if(typeof env.body!=='string'||typeof env.mac!=='string'||!/^[a-f0-9]{64}$/.test(env.mac)||
       !timingSafeEqual(Buffer.from(env.mac,'hex'),Buffer.from(sign(env.body),'hex')))throw new Error('Checkpoint integrity check failed');
    const value=JSON.parse(env.body);
    if(value.version!==1||value.setupHash!==setupHash||!Number.isSafeInteger(value.revision)||value.revision<1)throw new Error('Checkpoint setup mismatch');
    return value;
  }
  async function persist(checkpoint){
    const payload=JSON.stringify({version:1,setupHash,revision:revision+1,checkpoint});
    const encoded=JSON.stringify({body:payload,mac:sign(payload)});
    if(Buffer.byteLength(encoded)>MAX_BYTES)throw new Error('Checkpoint too large');
    const temp=file+'.'+randomBytes(8).toString('hex')+'.tmp';
    let f;
    try{
      f=await open(temp,'wx',0o600);await f.writeFile(encoded);await f.sync();await f.close();f=null;
      if(writeFault)await writeFault();
      await rename(temp,file);
      // Atomic rename commits the new file. Directory fsync is attempted for crash durability.
      const dir=await open(dirname(file),'r');try{await dir.sync()}finally{await dir.close()}
    }finally{if(f)await f.close();await unlink(temp).catch(e=>{if(e.code!=='ENOENT')throw e})}
  }
  const initial=await read();
  if(initial){saved=initial.checkpoint;revision=initial.revision;}
  createTestQuizController({...trusted,recovery:saved}); // Fail early if replay invalid.
  function enqueue(fn){
    if(closed)return Promise.reject(new Error('Fixture store is closed'));
    const job=tail.then(async()=>{
      const latest=await read();
      if((latest?.revision??0)!==revision)throw new Error('Fixture checkpoint revision changed; reopen');
      const controller=createTestQuizController({...trusted,recovery:saved});
      const result=await fn(controller);
      const checkpoint=controller.checkpoint();
      // No state or response is committed if the atomic write fails.
      await persist(checkpoint);saved=checkpoint;revision++;
      return result;
    });
    tail=job.catch(()=>{});return job;
  }
  return Object.freeze({
    publicView:()=>enqueue(c=>c.publicView()),
    hostAction:(principal,command)=>enqueue(c=>c.hostAction(principal,command)),
    intake:(update,verification)=>enqueue(c=>c.intake(update,verification)),
    close:async()=>{closed=true;await tail}
  });
}
