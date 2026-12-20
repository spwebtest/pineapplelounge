/** Trusted manual operator only, for the isolated trial after the scheduled close.
 * No send transport, no score publication, and no caller-chosen host identity. */
import {bindTeaserDate} from '../../components/server/daily-teaser-library.mjs';
import {createDailyTeaserRunner} from '../../components/server/daily-teaser-runner.mjs';
export async function revealPrivateTrial({store,date,trialId,recipient,testGroupId,excludedGroupId,now=Date.now}){
 const principal='private-trial',host=Symbol('private trial host');
 const snapshot=await store.loadRuntime(principal,date);
 if(snapshot?.prepared?.id!==trialId||snapshot.checkpoint?.entries.filter(e=>e.kind==='accepted').length!==1)throw Error('Unexpected trial reservation');
 if((snapshot.databaseNow??now())<(snapshot.closeAt??bindTeaserDate(snapshot.prepared,date,{active:true}).plan.closeAt))throw Error('Trial has not closed');
 const runner=createDailyTeaserRunner({environment:'isolated-test',store,workerPrincipal:principal,date,roster:[{playerId:String(recipient),alias:'Test player'}],testGroupId,mainGroupId:excludedGroupId,serverNow:now,verifyHost:p=>p===host,verifyTestMember:()=>false});
 const closed=await runner.tick();
 if(closed.view?.quiz?.round?.phase!=='closed'||Object.hasOwn(closed.view.quiz.round,'answer')||closed.view.quiz.round.suspense!==true)throw Error('Answer must remain hidden at close');
 const result=await runner.reveal(host);
 if(result.view?.quiz?.round?.phase!=='revealed'||result.view.quiz.round.answer!==snapshot.prepared.round.answer||result.view.published!==null)throw Error('Unexpected host reveal');
 return {ok:true,answer:result.view.quiz.round.answer,suspense:true,published:false};
}
