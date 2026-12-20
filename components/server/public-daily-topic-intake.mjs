/** Compose existing verified public topic adapter with fixed daily queue scope.
 * No bot registration, deployment, message send or authentication performed here. */
import {createPublicTopicGame} from './public-topic-game.mjs';
export function createPublicDailyTopicIntake({environment,enabled=false,teaser,excludedChatIds,allMembers=false,allowedIds=[],verifyMember,store,now=Date.now}={}){
 const scope=teaser?.scope,schedule=teaser?.schedule;
 if(environment!=='isolated-test'||typeof enabled!=='boolean'||!scope||!schedule||!Number.isSafeInteger(scope.revision)||scope.revision<1||
 !Array.isArray(excludedChatIds)||!excludedChatIds.length||excludedChatIds.some(x=>!Number.isSafeInteger(x)||x>=0)||excludedChatIds.includes(scope.testChatId)||!store||typeof store.accept!=='function')throw Error('Explicit daily test scope required');
 const key=Object.freeze({...scope});
 const intake=createPublicTopicGame({environment,enabled:enabled&&schedule.active===true,testChatId:key.testChatId,topicId:key.topicId,roundId:key.roundId,allMembers,allowedIds,until:schedule.closeAt,now,verifyMember,store:{accept:p=>store.accept({...key,eventId:p.eventId,playerId:p.playerId,guess:p.guess})}});
 return async(update,verification)=>!teaser.acceptsAt(now())?{handled:false}:intake(update,verification);
}
