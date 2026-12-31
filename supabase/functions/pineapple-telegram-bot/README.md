# Main Chat in the Telegram test group

The existing Supabase webhook contains private routing and game credentials. Its deployed entry point stays on the server. For future releases, start with the current full function bundle and retain its webhook verification and other handlers.

The bundle includes copies of `bot-chat-test.mjs`, `bot-personality.mjs` and `personality-voices.mjs` from the repository root. Refresh all three together after changing the reply logic. Library edits and test settings take effect through the existing owner API without redeploying.

After webhook verification and the welcome handler, before private game handling, the integration uses the following imports and call.

```ts
import {routeTestChat,chatRpc,memberGuide} from './bot-chat-test.mjs';
import {rooms} from './main-chat.mjs';

const chatStore=()=>chatRpc((key:string)=>Deno.env.get(key));
if(await routeTestChat(u,{verified:!admin,room:rooms.test,botId:Number(token.split(':')[0]),secret,store:chatStore,api}))return new Response('OK');
```

The existing test-group command handler uses `memberGuide(cmd,status)` for `/help`, `/commands` and `/topics` and adds buttons for Topics and Commands to the main menu. It reads `status` with `await chatStore()('status')` and can render with unknown status during an outage. Keep the existing FAQ button scoped to the enabled Games topic. Ignore commands addressed to a different bot.

The worker reads the saved settings and claims each reply before a Telegram send. It stores a rotating keyed digest of the sender, the update number, timestamp and a short reply category for throttling and follow-ups. The cleanup job runs every ten minutes and removes records older than ten minutes. No message text or names go to that table. Pause all also switches off test chat. Re-enable it through Personality Studio.

Run `node --test bot-chat-test.test.mjs bot-personality.test.mjs bot-overview-rollout.test.mjs` from the repository root. Browser fixtures in `scripts/personality-studio-test.cjs` and `scripts/bot-overview-test.cjs` simulate owner sessions without posting to Telegram.
