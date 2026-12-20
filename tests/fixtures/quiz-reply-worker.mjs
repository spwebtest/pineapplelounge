/** Disposable CI-only private acknowledgement worker; no actual network or bot token. */
import {randomUUID} from 'node:crypto';
import {fixtureSql} from './quiz-db-store.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const hash=/^[0-9a-f]{64}$/;
const texts={recorded:'Your guess is recorded. Watch for the host’s reveal.',passed:'Pass recorded.'};
export function createDbReplyWorker({environment,id,setupHash,now,verifyRecipient,simulateSend}={}){
 if(environment!=='isolated-test'||typeof id!=='string'||!uuid.test(id)||typeof setupHash!=='string'||!hash.test(setupHash)||
    [now,verifyRecipient,simulateSend].some(f=>typeof f!=='function'))throw Error('Disposable reply worker only');
 const scope="'"+id+"'::uuid,'"+setupHash+"'";
 const sql=s=>fixtureSql('set role pine_quiz_fixture_worker; '+s);
 const clock=()=>{const t=now();if(!Number.isSafeInteger(t)||t<0||t>9007199254700000)throw Error('Invalid fixture clock');return t};
 return Object.freeze({async runOne(){
  const claim=randomUUID(),started=clock();
  const raw=await sql("select pine_quiz_fixture.claim_reply("+scope+","+started+",'"+claim+"'::uuid);");
  if(!raw)return 'idle';
  const row=JSON.parse(raw);
  if(typeof row.eventId!=='string'||!/^telegram:[0-9]{1,16}$/.test(row.eventId)||!Number.isSafeInteger(row.recipient)||row.recipient<=0||
    !Object.hasOwn(texts,row.kind)||!Number.isInteger(row.attempts)||row.attempts<1||row.attempts>3)throw Error('Unsafe fixture intent');
  let outcome='uncertain',delay=0,eligible=false;
  try{eligible=await verifyRecipient(row.recipient)===true;if(!eligible)outcome='failed'}catch{outcome='retry';delay=1000}
  if(eligible){
   try{
    // Do not start a send if membership check consumed its lease.
    if(clock()>=started+30000)return 'uncertain';
    const result=await simulateSend(Object.freeze({method:'sendMessage',chat_id:row.recipient,text:texts[row.kind]}));
    if(result?.status==='sent')outcome='sent';
    else if(result?.status==='rejected-permanent')outcome='failed';
    else if(result?.status==='rejected-retry'&&Number.isSafeInteger(result.retryAfterMs)&&result.retryAfterMs>=1000&&result.retryAfterMs<=3600000){
      outcome='retry';delay=result.retryAfterMs;
    }
    // Exception, timeout, malformed or ambiguous response: never blindly resend.
   }catch{outcome='uncertain';delay=0}
  }
  const end=clock();
  const done=await sql("select pine_quiz_fixture.finish_reply("+scope+",'"+row.eventId+"','"+claim+"'::uuid,"+end+",'"+outcome+"',"+delay+");");
  if(done!=='t')return 'uncertain';
  return outcome==='retry'?(row.attempts===3?'failed':'retry'):outcome;
 }});
}
