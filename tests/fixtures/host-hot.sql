begin;
do $$
declare t bigint:=pine_daily_queue_test.ms();
begin
 insert into pine_hot_cold_test.rounds values
 ('test-host-hot-won',-1003721235759,806,'Test','a',t-900000,t-60000,true,'closed');
 insert into pine_hot_cold_test.places values('test-host-hot-won','a','Fixture A',0,0);
 insert into pine_hot_cold_test.guesses values ('telegram:180604431255','test-host-hot-won','a',1,true,0,t-800000);
 insert into pine_hot_cold_test.outbox(round_id,kind,event_key,body,state)
 values('test-host-hot-won','feedback','telegram:180604431255','Synthetic','uncertain');
 if not (pine_host_test.dashboard()->'rounds' @> '[{"roundId":"test-host-hot-won","phase":"held"}]')
  then raise exception 'Uncertain winner receipt cannot count as delivered'; end if;
 update pine_hot_cold_test.outbox set state='sent' where round_id='test-host-hot-won';
 if not (pine_host_test.dashboard()->'rounds' @> '[{"roundId":"test-host-hot-won","phase":"revealed","correct":1,"players":1,"actions":[]}]')
  then raise exception 'Confirmed winner missing'; end if;
end $$;
select 'PASS recognised sent Hot and Cold win without separate reveal' as result;
rollback;
