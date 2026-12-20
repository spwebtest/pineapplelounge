// Insert only inside the authenticated Telegram webhook after checking its
// secret, before the existing daily and location game routes.
import {createScheduledLockBot} from './lock-in-scheduled-bot.mjs';
export async function lockInWebhook(u,token,api){
 if(u.message?.chat?.type!=='private')return false;
 const privateGame=createScheduledLockBot({credentials:{ingressNonce:'__INGRESS_NONCE__'},token,projectUrl:Deno.env.get('SUPABASE_URL')});
 return privateGame.route(u,{verifiedWebhook:true,api});
}
