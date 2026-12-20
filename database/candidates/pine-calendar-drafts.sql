-- Dedicated owner UI connection. Provision login separately in the isolated project.
-- The existing activation writer remains NOLOGIN. Browser/API roles have no access.
begin;
create role pine_calendar_draft_login nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls connection limit 2;
grant usage on schema pine_daily_queue_test to pine_calendar_draft_login;

create function pine_daily_queue_test.save_disabled_week(batch jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
begin
 if jsonb_typeof(batch) is distinct from 'array' or jsonb_array_length(batch) not between 1 and 7
  or exists(select from jsonb_array_elements(batch) j where j->'enabled' is distinct from 'false'::jsonb
   or j->>'reveal_mode' is distinct from 'scheduled') then raise exception 'Invalid disabled plan';end if;
 perform pg_advisory_xact_lock(806,20261220);
 if exists(select from pine_daily_queue_test.rounds r join jsonb_array_elements(batch) j
   on r.round_id=j->>'round_id' where r.enabled for update of r)
 then raise exception 'Active round protected';end if;
 return pine_daily_queue_test.materialize_calendar(batch,-1003721235759,806);
end $$;

create function pine_daily_queue_test.owner_dates()
returns jsonb language sql security definer set search_path=pg_catalog as $$
 select coalesce(jsonb_agg(jsonb_build_object('date',substr(round_id,7),'revision',revision,
  'locked',enabled or held or phase<>'draft' or starts<=pine_daily_queue_test.ms(),
  'releaseAt',starts,'closeAt',ends) order by starts),'[]'::jsonb)
 from pine_daily_queue_test.rounds where chat_id=-1003721235759 and topic_id=806
 and round_id ~ '^daily-[0-9]{4}-[0-9]{2}-[0-9]{2}$'
 and ends>=pine_daily_queue_test.ms()-86400000 and starts<=pine_daily_queue_test.ms()+2764800000
$$;
revoke all on function pine_daily_queue_test.save_disabled_week(jsonb), pine_daily_queue_test.owner_dates()
 from public,anon,authenticated,service_role,pine_teaser_worker,pine_calendar_test_writer;
grant execute on function pine_daily_queue_test.save_disabled_week(jsonb), pine_daily_queue_test.owner_dates()
 to pine_calendar_draft_login;
commit;
