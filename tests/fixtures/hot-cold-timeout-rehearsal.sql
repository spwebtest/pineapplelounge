-- Synthetic rollback only. No external delivery or clock overrides.
begin;
do $$
declare
 t bigint:=floor(extract(epoch from clock_timestamp())*1000)::bigint;
 chat constant bigint:=-1003721235759;
 topic constant bigint:=806;
 id text;
 fn constant text:='pine_hot_cold_test.reveal_if_unsolved(text,bigint,bigint)';
begin
 if has_function_privilege('anon',fn,'execute') or has_function_privilege('authenticated',fn,'execute')
    or has_function_privilege('service_role',fn,'execute') or not has_function_privilege('pine_teaser_worker',fn,'execute')
    or has_table_privilege('pine_teaser_worker','pine_hot_cold_test.rounds','SELECT') then
  raise exception 'Unexpected timeout access';
 end if;
 foreach id in array array['fixture-timeout','fixture-found'] loop
  insert into pine_hot_cold_test.rounds(round_id,chat_id,topic_id,region,target_id,opens_at,closes_at,phase)
   values(id,chat,topic,'Fixture region','target',t-600000,t+600000,'open');
  insert into pine_hot_cold_test.places(round_id,place_id,label,lat,lon)
   values(id,'target','Synthetic target',0,0);
  insert into pine_hot_cold_test.aliases(round_id,alias,place_id) values(id,'target','target');
 end loop;
 id:='fixture-timeout';
 update pine_hot_cold_test.rounds set enabled=true where round_id in (id,'fixture-found');
 if pine_hot_cold_test.reveal_if_unsolved(id,chat,topic) then raise exception 'Early reveal'; end if;
 update pine_hot_cold_test.rounds set closes_at=t-1 where round_id=id;
 if pine_hot_cold_test.reveal_if_unsolved(id,chat,topic) then raise exception 'Expired reveal'; end if;
 update pine_hot_cold_test.rounds set closes_at=t+120000,enabled=false where round_id=id;
 if pine_hot_cold_test.reveal_if_unsolved(id,chat,topic) then raise exception 'Disabled reveal'; end if;
 update pine_hot_cold_test.rounds set enabled=true,chat_id=-123 where round_id=id;
 if pine_hot_cold_test.reveal_if_unsolved(id,-123,topic) then raise exception 'Wrong chat'; end if;
 update pine_hot_cold_test.rounds set chat_id=chat,topic_id=999 where round_id=id;
 if pine_hot_cold_test.reveal_if_unsolved(id,chat,999) then raise exception 'Wrong topic'; end if;
 update pine_hot_cold_test.rounds set topic_id=topic,opens_at=t-1000 where round_id=id;
 if pine_hot_cold_test.reveal_if_unsolved(id,chat,topic) then raise exception 'Invalid play window'; end if;
 update pine_hot_cold_test.rounds set opens_at=t-600000 where round_id=id;
 if not pine_hot_cold_test.reveal_if_unsolved(id,chat,topic) then raise exception 'Missed timeout'; end if;
 if pine_hot_cold_test.reveal_if_unsolved(id,chat,topic)
    or (select count(*) from pine_hot_cold_test.outbox where round_id=id and kind='reveal' and state='queued')<>1 then
  raise exception 'Reveal deduplication failed';
 end if;
 id:='fixture-found';
 if not pine_hot_cold_test.accept_guess(id,chat,topic,'telegram:9000000000000001',101,'target') then
  raise exception 'Correct guess rejected';
 end if;
 update pine_hot_cold_test.rounds set closes_at=t+120000 where round_id=id;
 if pine_hot_cold_test.reveal_if_unsolved(id,chat,topic) then raise exception 'Repeated winner reveal'; end if;
 update pine_hot_cold_test.rounds set phase='open' where round_id=id;
 if pine_hot_cold_test.reveal_if_unsolved(id,chat,topic)
    or exists(select 1 from pine_hot_cold_test.outbox where round_id=id and kind='reveal') then
  raise exception 'Winner revealed after inconsistent phase';
 end if;
end $$;
select 'PASS isolated timeout, disabled, early, expired, invalid window, scope, deduplication, winner and grants' as result;
rollback;
