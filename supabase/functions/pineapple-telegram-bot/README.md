# Main Chat in the Telegram test group

The existing Supabase webhook contains private routing and game credentials. Its deployed entry point stays on the server. For future releases, start with the current full function bundle and retain its webhook verification and other handlers.

The bundle includes copies of `bot-chat-test.mjs`, `bot-personality.mjs`, `personality-voices.mjs`, `pineapple-patter.mjs` and `pineapple-conversation.mjs` from the repository root. Refresh these together after changing the reply logic. Library edits and test settings take effect through the existing owner API without redeploying.

After webhook verification and the welcome handler, before private game handling, the integration uses the following imports and call.

```ts
import {routeTestChat,chatRpc,memberGuide} from './bot-chat-test.mjs';
import {rooms} from './main-chat.mjs';

const chatStore=()=>chatRpc((key:string)=>Deno.env.get(key));
if(await routeTestChat(u,{verified:!admin,room:rooms.test,botId:Number(token.split(':')[0]),secret,store:chatStore,api,env:(name:string)=>Deno.env.get(name)}))return new Response('OK');
```

The existing test-group command handler uses `memberGuide(cmd,status)` for `/help`, `/commands` and `/topics` and adds buttons for Topics and Commands to the main menu. It reads `status` with `await chatStore()('status')` and can render with unknown status during an outage. Keep the existing FAQ button scoped to the enabled Games topic. Ignore commands addressed to a different bot.

The worker reads the saved settings and claims each reply before a Telegram send. It stores a rotating keyed digest of the sender, the update number, timestamp and a short reply category for throttling and follow-ups. The cleanup job runs every ten minutes and removes records older than ten minutes. No message text or names go to that table. Pause all also switches off test chat. Re-enable it through Personality Studio.

Run `node --test bot-chat-test.test.mjs bot-personality.test.mjs bot-overview-rollout.test.mjs` from the repository root. Browser fixtures in `scripts/personality-studio-test.cjs` and `scripts/bot-overview-test.cjs` simulate owner sessions without posting to Telegram.

## Conversation in Test Main Chat

The bot responds only to a direct reply or a Telegram mention. The website practice chat uses the built-in voice and never calls a model. The test worker uses the last topic and reply number for up to ten minutes within the current hour. It can change a joke, explain it or follow a change of topic. The per-sender delay is 1.5 seconds. The group limit remains ten replies per minute.

The optional AI trial starts off. Use only with testers who have opted in to sending their addressed text to OpenAI. Set a dedicated `PINEAPPLE_CHAT_OPENAI_KEY`, a comma-separated `PINEAPPLE_CHAT_TESTERS` list of those Telegram user IDs and `PINEAPPLE_CHAT_AI` set to `enabled` in server secrets. Never put those values in site code. An operator must also allocate a finite allowance in `pine_bot_hub.test_chat.ai_remaining` (zero by default, up to 100). Each reservation consumes one request even on failure. Setting it to zero prevents further reservations. The chat switch can pause all replies.

Only the current addressed text and, on a direct reply, the last verified AI answer to that same tester may enter the model input. The worker uses a keyed digest of the answer to check this without retaining the words. A filter skips common sensitive topics and personal details, but free text can still contain identifying details. No Telegram profile fields or group history go to the model. The Responses API uses `store: false` and provider abuse monitoring can still apply. Custom lines, commands and moderation replies stay local. Failed model calls use a built-in reply if settings still permit it.

Run `node --test bot-chat-test.test.mjs bot-personality.test.mjs pineapple-patter.test.mjs pineapple-conversation.test.mjs` for mock coverage. The tests never call Telegram or OpenAI.

## Custom commands

The server also bundles `bot-custom-commands.mjs`, `bot-command-kit.mjs` and a private `command-rooms.mjs` mapping. Keep the deployed mapping on the server. The private module exports `commandRooms` with separate test and live chat IDs and topic IDs. The live entry only maps Main Chat, the general topic. This mapping is exclusively for manual slash commands. It does not unlock any other feature.

Import `routeCommand`, `commandStore` and `listCommands` from the custom commands module and `commandRooms` from the private module. After the welcome handler and before chat replies, keep the following integration.

```ts
const customStore=()=>commandStore((key:string)=>Deno.env.get(key));
if(await routeCommand(u,{verified:!admin,rooms:commandRooms,api,token,store:customStore}))return new Response('OK');
```

The existing Test help handler appends `await listCommands(m,commandRooms,customStore)` for /commands and /help. A live member list is available only in Main Chat when it contains at least one enabled member entry. Admin-only commands check membership through Telegram and stay out of the member list. Their replies are visible in the topic.

A saved command is a fixed reply with an optional link button and one optional image or MP4. Uploads stay in the private command-media bucket. A command can be copied between groups, so deleting a command does not delete the uploaded file. Settings for the copy are independent. Check command routing with `node --test bot-custom-commands.test.mjs` and the editor with `node scripts/bot-commands-test.cjs`.


## Release Centre

Owners can open `bot-release.html` from Bot Hub to check service health, review each feature in Test and Live and manage backups. A review never changes delivery. The game clock also controls game announcements. Where there is no Live route the feature remains Test only.

The private Telegram entry point imports `allowTestMenu` from `bot-custom-commands.mjs`. For the verified Test group only, call it with the normalised command and command store after the callback acknowledgement and Close branch, before menu dispatch. Return OK without sending when the check returns false. The service-only worker reads the menu switch. An unavailable switch suppresses built-in menus. Other messages and independent handlers do not require a menu lookup.

Apply the health and recovery migrations before deploying `pineapple-health-check` and updating the webhook. The health handler verifies the owner via the site RPC before checking Telegram. It makes no sends. Keep webhook credentials, group routes and tokens outside this repository.

Daily snapshots run at 03:00 UTC. Site recovery previews differences and takes an additional safety copy before changing selected records. It preserves newer additions and does not replay deliveries. Backups cover site content and settings, with references to media. They exclude media files, the separate game service, messages, members, votes and delivery history. Local owner tasks and guide progress have a separate per-device export.

The browser tests use synthetic data and intercept network requests. Run the checks in `bot-release-check.yml` to exercise narrow and wide screens, denied access, pause controls and stale restores.
