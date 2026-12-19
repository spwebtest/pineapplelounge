/** Isolated composition of a saved daily selection and the existing quiz controller.
 * No timer, cron, network, live identity, or message delivery. All dependencies are trusted
 * server-side adapters. The store MUST atomically compare revision, approval and cancellation
 * and call canCommit inside its write lock. When used by the bot route the store must
 * atomically queue accepted-event acknowledgement intents in that same commit.
 * The checkpoint is private and never returned. */
import {createHash} from 'node:crypto';
import {bindTeaserDate} from './daily-teaser-library.mjs';
import {createTestQuizController} from './quiz-host-controller.mjs';
import {buildQuizRoster} from './quiz-roster.mjs';

const group=id=>typeof id==='string'&&/^-[1-9][0-9]*$/.test(id);
export function createDailyTeaserRunner({environment,store,workerPrincipal,date,roster,testGroupId,mainGroupId,
 serverNow,verifyHost,verifyTestMember,beforeCommit=async()=>{}}={}){
 if(environment!=='isolated-test'||!store||typeof store.loadRuntime!=='function'||typeof store.commitRuntime!=='function'||
  !group(testGroupId)||!group(mainGroupId)||testGroupId===mainGroupId||typeof serverNow!=='function'||
  typeof verifyHost!=='function'||typeof verifyTestMember!=='function'||typeof beforeCommit!=='function')
  throw Error('Explicit isolated daily teaser dependencies required');
 const players=buildQuizRoster(roster);
 const internal=Symbol('trusted scheduler');
 const trustedNow=()=>{const n=serverNow();if(!Number.isSafeInteger(n)||n<0)throw Error('Invalid server clock');return n;};
 async function transact(kind,input,verification){
  for(let attempt=0;attempt<8;attempt++){
   const saved=await store.loadRuntime(workerPrincipal,date);
   if(!saved)return {status:'inactive'};
   const {round,plan}=bindTeaserDate(saved.prepared,date,{active:true});
   const setupHash=createHash('sha256').update(JSON.stringify({version:1,prepared:saved.prepared,date,round,
    releaseAt:plan.releaseAt,closeAt:plan.closeAt,hintTimes:plan.hintTimes,revealMode:plan.revealMode,players,testGroupId,mainGroupId})).digest('hex');
   if(saved.setupHash!==null&&saved.setupHash!==setupHash)throw Error('Daily teaser setup mismatch');
   // Direct DB adapter supplies an authoritative sampled instant and bound window.
   // Freeze it during speculative processing; the DB rechecks wall time at commit.
   const dbSample=saved.databaseNow;
   if(dbSample!==undefined&&(!Number.isSafeInteger(dbSample)||dbSample<0||saved.releaseAt!==plan.releaseAt||saved.closeAt!==plan.closeAt))
    throw Error('Daily teaser DB clock/window mismatch');
   const sample=()=>dbSample===undefined?trustedNow():dbSample;
   let last=Math.max(saved.checkpoint?.lastTime??0,sample());
   const clock=()=>last=Math.max(last,sample());
   const closed=Symbol('closed intake');
   let accepting=false;
   const q=createTestQuizController({environment,presetId:'clue-lock-in',testGroupId,rounds:[round],roster:players,
    verifyHost:p=>p===internal,verifyTestMember:async ctx=>verifyTestMember(ctx),serverNow:()=>{
      const t=clock();if(accepting&&!plan.acceptsAt(t))throw closed;return t;
    },recovery:saved.checkpoint});
   const view=q.publicView();
   let action=null,reply=null,windowRequired=false;
   if(kind==='tick'){
    const due=plan.nextDue(clock(),view.quiz);
    if(due){action=due.id;windowRequired=['start','next-clue'].includes(due.command.action);await q.hostAction(internal,due.command);}
   }else if(kind==='intake'){
    if(plan.acceptsAt(clock())&&view.quiz.round?.phase==='open'){
     accepting=true;
     try{reply=await q.intake(input,verification);}catch(e){if(e!==closed)throw e;continue;}finally{accepting=false;}
     windowRequired=reply!==null;
    }
   }else if(kind==='reveal'){
    // Host reveal is an explicit separately authenticated operation; never early.
    if(clock()<plan.closeAt||view.quiz.round?.phase!=='closed')return {status:'not-closed'};
    if(await verifyHost(input)!==true)throw Error('Host access denied');
    await q.hostAction(internal,{action:'reveal',roundId:plan.roundId});
    action='daily-teaser:'+date+':'+plan.roundId+':host-reveal';
   }
   const result=q.publicView(),checkpoint=q.checkpoint();
   await beforeCommit({attempt,kind,revision:saved.revision});
   // A lost race/clock crossing discards the speculative journal and recomputes on reload.
   const committed=await store.commitRuntime(workerPrincipal,date,{revision:saved.revision,setupHash,checkpoint,
    canCommit:()=>!windowRequired||plan.acceptsAt(clock())});
   if(committed==='event-conflict')return {status:'event-conflict',reply:null};
   if(committed===true)return {status:'ok',action,reply,view:result};
  }
  throw Error('Daily teaser contention limit; retry later');
 }
 return Object.freeze({tick:()=>transact('tick'),intake:(update,verification)=>transact('intake',update,verification),
  async reveal(principal){if(await verifyHost(principal)!==true)throw Error('Host access denied');return transact('reveal',principal);}});
}
