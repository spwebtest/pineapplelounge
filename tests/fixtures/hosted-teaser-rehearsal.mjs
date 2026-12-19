/** Explicit staging rehearsal using a synthetic roster; never imports Telegram transport.
 * Caller seeds a uniquely named empty fixture and removes it afterwards.
 * Returns only non-sensitive assertion results, never player answers or DB snapshots. */
import {createDailyTeaserRunner} from '../../components/server/daily-teaser-runner.mjs';
import {createDailyTeaserBotRoute} from '../../components/server/daily-teaser-bot-route.mjs';
import {createTeaserReplyWorker} from './daily-teaser-reply-worker.mjs';
const check=(yes,code)=>{if(!yes)throw Error('rehearsal:'+code);};
export async function runHostedTeaserRehearsal({store,date,now=Date.now}){
 const principal='rehearsal',roster=[{playerId:'101',alias:'Fixture A'},{playerId:'102',alias:'Fixture B'},{playerId:'103',alias:'Fixture C'}];
 const initial=await store.loadRuntime(principal,date);
 check(initial?.prepared?.id==='hosted-rehearsal'&&initial.revision===0,'fixture');
 const config={environment:'isolated-test',store,workerPrincipal:principal,date,roster,testGroupId:'-123',mainGroupId:'-456',serverNow:now,
  verifyHost:p=>p==='fixture-host',verifyTestMember:({playerId})=>roster.some(p=>p.playerId===playerId)};
 const runner=createDailyTeaserRunner(config);
 const route=createDailyTeaserBotRoute({enabled:true,runnerConfig:config});
 const id='hosted-rehearsal-'+date;
 const u=(update_id,player,text,type='private')=>({update_id,message:{chat:{type,id:player},from:{id:player,is_bot:false},text}});
 const verified={verifiedTelegramWebhook:true};
 const handled=r=>r.handled===true&&r.status===200;
 check((await runner.tick()).action?.endsWith(':start'),'start');
 check(!(await route(u(900001,101,'/guess '+id+' pear'),{})).handled,'unverified');
 check(!(await route(u(900002,101,'/guess '+id+' pear','supergroup'),verified)).handled,'group');
 check(handled(await route(u(900003,999,'/guess '+id+' pear'),verified)),'nonmember');
 check(handled(await route(u(900004,101,'/guess '+id+' pear'),verified)),'correct');
 check(handled(await route(u(900004,101,'/guess '+id+' pear'),verified)),'duplicate');
 check(handled(await route(u(900005,102,'/guess '+id+' wrong-fixture-guess'),verified)),'wrong');
 check(handled(await route(u(900006,103,'/pass '+id),verified)),'pass');
 const snapshot=await store.loadRuntime(principal,date),accepted=snapshot.checkpoint.entries.filter(e=>e.kind==='accepted');
 check(accepted.length===3&&accepted.filter(e=>e.correct).length===1&&accepted.filter(e=>e.passed).length===1,'accepted');
 check(!JSON.stringify(snapshot.checkpoint).includes('wrong-fixture-guess'),'raw-guess');
 const view=(await runner.tick()).view;
 check(view.quiz.round.suspense===true&&!Object.hasOwn(view.quiz.round,'answer'),'suspense');
 check((await runner.reveal('fixture-host')).status==='not-closed','early-reveal');
 const intents=[];
 const worker=createTeaserReplyWorker({environment:'isolated-test',store,workerPrincipal:principal,date,now,
  verifyRecipient:id=>roster.some(p=>p.playerId===String(id)),simulateSend:async(intent,{canDispatch})=>{
   check(await canDispatch(),'dispatch');intents.push(intent);return {status:'sent'};
  }});
 for(let n=0;n<3;n++)check(await worker.runOne()==='sent','simulated-reply');
 check(await worker.runOne()==='idle'&&intents.length===3,'no-duplicate-reply');
 const first=intents.find(i=>i.chat_id===101),second=intents.find(i=>i.chat_id===102),third=intents.find(i=>i.chat_id===103);
 check(first?.text===second?.text&&third?.text==='Pass recorded.','uniform-replies');
 return {ok:true,accepted:3,simulatedReplies:3,noAnswerLeak:true,earlyRevealBlocked:true,groupPassThrough:true,duplicateSuppressed:true};
}
