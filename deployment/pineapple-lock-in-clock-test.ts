import {createScheduledLockBot} from './lock-in-scheduled-bot.mjs';
const credentials={ingressNonce:'__INGRESS_NONCE__',workerNonce:'__WORKER_NONCE__',operatorDigest:'__CLOCK_DIGEST__'};
const bot=createScheduledLockBot({credentials,projectUrl:Deno.env.get('SUPABASE_URL'),token:Deno.env.get('TELEGRAM_BOT_TOKEN'),mediaKey:Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')});
Deno.serve(bot.clock);
