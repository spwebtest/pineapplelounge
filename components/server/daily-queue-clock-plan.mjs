/** Operator-only plan for a disposable, minute-by-minute test scheduler.
 * No secret value, database connection, scheduler execution or Telegram API.
 * This is NOT the daily recurring production schedule or a browser API.
 */
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const endpoint='https://gbmsovbnvokdqxvihyek.supabase.co/functions/v1/pineapple-daily-queue-clock-test';
export function buildDailyQueueClockPlan({environment,trialTag,vaultId,releaseAt,closeAt,until,now=Date.now()}={}){
 if(environment!=='isolated-test'||typeof trialTag!=='string'||!/^[a-f0-9]{12}$/.test(trialTag)||typeof vaultId!=='string'||!uuid.test(vaultId)||
 ![releaseAt,closeAt,until,now].every(Number.isSafeInteger)||releaseAt<0||releaseAt>=closeAt||closeAt>=until||now>=until||until-releaseAt>86400000||until-closeAt>3600000)throw Error('Explicit expiring test clock required');
 const jobName='pineapple-daily-queue-clock-'+trialTag,vaultName='pineapple_daily_queue_clock_'+trialTag;
 // Integers, UUID and bounded hex tags only; no user-provided SQL or URL.
 const scope="id='"+vaultId+"' and name='"+vaultName+"'";
 const command=`do $pine_clock$ begin
 if clock_timestamp() >= to_timestamp(${Math.ceil(until/1000)}) then
   perform cron.unschedule('${jobName}');
   delete from vault.secrets where ${scope};
 elsif clock_timestamp() >= to_timestamp(${Math.ceil(releaseAt/1000)}) then
   perform net.http_post(url=>'${endpoint}',headers=>jsonb_build_object('Content-Type','application/json','x-pine-daily-operator-proof',decrypted_secret),body=>'{}'::jsonb,timeout_milliseconds=>25000)
   from vault.decrypted_secrets where ${scope};
 end if;
end $pine_clock$;`;
 return Object.freeze({jobName,vaultName,endpoint,schedule:'* * * * *',command,releaseAt,closeAt,until});
}
