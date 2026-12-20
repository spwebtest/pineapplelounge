-- Disposable data; no transport, no schedule, no real question.
begin;
do $$
declare a jsonb; b jsonb; upd jsonb; result jsonb;
 chat bigint:=-1003721235759; topic bigint:=806;
 day1 date:=(clock_timestamp() at time zone 'Europe/London')::date+1;
 t bigint; t2 bigint; id1 text; id2 text;
begin
 t:=extract(epoch from ((day1+time '07:00') at time zone 'Europe/London'))::bigint*1000;
 t2:=extract(epoch from ((day1+1+time '07:00') at time zone 'Europe/London'))::bigint*1000;
 id1:='daily-'||day1;id2:='daily-'||(day1+1);
 a:=jsonb_build_object('round_id',id1,'revision',1,'chat_id',chat,'topic_id',topic,'enabled',false,'approved',true,
 'starts',t,'ends',t+36000000,'start_body','Synthetic question','answer','synthetic secret','variants',jsonb_build_array('alternative'),
 'hint_times',jsonb_build_array(t+60000),'hints',jsonb_build_array('Synthetic hint'),'reveal_mode','scheduled','suspense',true);
 b:=a||jsonb_build_object('round_id',id2,'starts',t2,'ends',t2+36000000,'hint_times',jsonb_build_array(t2+60000));
 result:=pine_daily_queue_test.materialize_calendar(jsonb_build_array(b,a),chat,topic);
 if result<>'{"inserted":2,"revised":0,"unchanged":0}'::jsonb then raise exception 'initial insert failed';end if;
 result:=pine_daily_queue_test.materialize_calendar(jsonb_build_array(a,b),chat,topic);
 if result<>'{"inserted":0,"revised":0,"unchanged":2}'::jsonb then raise exception 'retry failed';end if;
 upd:=a||'{"revision":2,"enabled":true}';
 result:=pine_daily_queue_test.materialize_calendar(jsonb_build_array(upd),chat,topic);
 if result<>'{"inserted":0,"revised":1,"unchanged":0}'::jsonb then raise exception 'revision failed';end if;
 result:=pine_daily_queue_test.next_calendar_wake(chat,topic);
 if result is distinct from jsonb_build_object('roundId',id1,'revision',2,'testChatId',chat,'topicId',topic,'dueAt',t)
 then raise exception 'future wake wrong';end if;
 if pine_daily_queue_test.next_calendar_wake(-123,topic) is not null then raise exception 'wake scope leak';end if;
 -- A mixed batch must roll back even the first successful revision if the second fails.
 begin
  perform pine_daily_queue_test.materialize_calendar(jsonb_build_array(upd||'{"revision":3}',b||'{"revision":3}'),chat,topic);
  raise exception 'unexpected success' using errcode='XX000';
 exception when raise_exception then null;end;
 if (select revision from pine_daily_queue_test.rounds where round_id=id1)<>2 then raise exception 'partial write';end if;
 begin
  perform pine_daily_queue_test.materialize_calendar(jsonb_build_array(upd||'{"answer":"changed"}'),chat,topic);
  raise exception 'unexpected success' using errcode='XX000';
 exception when raise_exception then null;end;
 begin
  perform pine_daily_queue_test.materialize_calendar(jsonb_build_array(b),-123,topic);
  raise exception 'unexpected success' using errcode='XX000';
 exception when raise_exception then null;end;
 begin
  perform pine_daily_queue_test.materialize_calendar(jsonb_build_array(b||'{"approved":false}'),chat,topic);
  raise exception 'unexpected success' using errcode='XX000';
 exception when raise_exception then null;end;
 begin
  perform pine_daily_queue_test.materialize_calendar(jsonb_build_array(b,b),chat,topic);
  raise exception 'unexpected success' using errcode='XX000';
 exception when raise_exception then null;end;
 update pine_daily_queue_test.rounds set phase='starting' where round_id=id1;
 begin
  perform pine_daily_queue_test.materialize_calendar(jsonb_build_array(upd||'{"revision":3}'),chat,topic);
  raise exception 'unexpected success' using errcode='XX000';
 exception when raise_exception then null;end;
 if pine_daily_queue_test.current_calendar_round(chat,topic) is not null then raise exception 'future round accepted';end if;
 -- Synthetic clock transition only, bypassing host setup; never sends anything.
 update pine_daily_queue_test.rounds set phase='open',starts=pine_daily_queue_test.ms()-1000,ends=pine_daily_queue_test.ms()+60000,
 hint_times='{}',hints='{}' where round_id=id1;
 result:=pine_daily_queue_test.current_calendar_round(chat,topic);
 if result is distinct from jsonb_build_object('roundId',id1,'revision',2,'testChatId',chat,'topicId',topic) then raise exception 'wrong routing key';end if;
 if pine_daily_queue_test.current_calendar_round(chat,807) is not null then raise exception 'scope leak';end if;
 result:=pine_daily_queue_test.next_calendar_wake(chat,topic);
 if result->>'roundId' is distinct from id1 or (result->>'dueAt')::bigint<=pine_daily_queue_test.ms() then raise exception 'close wake wrong';end if;
 if not pine_daily_queue_test.accept_guess(id1,chat,topic,2,'telegram:999001',101,'synthetic secret') then raise exception 'synthetic correct guess failed';end if;
 result:=pine_daily_queue_test.next_calendar_wake(chat,topic);
 if result->>'roundId' is distinct from id1 or (result->>'dueAt')::bigint>pine_daily_queue_test.ms() then raise exception 'notice not immediately due';end if;
 update pine_daily_queue_test.rounds set enabled=true,phase='open',starts=pine_daily_queue_test.ms()-1000,ends=pine_daily_queue_test.ms()+60000,
 hint_times='{}',hints='{}' where round_id=id2;
 if pine_daily_queue_test.current_calendar_round(chat,topic) is not null then raise exception 'ambiguous route';end if;
 if has_function_privilege('pine_teaser_worker','pine_daily_queue_test.materialize_calendar(jsonb,bigint,bigint)','EXECUTE')
 or has_function_privilege('authenticated','pine_daily_queue_test.current_calendar_round(bigint,bigint)','EXECUTE')
 or has_function_privilege('service_role','pine_daily_queue_test.materialize_calendar(jsonb,bigint,bigint)','EXECUTE')
 or has_function_privilege('authenticated','pine_daily_queue_test.next_calendar_wake(bigint,bigint)','EXECUTE')
 then raise exception 'privilege leak';end if;
end $$;
set local role pine_teaser_worker;
do $$ begin
 if pine_daily_queue_test.current_calendar_round(-1003721235759,806) is not null then raise exception 'ambiguity leak';end if;
 begin
  perform pine_daily_queue_test.materialize_calendar('[]',-1003721235759,806);
  raise exception 'worker wrote calendar';
 exception when insufficient_privilege then null;end;
end $$;
reset role;
select 'PASS atomic calendar, revisions, batch rollback, immutable start, scoped routing and privileges' as result;
rollback;
