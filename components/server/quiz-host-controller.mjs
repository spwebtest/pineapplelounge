import {createPresetQuiz} from './quiz-presets.mjs';
import {buildQuizRoster} from './quiz-roster.mjs';
import {createPrivateGuessIntake} from './private-guess-intake.mjs';

/** Explicit isolated-test composition. Never create from browser input or deploy as a route.
 * Trusted adapter supplies host principal, test membership, webhook verification and clock.
 * No storage, actual authentication, scheduled jobs or sending Telegram messages. */
export function createTestQuizController({environment,presetId,rounds,roster,teams=null,doubleRounds=[],
  testGroupId,verifyHost,verifyTestMember,serverNow,recovery=null}={}){
  if(environment!=='isolated-test'||typeof verifyHost!=='function'||typeof verifyTestMember!=='function'||typeof serverNow!=='function')
    throw new TypeError('Explicit isolated test and trusted dependencies required');
  const players=buildQuizRoster(roster),ids=new Set(players.map(p=>p.playerId));
  if(players.some(p=>!/^[1-9]\d*$/.test(p.playerId)||!Number.isSafeInteger(Number(p.playerId))))
    throw new TypeError('Fixture Telegram-compatible player IDs required');
  if(!Array.isArray(rounds)||rounds.some(r=>typeof r?.id!=='string'||!/^[A-Za-z0-9_-]{1,64}$/.test(r.id)))
    throw new TypeError('Fixture private command round codes required');
  const {session,scoring,teamScoring}=createPresetQuiz(presetId,{rounds,roster:players,teams,doubleRounds});
  let published=null,lastTime=0;
  const journal=[];
  const maxJournal=players.length*rounds.length+rounds.length*30+100;
  const clock=()=>{
    const n=serverNow();
    if(!Number.isSafeInteger(n)||n<0)throw new TypeError('Invalid fixture clock');
    lastTime=Math.max(lastTime,n);return lastTime;
  };
  const append=entry=>{
    if(journal.length>=maxJournal)throw new Error('Fixture journal bound exceeded');
    journal.push(Object.freeze(entry));
  };
  const roundById=new Map(rounds.map(r=>[r.id,{answer:r.answer,variants:[...(r.variants??[])]}]));
  const norm=s=>s.normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase();
  function syntheticGuess(roundId,correct){
    const r=roundById.get(roundId);
    if(correct)return r.answer;
    const accepted=new Set([r.answer,...r.variants].map(norm));
    let n=0,value;
    do{value='__fixture_wrong_'+n+++'__'}while(accepted.has(norm(value)));
    return value;
  }
  const events=new Map(); // One bounded accepted-event ledger per fixture session, including across rounds.
  const maxEvents=players.length*rounds.length;
  const guardedSession={submit(event){
    if(!ids.has(event.playerId))return {status:'invalid'};
    const prior=events.get(event.eventId);
    if(prior){
      if(prior.playerId!==event.playerId||prior.roundId!==event.roundId)return {status:'event-conflict'};
      return prior.result;
    }
    if(session.publicView(event.now).round?.roundId!==event.roundId)return {status:'wrong-round'};
    if(journal.length>=maxJournal)throw new Error('Fixture journal bound exceeded');
    const before=session.hostCounts(event.roundId,event.now).correct;
    const result=session.submit(event);
    if(result.status==='recorded'||result.status==='passed'){
      if(events.size>=maxEvents)throw new Error('Fixture event bound exceeded');
      events.set(event.eventId,{playerId:event.playerId,roundId:event.roundId,result});
      append({kind:'accepted',time:event.now,eventId:event.eventId,roundId:event.roundId,playerId:event.playerId,
        passed:result.status==='passed',correct:session.hostCounts(event.roundId,event.now).correct>before});
    }
    return result;
  }};
  const intake=createPrivateGuessIntake({enabled:true,testGroupId,serverNow:clock,
    verifyTestMember:async context=>ids.has(context.playerId)&&await verifyTestMember(context)===true,
    getSessionForRound:async roundId=>session.publicView(clock()).round?.roundId===roundId?guardedSession:null});
  const scoreView=()=>Object.freeze({individual:scoring.leaderboard(),team:teamScoring?.leaderboard()??null});
  const publicView=()=>Object.freeze({quiz:session.publicView(clock()),published});
  function applyHost({action,roundId,mode},now){
    if(action!=='view'&&journal.length>=maxJournal)throw new Error('Fixture journal bound exceeded');
    // Existing session validates current-round identity and lifecycle for all mutations.
    switch(action){
      case 'start':session.start(now);break;
      case 'next-clue':session.nextClue(roundId,now);break;
      case 'close':session.close(roundId,now);break;
      case 'reveal':session.reveal(roundId,now);break;
      case 'advance':session.advance(roundId,now);break;
      case 'publish-results':{
        const view=session.publicView(now);
        if(view.phase!=='complete'||roundId!==undefined)throw new Error('Finish all rounds before publishing final scores');
        if(mode!=='individual'&&mode!=='team')throw new Error('Choose an explicit results mode');
        if(mode==='team'&&!teamScoring)throw new Error('Team scoring is not enabled');
        if(published&&published.mode!==mode)throw new Error('Final results already published');
        published=Object.freeze({mode,results:mode==='team'?teamScoring.leaderboard():scoring.leaderboard()});break;
      }
      case 'view':break;
      default:throw new Error('Unknown host action');
    }
    if(action!=='view')append({kind:'host',time:now,action,...(['next-clue','close','reveal','advance'].includes(action)?{roundId}:{}),...(action==='publish-results'?{mode}:{})});
    const quiz=session.publicView(now);
    return Object.freeze({quiz,scores:scoreView(),counts:quiz.round?session.hostCounts(quiz.round.roundId,now):null,published:published!==null});
  }
  async function hostAction(principal,command={}){
    if(await verifyHost(principal)!==true)throw new Error('Host access denied');
    return applyHost(command,clock());
  }
  // Trusted private fixture storage only. Never return this journal to a browser or bot.
  function checkpoint(){return {version:1,lastTime,entries:journal.map(e=>({...e}))};}
  if(recovery!==null){
    if(recovery?.version!==1||!Number.isSafeInteger(recovery.lastTime)||recovery.lastTime<0||
       !Array.isArray(recovery.entries)||recovery.entries.length>maxJournal)throw new Error('Invalid fixture checkpoint');
    for(const e of recovery.entries){
      if(!e||!Number.isSafeInteger(e.time)||e.time<lastTime||e.time>recovery.lastTime)throw new Error('Invalid journal time');
      lastTime=e.time;
      if(e.kind==='host'){
        if(!['start','next-clue','close','reveal','advance','publish-results'].includes(e.action))throw new Error('Invalid journal action');
        applyHost(e,e.time);
      }else if(e.kind==='accepted'){
        if(!ids.has(e.playerId)||!roundById.has(e.roundId)||typeof e.eventId!=='string'||!/^telegram:[0-9]+$/.test(e.eventId)||
           typeof e.passed!=='boolean'||typeof e.correct!=='boolean'||(e.passed&&e.correct)||events.has(e.eventId))throw new Error('Invalid accepted event');
        const result=guardedSession.submit({roundId:e.roundId,playerId:e.playerId,eventId:e.eventId,now:e.time,
          ...(e.passed?{pass:true}:{guess:syntheticGuess(e.roundId,e.correct)})});
        if(result.status!==(e.passed?'passed':'recorded')||journal.at(-1).correct!==e.correct)throw new Error('Checkpoint replay mismatch');
      }else throw new Error('Invalid journal entry');
    }
    lastTime=recovery.lastTime;
    session.publicView(lastTime);
  }
  return Object.freeze({publicView,hostAction,intake,checkpoint});
}
