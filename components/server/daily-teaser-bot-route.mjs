/** Shared-bot isolated routing composition; never alters existing webhook or bot.
 * The runner's store must atomically persist the accepted event and private reply intent.
 * No reply is returned to the existing workflow; no send is performed here. */
import {createSharedBotGameRouter} from './shared-bot-game-router.mjs';
import {createDailyTeaserRunner} from './daily-teaser-runner.mjs';
export function createDailyTeaserBotRoute({enabled=false,runnerConfig}={}){
 if(typeof enabled!=='boolean')throw Error('Invalid feature switch');
 if(!enabled)return createSharedBotGameRouter();
 const runner=createDailyTeaserRunner(runnerConfig);
 const {environment,testGroupId,mainGroupId,verifyTestMember}=runnerConfig;
 return createSharedBotGameRouter({enabled,environment,testGroupId,excludedGroupIds:[mainGroupId],verifyTestMember,
  intake:async(update,verification)=>{
   const result=await runner.intake(update,verification);
   return result.reply??null;
  }});
}
