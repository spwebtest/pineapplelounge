-- Synthetic data only. All scheduling and worker state is rolled back. No network calls.
begin;
do $$
declare r text;
begin
 foreach r in array array['anon','authenticated','service_role','pine_teaser_worker','pine_lock_owner_login'] loop
  if has_schema_privilege(r,'pine_week_test','USAGE')<>(r='pine_lock_owner_login')
   or has_table_privilege(r,'pine_week_test.extra','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
   or has_table_privilege(r,'pine_week_test.style','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
   or exists(select from pg_proc p where p.pronamespace='pine_week_test'::regnamespace
    and has_function_privilege(r,p.oid,'EXECUTE')<>(r='pine_lock_owner_login'
     and p.proname in ('overview','cards','approve','schedule')))
   then raise exception 'Unexpected private week privilege for %',r; end if;
 end loop;
 if exists(select from pg_class c where c.relnamespace='pine_week_test'::regnamespace
   and c.relkind='r' and not c.relrowsecurity)
  then raise exception 'Missing RLS'; end if;
end $$;
insert into pine_lock_bank_test.cards(id,game,answer,aliases,indirect,direct)
 select 'fixture-week-'||n,g,'Week fixture '||n,array['Alternate '||n],
  array['I1','I2','I3','I4','I5','I6','I7','I8','I9','I10'],array['D1','D2','D3','D4','D5','D6']
 from unnest(array['lock-in-mystery-monday','lock-in-song','lock-in-scotty','lock-in-celebrity','lock-in-movie',
   'lock-in-song','lock-in-movie']) with ordinality x(g,n);
insert into pine_week_test.extra(id,game,answer,aliases,clues,options) values
 ('fixture-week-poll','showdown','Which side?','{}','{}',array['Option one','Option two']),
 ('fixture-week-box','box','Box fixture',array['Other name'],array['B1','B2','B3','B4','B5','B6'],'{}');
insert into pine_daily_queue_test.rounds(round_id,revision,chat_id,topic_id,enabled,approved,starts,ends,start_body,answer)
 select 'fixture-week-teaser',1,-1003721235759,806,true,true,t-3600000,t,'Synthetic','Fixture'
 from (select extract(epoch from ((date_trunc('week',current_timestamp at time zone 'Europe/London')::date+48+
   time '20:00') at time zone 'Europe/London'))::bigint*1000 as t) x;

set local role pine_lock_owner_login;
do $$
declare
 monday date:=date_trunc('week',current_timestamp at time zone 'Europe/London')::date+42;
 ids jsonb:='["fixture-week-1","fixture-week-2","fixture-week-3","fixture-week-4","fixture-week-5","fixture-week-poll","fixture-week-box"]';
 hints text[]:=array['C1','C2','C3','C4','C5','C6'];
 cards jsonb; initial jsonb; planned jsonb; days jsonb:='[]'; day jsonb; bad jsonb;
 start_ms bigint; first_ms bigint; last_ms bigint; individual text; poll text;
begin
 initial:=pine_week_test.overview();
 cards:=pine_week_test.cards(ids);
 if jsonb_array_length(cards)<>7 or cards->5->>'game' is distinct from 'showdown'
  or cards->5->'options' is distinct from '["Option one","Option two"]'::jsonb
  or cards->6->'clues'->>5 is distinct from 'B6' or cards->1->'indirect'->>9 is distinct from 'I10'
  or pine_week_test.overview() is distinct from initial then raise exception 'Invalid card preview'; end if;
 for bad in select * from (values ('[]'::jsonb),('["no-such-card"]'),('["fixture-week-1","fixture-week-1"]')) v(x) loop
  begin perform pine_week_test.cards(bad); raise exception 'Invalid card selection passed';
  exception when invalid_parameter_value then null; end;
 end loop;
 for i in 0..6 loop
  start_ms:=extract(epoch from ((monday+i+time '20:05') at time zone 'Europe/London'))::bigint*1000;
  day:=jsonb_build_object('id',ids->>i,'game',cards->i->>'game','opensAt',start_ms,
   'minutes',case when i=5 then 1 else 5 end,'clues',case when i<5 then hints else '{}'::text[] end);
  days:=days||jsonb_build_array(day);
 end loop;
 first_ms:=(days->0->>'opensAt')::bigint;
 last_ms:=(days->6->>'opensAt')::bigint;
 if not (initial->'blocked' @> jsonb_build_array(jsonb_build_object('opensAt',last_ms-3900000,'until',last_ms)))
  then raise exception 'Daily reservation and buffer missing'; end if;
 perform pine_lock_bank_test.manual_played('fixture-week-6','lock-in-song');
 individual:=pine_week_test.schedule('lock-in-custom',first_ms-3600000,2,hints,'Standalone','{}','friendly');
 if not (pine_lock_in_test.owner_list() @> jsonb_build_array(jsonb_build_object('roundId',individual,'tone','friendly')))
  or exists(select from jsonb_array_elements(pine_lock_in_test.owner_list()) x where x->>'roundId'=individual and x?'kind')
  then raise exception 'Wrong standalone presentation'; end if;
 initial:=pine_week_test.overview();
 begin perform pine_week_test.approve('unknown',days); raise exception 'Unknown tone passed';
 exception when invalid_parameter_value then null; end;
 for bad in select * from (values
  ('[]'::jsonb),
  (jsonb_set(days,'{5,minutes}','5')),
  (jsonb_set(days,'{3,id}','"fixture-week-2"')),
  (jsonb_set(days,'{6,opensAt}',to_jsonb(last_ms+604800000))),
  (jsonb_set(days,'{1,opensAt}',to_jsonb(first_ms))),
  (jsonb_set(days,'{6,clues}',to_jsonb(hints))),
  (jsonb_set(days,'{1,clues}','[]')),
  (jsonb_set(days,'{2,answer}','"Unreviewed"'))
 ) v(x) loop
  begin perform pine_week_test.approve('classic',bad); raise exception 'Invalid week accepted';
  exception when invalid_parameter_value then null; end;
 end loop;
 for bad in select * from (values
  (jsonb_set(days,'{1,id}','"fixture-week-6"')),
  (jsonb_set(days,'{0,opensAt}',to_jsonb(first_ms-3600000))),
  (jsonb_set(days,'{6,opensAt}',to_jsonb(last_ms-60000)))
 ) v(x) loop
  begin perform pine_week_test.approve('friendly',bad); raise exception 'Reservation conflict ignored';
  exception when exclusion_violation then null; end;
 end loop;
 if pine_week_test.overview() is distinct from initial then raise exception 'Partial approval left behind'; end if;
 planned:=pine_week_test.approve('cheeky',days);
 if planned->'preferences' is distinct from initial->'preferences'
  or jsonb_array_length(planned->'blocked')<>jsonb_array_length(initial->'blocked')+7
  or (select count(*) from jsonb_array_elements(planned->'items') x
    where ids ? (x->>'id') and x->>'used'='true')<>7
  or exists(select from jsonb_array_elements(planned->'rounds') x where x ?| array['answer','aliases','clues','card_id'])
  then raise exception 'Incorrect approval summary'; end if;
 begin perform pine_week_test.approve('classic',days); raise exception 'Replay booked twice';
 exception when exclusion_violation then null; end;
 bad:=jsonb_build_array((days->4)||jsonb_build_object('id','fixture-week-7','opensAt',(days->4->>'opensAt')::bigint+3600000));
 begin perform pine_week_test.approve('classic',bad); raise exception 'Second weekly game on one day';
 exception when exclusion_violation then null; end;
 select x->>'roundId' into strict poll from jsonb_array_elements(planned->'rounds') x
   where x->>'kind'='showdown' and x->'opensAt'=days->5->'opensAt' and x->>'tone'='cheeky';
 if not pine_lock_in_test.owner_cancel(poll) then raise exception 'Poll cancellation failed'; end if;
 if not (pine_week_test.overview()->'items' @> '[{"id":"fixture-week-poll","used":false}]'::jsonb)
  then raise exception 'Cancelled poll not available again'; end if;
 perform pine_week_test.approve('friendly',jsonb_build_array(days->5));
end $$;
reset role;

do $$
declare
 rid text; sid text; started bigint; active jsonb; row_data jsonb; claim uuid;
 chat bigint:=-1003721235759; topic bigint:=806;
begin
 if (select count(*) from pine_lock_in_test.rounds r join pine_week_test.style s using(round_id)
      where s.card_id like 'fixture-week-%' and r.enabled and r.phase='draft' and r.chat_id=chat
        and r.topic_id=topic and r.published=0)<>7
  or exists(select from pine_lock_in_test.outbox o join pine_week_test.style s using(round_id)
     where s.card_id like 'fixture-week-%')
  then raise exception 'Approval must reserve exactly seven games without publishing'; end if;
 select r.round_id,r.opens_at into strict rid,started from pine_lock_in_test.rounds r join pine_week_test.style s using(round_id)
   where s.card_id='fixture-week-1' and r.enabled and r.clues[1]='C1' and r.answer='Week fixture 1'
   and 'alternate 1'=any(r.variants) and r.game='lock-in-mystery-monday';
 -- Disabled daily drafts stay editable. Activating one later must still respect weekly reservations.
 insert into pine_daily_queue_test.rounds(round_id,revision,chat_id,topic_id,enabled,approved,starts,ends,start_body,answer)
  values ('fixture-week-late',1,chat,topic,false,true,started-300000,started+300000,'Synthetic','Fixture');
 begin
  update pine_daily_queue_test.rounds set enabled=true where round_id='fixture-week-late';
  raise exception 'Overlapping daily activation passed';
 exception when exclusion_violation then null; end;
 select r.round_id into strict sid from pine_lock_in_test.rounds r join pine_week_test.style s using(round_id)
   where s.card_id is null and r.answer='Standalone' and r.enabled and r.game='lock-in-custom';
 started:=floor(extract(epoch from clock_timestamp())*1000)::bigint-2000;
 update pine_lock_in_test.rounds set opens_at=started,closes_at=started+720000,until_at=started+1020000 where round_id=sid;
 active:=pine_lock_in_test.active_round();
 if active->>'roundId' is distinct from sid or active->>'kind' is distinct from 'lock'
   or active->>'tone' is distinct from 'friendly' then raise exception 'Standalone voice missing'; end if;
 update pine_lock_in_test.rounds set phase='held' where round_id=sid;

 select r.round_id into strict rid from pine_lock_in_test.rounds r join pine_week_test.style s using(round_id)
   where s.card_id='fixture-week-poll' and r.enabled;
 update pine_lock_in_test.rounds set opens_at=started,closes_at=started+360000,until_at=started+660000 where round_id=rid;
 active:=pine_lock_in_test.active_round();
 if active is distinct from jsonb_build_object('roundId',rid,'game','lock-in-custom','opensAt',started,
    'closesAt',started+360000,'until',started+660000,'stepMs',60000,'kind','showdown','tone','friendly')
  then raise exception 'Wrong poll discovery payload'; end if;
 claim:=gen_random_uuid();
 perform pine_lock_in_test.tick(rid,chat,topic);
 row_data:=pine_lock_in_test.claim_next(rid,chat,topic,claim);
 if (row_data->>'body')::jsonb is distinct from '{"question":"Which side?","options":["Option one","Option two"]}'::jsonb
  or row_data->>'clue' is distinct from '1' then raise exception 'Wrong poll payload'; end if;
 if not pine_lock_in_test.finish_send(rid,chat,topic,(row_data->>'seq')::bigint,claim,'sent')
   then raise exception 'Poll delivery failed'; end if;
 if not exists(select from pine_lock_in_test.rounds where round_id=rid and phase='revealed' and published=1)
   or pine_lock_in_test.active_round() is not null
   or pine_lock_in_test.submit(rid,chat,topic,'telegram:811092',231,1,pine_daily_queue_test.ms(),'Guess') in ('passed','locked')
   or exists(select from pine_lock_in_test.entries where round_id=rid)
   then raise exception 'Poll still accepts private guesses'; end if;
 update pine_lock_in_test.rounds set opens_at=started-60000,closes_at=started+300000,until_at=started+600000 where round_id=rid;
 if pine_lock_in_test.tick(rid,chat,topic) or (select count(*) from pine_lock_in_test.outbox where round_id=rid)<>1
   then raise exception 'Poll emitted an additional message'; end if;

 select r.round_id into strict rid from pine_lock_in_test.rounds r join pine_week_test.style s using(round_id)
   where s.card_id='fixture-week-box' and r.enabled and r.answer='Box fixture' and 'other name'=any(r.variants);
 update pine_lock_in_test.rounds set opens_at=started,closes_at=started+1800000,until_at=started+2100000 where round_id=rid;
 if pine_lock_in_test.active_round()->>'kind' is distinct from 'box' then raise exception 'Box not identified'; end if;
 claim:=gen_random_uuid();
 perform pine_lock_in_test.tick(rid,chat,topic);
 row_data:=pine_lock_in_test.claim_next(rid,chat,topic,claim);
 if row_data->>'body' is distinct from 'B1' then raise exception 'Wrong box payload'; end if;
 perform pine_lock_in_test.finish_send(rid,chat,topic,(row_data->>'seq')::bigint,claim,'sent');
 if not exists(select from pine_lock_in_test.rounds where round_id=rid and phase='open' and published=1)
   then raise exception 'Box skipped private play'; end if;
 if pine_lock_in_test.submit(rid,chat,topic,'telegram:811093',231,1,pine_daily_queue_test.ms(),'OTHER NAME')<>'locked'
  then raise exception 'Box answer not recorded'; end if;
 if not exists(select from pine_lock_in_test.entries where round_id=rid and correct)
  then raise exception 'Box alias did not match'; end if;
end $$;
select 'PASS owner-only preview, atomic UK week, conflicts both ways, cancellation, standalone voice, poll and private box' as result;
rollback;
