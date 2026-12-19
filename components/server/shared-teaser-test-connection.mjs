/** Existing bot isolated-test connection candidate. The deployed webhook is NOT
 * changed here. Caller inserts route after genuine non-admin verification and
 * before old group-only guard; pass-through preserves the old handler.
 * Explicit allowlisted roster, separate intake/delivery switches; no live timer. */
import {createSharedBotTestTransport} from './shared-bot-test-transport.mjs';
import {createDailyTeaserBotRoute} from './daily-teaser-bot-route.mjs';
export function createSharedTeaserTestConnection({enableIntake=false,transportConfig,runnerConfig}={}){
 if(typeof enableIntake!=='boolean')throw Error('Invalid intake switch');
 if(!enableIntake&&!transportConfig)return Object.freeze({route:createDailyTeaserBotRoute()});
 if(!runnerConfig||runnerConfig.environment!=='isolated-test'||runnerConfig.testGroupId!==transportConfig?.testGroupId||
  !transportConfig.excludedGroupIds?.includes(runnerConfig.mainGroupId)||!Array.isArray(runnerConfig.roster)||
  runnerConfig.roster.some(p=>!transportConfig.allowedPrivateIds?.includes(Number(p.playerId))))
  throw Error('Mismatched isolated test roster/group configuration');
 const transport=createSharedBotTestTransport(transportConfig);
 const route=createDailyTeaserBotRoute({enabled:enableIntake,runnerConfig:{...runnerConfig,verifyTestMember:transport.verifyTestMember}});
 return Object.freeze({route,preflight:transport.preflight,verifyTestMember:transport.verifyTestMember,sendPrivate:transport.sendPrivate});
}
