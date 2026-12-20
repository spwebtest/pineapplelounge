-- Offline only. Shift fixture windows instead of changing the database clock.
-- All rows, submissions and simulated receipts are rolled back.
begin;
do $$
declare
 id text:='fixture-lock-six';
 chat constant bigint:=-1003721235759;
 topic constant bigint:=806;
 c uuid:=gen_random_uuid();
 other uuid:=gen_random_uuid();
 t bigint:=floor(extract(epoch from clock_timestamp())*1000)::bigint;
 s bigint; n integer; q jsonb; i integer; test_id text;
 words text[]:=array['First clue','Second clue','Third clue','Fourth clue','Fifth clue','Sixth clue'];
begin
 if has_schema_privilege('anon','pine_lock_in_test','usage')
  or has_schema_privilege('authenticated','pine_lock_in_test','usage')
  or has_schema_privilege('service_role','pine_lock_in_test','usage')
  or not has_schema_privilege('pine_teaser_worker','pine_lock_in_test','usage')
  or (select count(*) from pg_catalog.pg_proc p where p.pronamespace='pine_lock_in_test'::regnamespace
      and has_function_privilege('pine_teaser_worker',p.oid,'execute'))<>5
  or exists(select from pg_catalog.pg_proc p where p.pronamespace='pine_lock_in_test'::regnamespace
      and (has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute')
          or has_function_privilege('service_role',p.oid,'execute')))
  or exists(select from pg_catalog.pg_class c1 where c1.relnamespace='pine_lock_in_test'::regnamespace
      and c1.relkind='r' and (not c1.relrowsecurity or
       has_table_privilege('pine_teaser_worker',c1.oid,'select,insert,update,delete,truncate'))) then
  raise exception 'Unexpected test role permissions';
 end if;
 foreach test_id in array array[id,'fixture-lock-hold','fixture-lock-missed','fixture-lock-expire','fixture-lock-cap'] loop
  insert into pine_lock_in_test.rounds(round_id,chat_id,topic_id,opens_at,step_ms,closes_at,until_at,clues,answer,variants)
  values(test_id,chat,topic,t-10000,60000,t+350000,t+650000,words,'Fixture answer',array['fixture answer','alt']);
 end loop;
 if pine_lock_in_test.tick(id,chat,topic)
   or pine_lock_in_test.submit(id,chat,topic,'telegram:1',101,1,t,'alt')<>'ignored' then
  raise exception 'Disabled round was active';
 end if;
 update pine_lock_in_test.rounds set enabled=true where round_id in (id,'fixture-lock-hold','fixture-lock-missed','fixture-lock-expire','fixture-lock-cap');
 if pine_lock_in_test.tick(id,chat,999) or pine_lock_in_test.tick(id,-123,topic)
   or pine_lock_in_test.claim_next(id,chat,topic,c) is not null then raise exception 'Scope failure'; end if;
 for n in 1..6 loop
  t:=floor(extract(epoch from clock_timestamp())*1000)::bigint;
  update pine_lock_in_test.rounds set opens_at=t-10000-(n-1)*60000,closes_at=t-10000+(7-n)*60000
   where round_id=id;
  if not pine_lock_in_test.tick(id,chat,topic) or pine_lock_in_test.tick(id,chat,topic) then
   raise exception 'Clue % failed queue deduplication',n;
  end if;
  q:=pine_lock_in_test.claim_next(id,chat,topic,c);
  s:=(q->>'seq')::bigint;
  if q is null or s is null or q<>jsonb_build_object('seq',s,'clue',n,'kind','clue','body',words[n])
     or pine_lock_in_test.claim_next(id,chat,topic,other) is not null
     or pine_lock_in_test.ready_send(id,chat,topic,s,other)
     or not pine_lock_in_test.ready_send(id,chat,topic,s,c)
     or pine_lock_in_test.finish_send(id,chat,topic,s,other,'sent')
     or pine_lock_in_test.finish_send(id,chat,topic,s,c,'invalid')
     or pine_lock_in_test.submit(id,chat,topic,'telegram:900',105,n,t,'alt')<>'stale' then
   raise exception 'Clue % failed claim, scope or publication guard',n;
  end if;
  if not pine_lock_in_test.finish_send(id,chat,topic,s,c,'sent')
    or pine_lock_in_test.finish_send(id,chat,topic,s,c,'sent')
    or pine_lock_in_test.ready_send(id,chat,topic,s,c)
    or pine_lock_in_test.tick(id,chat,topic) then raise exception 'Receipt or early advance failed'; end if;
  select published_at into t from pine_lock_in_test.rounds where round_id=id and phase='open' and published=n;
  if t is null then raise exception 'Clue missing after receipt'; end if;
  if n=1 then
   if pine_lock_in_test.submit(id,chat,999,'telegram:1',101,n,t,'alt')<>'ignored'
     or pine_lock_in_test.submit(id,chat,topic,'bad',101,n,t,'alt')<>'ignored'
     or pine_lock_in_test.submit(id,chat,topic,'telegram:1',101,n,t,'   ')<>'ignored'
     or pine_lock_in_test.submit(id,chat,topic,'telegram:1',101,n,t-1001,'alt')<>'stale'
     or pine_lock_in_test.submit(id,chat,topic,'telegram:1',101,n,t+30000,'alt')<>'stale'
     or pine_lock_in_test.submit(id,chat,topic,'telegram:1',101,2,t,'alt')<>'stale' then
    raise exception 'Private event validation failed';
   end if;
   if pine_lock_in_test.submit(id,chat,topic,'telegram:1',101,n,t/1000*1000,' FiXTuRe    answer ')<>'locked'
     or pine_lock_in_test.submit(id,chat,topic,'telegram:1',102,n,t,'alt')<>'ignored'
     or pine_lock_in_test.submit(id,chat,topic,'telegram:2',102,n,t,'alt')<>'locked'
     or pine_lock_in_test.submit(id,chat,topic,'telegram:3',103,n,t,'wrong')<>'locked'
     or pine_lock_in_test.submit(id,chat,topic,'telegram:4',103,n,t,'alt')<>'already'
     or pine_lock_in_test.submit(id,chat,topic,'telegram:5',104,n,t,null)<>'passed'
     or pine_lock_in_test.submit(id,chat,topic,'telegram:6',104,n,t,'alt')<>'already' then
    raise exception 'One lock, one pass or duplicate event failed';
   end if;
  elsif n=2 then
   if pine_lock_in_test.submit(id,chat,topic,'telegram:7',103,n,t,'alt')<>'already'
     or pine_lock_in_test.submit(id,chat,topic,'telegram:8',104,1,t,'alt')<>'stale'
     or pine_lock_in_test.submit(id,chat,topic,'telegram:9',104,n,t,'alt')<>'locked' then
    raise exception 'Stale clue, immutable lock or later lock after pass failed';
   end if;
  end if;
 end loop;
 if (select count(*) from pine_lock_in_test.entries where round_id=id)<>5
    or exists(select from pine_lock_in_test.outbox where round_id=id and (kind='reveal' or body like '%Fixture answer%')) then
  raise exception 'Unexpected attempts or premature result';
 end if;
 update pine_lock_in_test.rounds set closes_at=t-1 where round_id=id;
 if pine_lock_in_test.submit(id,chat,topic,'telegram:10',105,6,t-1000,'alt')<>'stale'
    or not pine_lock_in_test.tick(id,chat,topic) or pine_lock_in_test.tick(id,chat,topic) then
  raise exception 'Close or reveal scheduling failed';
 end if;
 q:=pine_lock_in_test.claim_next(id,chat,topic,c);
 s:=(q->>'seq')::bigint;
 if q is null or q->>'kind'<>'reveal' or q->>'clue'<>'0' or q->>'body' not like '%Fixture answer%'
    or q->>'body' not like '%2 joint winners on clue 1%' or q->>'body' not like '%Correct answers · 3%'
    or q->>'body' ~ '(101|102|103|104|telegram:)' or not pine_lock_in_test.ready_send(id,chat,topic,s,c)
    or not pine_lock_in_test.finish_send(id,chat,topic,s,c,'sent') then
  raise exception 'Anonymous tied results or reveal receipt failed';
 end if;
 if pine_lock_in_test.tick(id,chat,topic) or pine_lock_in_test.claim_next(id,chat,topic,c) is not null
    or (select phase from pine_lock_in_test.rounds where round_id=id)<>'revealed' then
  raise exception 'Duplicate reveal';
 end if;
 foreach test_id in array array['fixture-lock-hold','fixture-lock-expire','fixture-lock-cap'] loop
  if not pine_lock_in_test.tick(test_id,chat,topic) then raise exception 'Second fixture start failed'; end if;
  q:=pine_lock_in_test.claim_next(test_id,chat,topic,c);
  s:=(q->>'seq')::bigint;
  if s is null then raise exception 'No simulated claim'; end if;
  if test_id='fixture-lock-hold' then
   if not pine_lock_in_test.finish_send(test_id,chat,topic,s,c,'uncertain') then raise exception 'Hold failed';end if;
  elsif test_id='fixture-lock-expire' then
   update pine_lock_in_test.outbox set lease_until=t-1 where seq=s;
   if pine_lock_in_test.ready_send(test_id,chat,topic,s,c) then raise exception 'Expired lease still ready'; end if;
  else
   if not pine_lock_in_test.finish_send(test_id,chat,topic,s,c,'sent') then raise exception 'Cap setup failed'; end if;
   select published_at into t from pine_lock_in_test.rounds where round_id=test_id;
   for i in 1..100 loop
    if pine_lock_in_test.submit(test_id,chat,topic,'telegram:'||(10000+i),i,1,t,null)<>'passed' then
     raise exception 'Rejected participant within limit';
    end if;
   end loop;
   if pine_lock_in_test.submit(test_id,chat,topic,'telegram:10101',101,1,t,'alt')<>'ignored' then
    raise exception 'Exceeded participant limit';
   end if;
   continue;
  end if;
  if pine_lock_in_test.tick(test_id,chat,topic) then raise exception 'Held delivery queued again';end if;
  if pine_lock_in_test.claim_next(test_id,chat,topic,other) is not null then raise exception 'Held delivery claimed again';end if;
  if (select phase from pine_lock_in_test.rounds where round_id=test_id)<>'held' then
   raise exception 'Uncertain or expired receipt was replayed';
  end if;
 end loop;
 id:='fixture-lock-missed';
 update pine_lock_in_test.rounds set opens_at=t-70000 where round_id=id;
 if pine_lock_in_test.tick(id,chat,topic) then raise exception 'Late tick queued a clue';end if;
 if (select phase from pine_lock_in_test.rounds where round_id=id)<>'held' then
  raise exception 'Missed clue slot published';
 end if;
end $$;
select 'PASS six confirmed clues, private lock/pass, duplicate events, stale timestamps, tied winners, anonymous reveal, delivery uncertainty and 100 players' as result;
rollback;
