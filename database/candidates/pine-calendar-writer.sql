-- Disposable rehearsal after pine-daily-calendar.sql. No credential or login provisioned.
begin;
create role pine_calendar_test_writer nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls connection limit 2;
grant usage on schema pine_daily_queue_test to pine_calendar_test_writer;
create function pine_daily_queue_test.save_test_calendar(batch jsonb)
returns jsonb language sql security definer set search_path=pg_catalog as $$
 select pine_daily_queue_test.materialize_calendar(batch,-1003721235759::bigint,806::bigint)
$$;
revoke all on function pine_daily_queue_test.save_test_calendar(jsonb)
 from public,anon,authenticated,service_role,pine_teaser_worker;
grant execute on function pine_daily_queue_test.save_test_calendar(jsonb) to pine_calendar_test_writer;
commit;
