-- Operator check for an EMPTY isolated test queue. All fixture writes roll back.
do $proof$
declare
 batch jsonb; receipt jsonb; rows jsonb;
begin
 if exists(select 1 from pine_daily_queue_test.rounds) then raise exception 'Queue not empty';end if;
 begin
 with dates as (select (now() at time zone 'Europe/London')::date + i as d from generate_series(1,7) i)
 select jsonb_agg(jsonb_build_object(
 'round_id','daily-'||to_char(d,'YYYY-MM-DD'),'revision',1,'chat_id',-1003721235759,'topic_id',806,'enabled',false,'approved',true,
 'starts',(extract(epoch from ((d+time '07:00') at time zone 'Europe/London'))*1000)::bigint,
 'ends',(extract(epoch from ((d+time '18:00') at time zone 'Europe/London'))*1000)::bigint,
 'start_body','Synthetic fixture','answer','synthetic','variants','[]'::jsonb,'hints','[]'::jsonb,'hint_times','[]'::jsonb,
 'reveal_mode','scheduled','suspense',true)) into batch from dates;
 receipt:=pine_daily_queue_test.save_disabled_week(batch);
 if receipt->>'inserted' is distinct from '7' then raise exception 'Insert failed';end if;
 receipt:=pine_daily_queue_test.save_disabled_week(batch);
 if receipt->>'unchanged' is distinct from '7' then raise exception 'Duplicate failed';end if;
 rows:=pine_daily_queue_test.calendar_windows(-1003721235759,806);
 if rows is distinct from '[]'::jsonb or pine_daily_queue_test.next_calendar_wake(-1003721235759,806) is not null then raise exception 'Disabled windows visible';end if;
 raise exception using errcode='PT701', message='rollback synthetic fixtures';
 exception when sqlstate 'PT701' then null;
 end;
 if exists(select 1 from pine_daily_queue_test.rounds) then raise exception 'rollback failed';end if;
end $proof$;
select 'seven isolated owner drafts, retry and rollback passed' as result;
