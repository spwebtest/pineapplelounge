-- GAMES TEST project. Reuse the same private Test destination, proof and
-- overlap exclusions as the Quickie clock. No existing schedule is changed.
do $guard$
declare
 original text; checks text; check_at integer;
begin
 select prosrc into strict original from pg_proc where oid='pine_quickie_slot.available(text)'::regprocedure;
 check_at:=strpos(original,'return not exists(');
 if check_at=0 or original not like '%until_ms bigint:=t+300000;%'
   or original not like '%pine_lock_in_test.rounds%' or original not like '%pine_daily_queue_test.rounds%'
   or original not like '%pine_hot_cold_test.rounds%' or original not like '%pine_public_topic_test.rounds%'
   or position('chat_id=' in original)=0 or position('topic_id=' in original)=0 then
   raise exception 'Review the Test slot guard before deployment';
 end if;
 checks:=substr(original,check_at);
 execute format($define$
  create function pine_quickie_slot.mixed_available(proof text, horizon integer)
  returns boolean language plpgsql security definer set search_path='' as $body$
  declare t bigint:=pine_daily_queue_test.ms(); until_ms bigint;
  begin
   -- Use the existing credential check and five minute safety buffer.
   if horizon is null or horizon not between 1 and 65000 then return false; end if;
   if pine_quickie_slot.available(proof) is distinct from true then return false; end if;
   if not exists(select from cron.job where jobname='pine-lock-in-scheduled-test' and username='postgres' and active)
    then return false;end if;
   until_ms:=t+1000::bigint*horizon;
   %s
  $body$
 $define$,checks);
end $guard$;
create function public.pine_mixed_slot_v1(proof text,horizon integer)
returns boolean language sql security invoker set search_path='' as $api$
 select pine_quickie_slot.mixed_available(proof,horizon)
$api$;
revoke all on function pine_quickie_slot.mixed_available(text,integer),
 public.pine_mixed_slot_v1(text,integer) from public,anon,authenticated,service_role;
grant execute on function pine_quickie_slot.mixed_available(text,integer),
 public.pine_mixed_slot_v1(text,integer) to anon;
