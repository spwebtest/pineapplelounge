-- Run as schema owner after the isolated Lock In scheduler migration.
-- Only this transaction sees these synthetic schedules. Never call a clock or Telegram.
begin;
do $$
declare
 games constant text[]:=array['lock-in-movie','lock-in-scotty','lock-in-celebrity',
  'lock-in-mystery-monday','lock-in-mystery-member','lock-in-song','lock-in-custom'];
 intervals constant integer[]:=array[60,1,2,5,10,15,30];
 words constant text[]:=array['Fixture clue one','Fixture clue two','Fixture clue three',
  'Fixture clue four','Fixture clue five','Fixture clue six'];
 minute_now bigint:=floor(extract(epoch from clock_timestamp())/60)::bigint*60000;
 initial bigint:=minute_now+42::bigint*86400000;
 start_at bigint:=initial;
 stop_at bigint;
 ids text[]:='{}';
 rid text;
 item jsonb;
 rec record;
 rejected boolean;
begin
 -- The owner manages the schedule, the worker plays it, and neither reads raw answers.
 if not has_schema_privilege('pine_lock_owner_login','pine_lock_in_test','usage')
  or not has_schema_privilege('pine_teaser_worker','pine_lock_in_test','usage')
  or exists(select from pg_class t where t.relnamespace='pine_lock_in_test'::regnamespace
      and t.relkind in ('r','p','v','m') and (
       has_table_privilege('pine_lock_owner_login',t.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
       or has_table_privilege('pine_teaser_worker',t.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')))
  or exists(select from pg_proc p where p.pronamespace='pine_lock_in_test'::regnamespace and (
       has_function_privilege('pine_lock_owner_login',p.oid,'EXECUTE')
         <> (p.proname in ('owner_schedule','owner_cancel','owner_list'))
       or has_function_privilege('pine_teaser_worker',p.oid,'EXECUTE')
         <> (p.proname in ('active_round','tick','claim_next','ready_send','finish_send','submit'))
       or has_function_privilege('anon',p.oid,'EXECUTE')
       or has_function_privilege('authenticated',p.oid,'EXECUTE')
       or has_function_privilege('service_role',p.oid,'EXECUTE'))) then
  raise exception 'Lock In scheduler privileges do not match owner, worker and public boundaries';
 end if;

 -- Exercise every game and interval. Each starts exactly after the previous delivery buffer.
 for i in 1..cardinality(games) loop
  stop_at:=start_at+6::bigint*intervals[i]*60000;
  rid:=pine_lock_in_test.owner_schedule(games[i],start_at,intervals[i],words,
    'Fixture Secret',array['alternate fixture']);
  if rid is null or rid=any(ids) or not exists(
    select from pine_lock_in_test.rounds r where r.round_id=rid and r.game=games[i]
      and r.chat_id=-1003721235759 and r.topic_id=806 and r.enabled and r.phase='draft'
      and r.opens_at=start_at and r.step_ms=intervals[i]*60000
      and r.closes_at=stop_at and r.until_at=stop_at+300000 and r.published=0
      and r.clues=words and 'fixture secret'=any(r.variants)
      and 'alternate fixture'=any(r.variants)) then
   raise exception 'Incorrect stored scope, content or timing for %',games[i];
  end if;
  ids:=array_append(ids,rid);
  select x into strict item from jsonb_array_elements(pine_lock_in_test.owner_list()) as rows(x)
   where x->>'roundId'=rid;
  if item is distinct from jsonb_build_object('roundId',rid,'game',games[i],'opensAt',start_at,
    'closesAt',stop_at,'minutes',intervals[i],'phase','draft','published',0) then
   raise exception 'Schedule listing lacks required fields or exposes private data for %',games[i];
  end if;
  start_at:=stop_at+300000;
 end loop;
 if pine_lock_in_test.active_round() is not null then
  raise exception 'Worker received a future schedule';
 end if;

 -- Include starts both before and after the existing window, and in the last buffer minute.
 for rec in select * from (values
   ('duplicate',games[1],initial,60,words),
   ('earlier window ends inside',games[2],initial-60000,1,words),
   ('later window starts inside',games[2],initial+60000,1,words),
   ('reveal delivery buffer',games[2],start_at-60000,1,words),
   ('unsupported game','lock-in-invalid',start_at,1,words),
   ('unsupported interval',games[1],start_at,3,words),
   ('off-minute start',games[1],start_at+1,1,words),
   ('too soon',games[1],minute_now+60000,1,words),
   ('too late',games[1],minute_now+91::bigint*86400000,1,words),
   ('incomplete clues',games[1],start_at,1,words[1:5])
  ) as inputs(label,game,start_ms,minutes,clues)
 loop
  rejected:=false;
  begin
   perform pine_lock_in_test.owner_schedule(rec.game,rec.start_ms,rec.minutes,rec.clues,
     'Fixture Secret',array['alternate fixture']);
  exception when others then
   rejected:=true;
  end;
  if not rejected then raise exception 'Scheduling unexpectedly accepted %',rec.label; end if;
 end loop;

 -- A cancellation releases exactly that slot. An old cancellation cannot affect its replacement.
 if pine_lock_in_test.owner_cancel(ids[2]) is distinct from true then raise exception 'Future cancel failed'; end if;
 if pine_lock_in_test.owner_cancel(ids[2]) is distinct from false then raise exception 'Duplicate cancel succeeded'; end if;
 select x into strict item from jsonb_array_elements(pine_lock_in_test.owner_list()) as rows(x)
  where x->>'roundId'=ids[2];
 if item->>'phase' is distinct from 'cancelled' then raise exception 'Cancellation absent from list'; end if;
 rid:=pine_lock_in_test.owner_schedule(games[2],initial+365::bigint*60000,1,words,
   'New fixture',array[]::text[]);
 if rid is null or rid=any(ids) then raise exception 'Cancelled slot could not be reused safely'; end if;

 -- Move the first fixture into the current hour without making any external requests.
 start_at:=minute_now-60000;
 stop_at:=start_at+360::bigint*60000;
 update pine_lock_in_test.rounds set opens_at=start_at,closes_at=stop_at,until_at=stop_at+300000
  where round_id=ids[1];
 if pine_lock_in_test.owner_cancel(ids[1]) is distinct from false then raise exception 'Cancelled after start'; end if;
 if pine_lock_in_test.active_round() is distinct from jsonb_build_object(
   'roundId',ids[1],'game',games[1],'opensAt',start_at,'closesAt',stop_at,
   'stepMs',3600000,'until',stop_at+300000) then
  raise exception 'Worker schedule lookup exposed unexpected data or missed active game';
 end if;
 update pine_lock_in_test.rounds set phase='held' where round_id=ids[1];
 if pine_lock_in_test.active_round() is not null then raise exception 'Held game still dispatched'; end if;
 if exists(select from pine_lock_in_test.outbox where round_id=any(ids) or round_id=rid) then
  raise exception 'Planning unexpectedly enqueued content';
 end if;
end $$;
select 'PASS seven Lock In games, owner and worker permissions, redacted schedule, overlap and timing checks, cancellation and active lookup' as result;
rollback;
