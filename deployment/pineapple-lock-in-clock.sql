-- Isolated Games Test database only, with pg_cron, pg_net and the matching
-- one-purpose Vault credential. An empty schedule generates no HTTP traffic.
select cron.schedule('pine-lock-in-scheduled-test','* * * * *',$job$
do $run$
declare
 t bigint:=floor(extract(epoch from clock_timestamp())*1000)::bigint;
 rid bigint;
begin
 if not exists(
   select from pine_lock_in_test.rounds r
   where enabled and chat_id=-1003721235759 and topic_id=806 and phase in ('draft','open','closed')
    and opens_at<=t and t<until_at
    and (t>=opens_at+published::bigint*step_ms or exists(
     select from pine_lock_in_test.outbox o where o.round_id=r.round_id and o.state in ('queued','inflight')))
 ) then return; end if;
 select net.http_post(
   url:='https://gbmsovbnvokdqxvihyek.supabase.co/functions/v1/pineapple-lock-in-clock-test',
   headers:=jsonb_build_object('Content-Type','application/json','x-pine-lock-clock',decrypted_secret),
   body:='{}'::jsonb,timeout_milliseconds:=45000
 ) into rid from vault.decrypted_secrets where name='pine_lock_in_schedule_clock_v1';
 if rid is null then raise exception 'Missing game clock credential'; end if;
end $run$;
$job$);
