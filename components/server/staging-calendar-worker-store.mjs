// Reuse one restricted pool per worker, even when servicing several rounds.
// Only scope keys from the trusted runner may reach this server-side interface.
import {createStagingDailyQueuePostgres} from './staging-daily-queue-postgres.mjs';
const destination={testChatId:-1003721235759,topicId:806};
export function createStagingCalendarWorkerStore({postgresFactory,excludedChatIds,...options}={}){
 if(typeof postgresFactory!=='function'||!Array.isArray(excludedChatIds))throw Error('Worker configuration required');
 const exclusions=Object.freeze([...excludedChatIds]);
 let pool,closed=false;
 const scoped=scope=>createStagingDailyQueuePostgres({...options,excludedChatIds:exclusions,scope,
  postgresFactory:settings=>pool??=postgresFactory(settings)});
 // Validate deployment config before accepting any operations. Postgres.js connects lazily.
 const owner=scoped({...destination,roundId:'calendar-config',revision:1});
 async function invoke(op,p){
  if(closed||p?.testChatId!==destination.testChatId||p.topicId!==destination.topicId||
   typeof p.roundId!=='string'||!/^daily-\d{4}-\d{2}-\d{2}$/.test(p.roundId))throw Error('Invalid calendar worker scope');
  const scope={...destination,roundId:p.roundId,revision:p.revision};
  return scoped(scope).store[op](p);
 }
 const store=Object.freeze(Object.fromEntries(['accept','tickDue','claim','ready','finish'].map(op=>[op,p=>invoke(op,p)])));
 return Object.freeze({store,async close(){closed=true;await owner.close();}});
}
