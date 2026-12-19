import {createPresetQuiz} from './quiz-presets.mjs';
import {buildQuizRoster} from './quiz-roster.mjs';
import {createPrivateGuessIntake} from './private-guess-intake.mjs';

/** Explicit isolated-test composition. Never create from browser input or deploy as a route.
 * Trusted adapter supplies host principal, test membership, webhook verification and clock.
 * No storage, actual authentication, scheduled jobs or sending Telegram messages. */
export function createTestQuizController({environment,presetId,rounds,roster,teams=null,doubleRounds=[],
  testGroupId,verifyHost,verifyTestMember,serverNow}={}){
  if(environment!=='isolated-test'||typeof verifyHost!=='function'||typeof verifyTestMember!=='function'||typeof serverNow!=='function')
    throw new TypeError('Explicit isolated test and trusted dependencies required');
  const players=buildQuizRoster(roster),ids=new Set(players.map(p=>p.playerId));
  if(players.some(p=>!/^[1-9]\d*$/.test(p.playerId)||!Number.isSafeInteger(Number(p.playerId))))
    throw new TypeError('Fixture Telegram-compatible player IDs required');
  if(!Array.isArray(rounds)||rounds.some(r=>typeof r?.id!=='string'||!/^[A-Za-z0-9_-]{1,64}$/.test(r.id)))
    throw new TypeError('Fixture private command round codes required');
  const {session,scoring,teamScoring}=createPresetQuiz(presetId,{rounds,roster:players,teams,doubleRounds});
  let published=null;
  const events=new Map(); // One bounded accepted-event ledger per fixture session, including across rounds.
  const maxEvents=players.length*rounds.length;
  const guardedSession={submit(event){
    if(!ids.has(event.playerId))return {status:'invalid'};
    const prior=events.get(event.eventId);
    if(prior){
      if(prior.playerId!==event.playerId||prior.roundId!==event.roundId)return {status:'event-conflict'};
      return prior.result;
    }
    const result=session.submit(event);
    if(result.status==='recorded'||result.status==='passed'){
      if(events.size>=maxEvents)throw new Error('Fixture event bound exceeded');
      events.set(event.eventId,{playerId:event.playerId,roundId:event.roundId,result});
    }
    return result;
  }};
  const intake=createPrivateGuessIntake({enabled:true,testGroupId,serverNow,
    verifyTestMember:async context=>ids.has(context.playerId)&&await verifyTestMember(context)===true,
    getSessionForRound:async roundId=>session.publicView(serverNow()).round?.roundId===roundId?guardedSession:null});
  const scoreView=()=>Object.freeze({individual:scoring.leaderboard(),team:teamScoring?.leaderboard()??null});
  const publicView=()=>Object.freeze({quiz:session.publicView(serverNow()),published});
  async function hostAction(principal,{action,roundId,mode}={}){
    if(await verifyHost(principal)!==true)throw new Error('Host access denied');
    const now=serverNow();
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
    const quiz=session.publicView(now);
    return Object.freeze({quiz,scores:scoreView(),counts:quiz.round?session.hostCounts(quiz.round.roundId,now):null,published:published!==null});
  }
  return Object.freeze({publicView,hostAction,intake});
}
