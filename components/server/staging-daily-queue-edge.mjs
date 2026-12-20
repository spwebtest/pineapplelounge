/** Test-project deployment entrypoint factory. The operator supplies immutable
 * round metadata and proof DIGESTS; the restricted TLS credentials stay in env.
 * Existing health endpoint and its own enable flag are never affected.
 */
import {createDailyQueueRelay} from './daily-queue-relay.mjs';
import {createStagingDailyQueuePostgres} from './staging-daily-queue-postgres.mjs';
const projectRef='iiykbpyfgqnzuhapvubp';
const deny=()=>new Response('{"ok":false}',{status:404,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
export function createStagingDailyQueueEdge({getEnv,postgresFactory,config,now=Date.now}={}){
 if(typeof getEnv!=='function'||typeof postgresFactory!=='function'||typeof now!=='function'||!config||config.scope?.topicId!==806)throw Error('Explicit stage relay deployment required');
 const {scope,excludedChatIds,until,ingressDigest,workerDigest}=config;
 const key=Object.freeze({...scope}),excluded=Object.freeze([...excludedChatIds]);
 const active=()=>getEnv('SUPABASE_URL')==='https://'+projectRef+'.supabase.co'&&getEnv('PINE_DAILY_QUEUE_RELAY_ENABLED')==='true'&&now()<until;
 const relay=createDailyQueueRelay({environment:'isolated-test',enabled:true,scope:key,excludedChatIds:excluded,until,ingressDigest,workerDigest,now,
  connect:async()=>{
   if(!active())throw Error('Stage relay disabled');
   return createStagingDailyQueuePostgres({environment:'isolated-test',projectRef,scope:key,excludedChatIds:excluded,postgresFactory,password:getEnv('PINE_TEASER_STAGE_DB_PASSWORD'),ca:getEnv('PINE_TEASER_STAGE_DB_CA')});
  }});
 return async req=>{if(!active())return deny();return relay(req)};
}
