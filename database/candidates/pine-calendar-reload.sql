-- Private worker read model, after pine-daily-calendar.sql. No player or content fields.
begin;
create function pine_daily_queue_test.calendar_windows(p_chat bigint,p_topic bigint)
returns jsonb language sql security definer set search_path=pg_catalog as $$
 with clock as materialized (select pine_daily_queue_test.ms() as t),
 windows as (
  select r.round_id,r.revision,r.starts,r.ends
  from pine_daily_queue_test.rounds r cross join clock c
  where p_chat=-1003721235759 and p_topic=806 and r.chat_id=p_chat and r.topic_id=p_topic
   and r.round_id ~ '^daily-[0-9]{4}-[0-9]{2}-[0-9]{2}$'
   and r.enabled and r.approved and not r.held and r.phase not in ('cancelled','revealed')
   and (r.ends+3600000>c.t or r.phase='open' or exists(
    select 1 from pine_daily_queue_test.actions a where a.round_id=r.round_id and a.status in ('queued','inflight')))
  order by r.starts,r.round_id limit 36
 )
 select coalesce(jsonb_agg(jsonb_build_object('roundId',round_id,'revision',revision,
  'releaseAt',starts,'closeAt',ends,'enabled',true) order by starts,round_id),'[]'::jsonb) from windows
$$;
revoke all on function pine_daily_queue_test.calendar_windows(bigint,bigint)
 from public,anon,authenticated,service_role,pine_calendar_test_writer;
grant execute on function pine_daily_queue_test.calendar_windows(bigint,bigint) to pine_teaser_worker;
commit;
