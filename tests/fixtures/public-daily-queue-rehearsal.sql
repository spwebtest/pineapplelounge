-- Synthetic data only; transaction rolled back.
begin;
insert into pine_daily_queue_test.rounds(round_id,revision,chat_id,topic_id,starts,ends,start_body,answer,variants,hint_times,hints)
select id,1,-123,806,t-10000,t+60000,'Synthetic question','clock',array['watch'],array[t-5000],array['Synthetic hint']
from (values ('round-a'),('round-b'),('round-c'),('round-host'),('round-late')) v(id) cross join (select pine_daily_queue_test.ms() t) n;
do $$
declare c uuid:='00000000-0000-4000-8000-000000000001';d uuid:='00000000-0000-4000-8000-000000000002';a jsonb;i text;
begin
 if pine_daily_queue_test.tick('round-a',-123,806,1) then raise exception 'disabled accepted';end if;
 update pine_daily_queue_test.rounds set enabled=true,approved=true;
 update pine_daily_queue_test.rounds set reveal_mode='host',suspense=false where round_id='round-host';
 if pine_daily_queue_test.tick('round-a',-999,806,1) or pine_daily_queue_test.tick('round-a',-123,807,1) or pine_daily_queue_test.tick('round-a',-123,806,2) then raise exception 'scope bypass';end if;
 if not pine_daily_queue_test.tick('round-a',-123,806,1) or pine_daily_queue_test.tick('round-a',-123,806,1) then raise exception 'start dedup';end if;
 if pine_daily_queue_test.accept_guess('round-a',-123,806,1,'telegram:1',101,'clock') then raise exception 'guess before delivery';end if;
 a:=pine_daily_queue_test.claim('round-a',-123,806,1,c);i:=a->>'id';
 if a->>'kind' is distinct from 'start' or a->>'body' is distinct from 'Synthetic question' or pine_daily_queue_test.claim('round-a',-123,806,1,d) is not null then raise exception 'start claim';end if;
 if not pine_daily_queue_test.ready('round-a',-123,806,1,i,c) or pine_daily_queue_test.ready('round-a',-123,806,1,i,d) then raise exception 'claim guard';end if;
 if not pine_daily_queue_test.finish('round-a',-123,806,1,i,c,'sent') then raise exception 'start finish';end if;
 if not pine_daily_queue_test.accept_guess('round-a',-123,806,1,'telegram:1',101,'clock') or pine_daily_queue_test.accept_guess('round-a',-123,806,1,'telegram:1',101,'clock') then raise exception 'guess dedup';end if;
 if not pine_daily_queue_test.accept_guess('round-a',-123,806,1,'telegram:2',101,'watch') or not pine_daily_queue_test.accept_guess('round-a',-123,806,1,'telegram:3',102,'wrong') then raise exception 'guess collection';end if;
 if not pine_daily_queue_test.tick('round-a',-123,806,1) then raise exception 'notice enqueue';end if;
 a:=pine_daily_queue_test.claim('round-a',-123,806,1,c);i:=a->>'id';
 if a->>'kind' is distinct from 'notice' or a->>'body' not like '%Someone has got it right%' or a->>'body' like '%clock%' then raise exception 'notice leaked answer or missing';end if;
 if not pine_daily_queue_test.finish('round-a',-123,806,1,i,c,'sent') then raise exception 'notice finish';end if;
 if not pine_daily_queue_test.tick('round-a',-123,806,1) then raise exception 'hint enqueue';end if;
 a:=pine_daily_queue_test.claim('round-a',-123,806,1,c);i:=a->>'id';
 if a->>'kind' is distinct from 'hint-1' or a->>'body' is distinct from 'Synthetic hint' then raise exception 'hint order';end if;
 if not pine_daily_queue_test.finish('round-a',-123,806,1,i,c,'sent') or pine_daily_queue_test.tick('round-a',-123,806,1) then raise exception 'early reveal or hint finish';end if;
 update pine_daily_queue_test.rounds set ends=pine_daily_queue_test.ms()-1 where round_id='round-a';
 if pine_daily_queue_test.accept_guess('round-a',-123,806,1,'telegram:4',103,'clock') then raise exception 'late guess';end if;
 if not pine_daily_queue_test.tick('round-a',-123,806,1) or not pine_daily_queue_test.tick('round-a',-123,806,1) then raise exception 'close/reveal';end if;
 a:=pine_daily_queue_test.claim('round-a',-123,806,1,c);i:=a->>'id';
 if a->>'kind' is distinct from 'reveal' or a->>'body' not like '%Correct players: 1' then raise exception 'reveal distinct correct count';end if;
 if not pine_daily_queue_test.finish('round-a',-123,806,1,i,c,'sent') or pine_daily_queue_test.tick('round-a',-123,806,1) then raise exception 'reveal finish';end if;
 perform pine_daily_queue_test.tick('round-b',-123,806,1);
 a:=pine_daily_queue_test.claim('round-b',-123,806,1,c);
 if not pine_daily_queue_test.finish('round-b',-123,806,1,a->>'id',c,'uncertain') or pine_daily_queue_test.claim('round-b',-123,806,1,d) is not null or pine_daily_queue_test.accept_guess('round-b',-123,806,1,'telegram:5',101,'clock') then raise exception 'uncertain reopened';end if;
 perform pine_daily_queue_test.tick('round-c',-123,806,1);
 a:=pine_daily_queue_test.claim('round-c',-123,806,1,c);
 update pine_daily_queue_test.actions set lease=pine_daily_queue_test.ms()-1 where round_id='round-c';
 a:=pine_daily_queue_test.claim('round-c',-123,806,1,d);
 if a is not null then raise exception 'expired lease retried';end if;
 if not (select held from pine_daily_queue_test.rounds where round_id='round-c') then raise exception 'expired lease not held';end if;
 -- Manual mode: early reveal refused, closed round waits for explicit owner request.
 if pine_daily_queue_test.request_reveal('round-host',-123,806,1) then raise exception 'early host reveal';end if;
 perform pine_daily_queue_test.tick('round-host',-123,806,1);
 a:=pine_daily_queue_test.claim('round-host',-123,806,1,c);
 perform pine_daily_queue_test.finish('round-host',-123,806,1,a->>'id',c,'sent');
 perform pine_daily_queue_test.accept_guess('round-host',-123,806,1,'telegram:6',104,'clock');
 perform pine_daily_queue_test.tick('round-host',-123,806,1);
 a:=pine_daily_queue_test.claim('round-host',-123,806,1,c);
 if a->>'kind' is distinct from 'hint-1' then raise exception 'disabled suspense emitted';end if;
 perform pine_daily_queue_test.finish('round-host',-123,806,1,a->>'id',c,'sent');
 update pine_daily_queue_test.rounds set ends=pine_daily_queue_test.ms()-1 where round_id='round-host';
 perform pine_daily_queue_test.tick('round-host',-123,806,1);
 if pine_daily_queue_test.tick('round-host',-123,806,1) then raise exception 'automatic manual reveal';end if;
 if not pine_daily_queue_test.request_reveal('round-host',-123,806,1) then raise exception 'manual reveal rejected';end if;
 if pine_daily_queue_test.request_reveal('round-host',-123,806,1) then raise exception 'duplicate manual reveal request';end if;
 perform pine_daily_queue_test.tick('round-host',-123,806,1);
 a:=pine_daily_queue_test.claim('round-host',-123,806,1,c);
 if a->>'kind' is distinct from 'reveal' then raise exception 'manual reveal missing';end if;
 perform pine_daily_queue_test.finish('round-host',-123,806,1,a->>'id',c,'sent');
 -- A queued (never claimed) start expires without becoming an uncertain send.
 perform pine_daily_queue_test.tick('round-late',-123,806,1);
 update pine_daily_queue_test.rounds set ends=pine_daily_queue_test.ms()-1 where round_id='round-late';
 a:=pine_daily_queue_test.claim('round-late',-123,806,1,c);
 if a is not null then raise exception 'expired start claimed';end if;
 if not exists(select 1 from pine_daily_queue_test.rounds where round_id='round-late' and phase='cancelled' and not held) then raise exception 'expired start not cancelled';end if;
 if has_function_privilege('pine_teaser_worker','pine_daily_queue_test.request_reveal(text,bigint,bigint,integer)','EXECUTE') then raise exception 'worker can request host reveal';end if;
 if has_schema_privilege('anon','pine_daily_queue_test','USAGE') or has_table_privilege('pine_teaser_worker','pine_daily_queue_test.rounds','SELECT') or has_function_privilege('authenticated','pine_daily_queue_test.tick(text,bigint,bigint,integer)','EXECUTE') or not has_function_privilege('pine_teaser_worker','pine_daily_queue_test.tick(text,bigint,bigint,integer)','EXECUTE') then raise exception 'privilege boundary';end if;
end $$;
select 'PASS public daily queue: ordered delivery, scoped guesses, distinct results, uncertainty and privileges' as result;
rollback;
