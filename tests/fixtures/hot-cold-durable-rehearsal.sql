-- Synthetic rollback-only integration test; no Telegram calls.
begin;
insert into pine_hot_cold_test.rounds(round_id,chat_id,topic_id,region,target_id,opens_at,closes_at) values
('fixture-hot',-123,806,'Synthetic area','target',floor(extract(epoch from clock_timestamp())*1000)::bigint-1000,floor(extract(epoch from clock_timestamp())*1000)::bigint+120000),
('fixture-uncertain',-123,806,'Synthetic area','target',floor(extract(epoch from clock_timestamp())*1000)::bigint-1000,floor(extract(epoch from clock_timestamp())*1000)::bigint+120000);
insert into pine_hot_cold_test.places(round_id,place_id,label,lat,lon)
select round_id,place_id,label,lat,lon from (values ('fixture-hot'),('fixture-uncertain')) r(round_id)
cross join (values ('target','Synthetic target',0,0),('near','Synthetic near',0,0.5),('far','Synthetic far',0,20)) p(place_id,label,lat,lon);
insert into pine_hot_cold_test.aliases(round_id,alias,place_id) select round_id,lower(label),place_id from pine_hot_cold_test.places where round_id in ('fixture-hot','fixture-uncertain');
do $$
declare c uuid:='00000000-0000-4000-8000-000000000001';c2 uuid:='00000000-0000-4000-8000-000000000002';o jsonb;seq bigint;
begin
 if pine_hot_cold_test.start_round('fixture-hot',-123,806) then raise exception 'Disabled round accepted';end if;
 update pine_hot_cold_test.rounds set enabled=true where round_id in ('fixture-hot','fixture-uncertain');
 if pine_hot_cold_test.start_round('fixture-hot',-999,806) or pine_hot_cold_test.start_round('fixture-hot',-123,999) then raise exception 'Wrong destination accepted';end if;
 if not pine_hot_cold_test.start_round('fixture-hot',-123,806) or pine_hot_cold_test.start_round('fixture-hot',-123,806) then raise exception 'Start dedup failed';end if;
 if pine_hot_cold_test.accept_guess('fixture-hot',-123,806,'telegram:1',101,'synthetic near') then raise exception 'Guess before confirmed start';end if;
 o:=pine_hot_cold_test.claim_next('fixture-hot',-123,806,c);seq:=(o->>'seq')::bigint;
 if o->>'kind'<>'start' or o->>'body' like '%Synthetic target%' or pine_hot_cold_test.claim_next('fixture-hot',-123,806,c2) is not null then raise exception 'Start claim failed';end if;
 if not pine_hot_cold_test.ready_send('fixture-hot',-123,806,seq,c) or pine_hot_cold_test.ready_send('fixture-hot',-123,806,seq,c2) then raise exception 'Claim guard failed';end if;
 if not pine_hot_cold_test.finish_send('fixture-hot',-123,806,seq,c,'sent') then raise exception 'Start finish failed';end if;
 if pine_hot_cold_test.accept_guess('fixture-hot',-123,806,'telegram:1',101,'chat') then raise exception 'Unknown guess recorded';end if;
 if not pine_hot_cold_test.accept_guess('fixture-hot',-123,806,'telegram:1',101,'synthetic near') then raise exception 'Near guess rejected';end if;
 if pine_hot_cold_test.accept_guess('fixture-hot',-123,806,'telegram:1',102,'synthetic far') or pine_hot_cold_test.accept_guess('fixture-hot',-123,806,'telegram:2',102,'synthetic near') then raise exception 'Duplicate accepted';end if;
 if not pine_hot_cold_test.accept_guess('fixture-hot',-123,806,'telegram:3',102,'synthetic target') then raise exception 'Correct guess rejected';end if;
 if pine_hot_cold_test.accept_guess('fixture-hot',-123,806,'telegram:4',103,'synthetic far') then raise exception 'Guess after first winner';end if;
 if not pine_hot_cold_test.reveal_round('fixture-hot',-123,806) or pine_hot_cold_test.reveal_round('fixture-hot',-123,806) then raise exception 'Reveal dedup failed';end if;
 o:=pine_hot_cold_test.claim_next('fixture-hot',-123,806,c);seq:=(o->>'seq')::bigint;
 if o->>'kind'<>'feedback' or o->>'body' not like '%BOILING%56 km%' then raise exception 'Distance feedback mismatch: %',o;end if;
 perform pine_hot_cold_test.finish_send('fixture-hot',-123,806,seq,c,'uncertain');
 o:=pine_hot_cold_test.claim_next('fixture-hot',-123,806,c);seq:=(o->>'seq')::bigint;
 if o->>'kind'<>'feedback' or o->>'body' not like '%FOUND%' then raise exception 'Correct feedback order failed';end if;
 perform pine_hot_cold_test.finish_send('fixture-hot',-123,806,seq,c,'sent');
 o:=pine_hot_cold_test.claim_next('fixture-hot',-123,806,c);seq:=(o->>'seq')::bigint;
 if o->>'kind'<>'reveal' then raise exception 'Reveal order failed';end if;
 perform pine_hot_cold_test.finish_send('fixture-hot',-123,806,seq,c,'sent');
 if pine_hot_cold_test.claim_next('fixture-hot',-123,806,c2) is not null then raise exception 'Ambiguous message retried';end if;
 if (select count(*) from pine_hot_cold_test.guesses where round_id='fixture-hot')<>2 or (select count(*) from pine_hot_cold_test.guesses where round_id='fixture-hot' and correct)<>1 then raise exception 'Guess counts mismatch';end if;
 if not pine_hot_cold_test.start_round('fixture-uncertain',-123,806) then raise exception 'Uncertain start rejected';end if;
 o:=pine_hot_cold_test.claim_next('fixture-uncertain',-123,806,c);seq:=(o->>'seq')::bigint;
 perform pine_hot_cold_test.finish_send('fixture-uncertain',-123,806,seq,c,'uncertain');
 if pine_hot_cold_test.accept_guess('fixture-uncertain',-123,806,'telegram:5',101,'synthetic target') or pine_hot_cold_test.claim_next('fixture-uncertain',-123,806,c2) is not null then raise exception 'Uncertain start was re-sent/opened';end if;
 if has_schema_privilege('anon','pine_hot_cold_test','USAGE') or has_schema_privilege('authenticated','pine_hot_cold_test','USAGE') or has_table_privilege('pine_teaser_worker','pine_hot_cold_test.places','SELECT') or has_function_privilege('anon','pine_hot_cold_test.accept_guess(text,bigint,bigint,text,bigint,text)','EXECUTE') or not has_function_privilege('pine_teaser_worker','pine_hot_cold_test.accept_guess(text,bigint,bigint,text,bigint,text)','EXECUTE') then raise exception 'Unexpected grants';end if;
end $$;
select 'PASS durable start, feedback, dedup, first correct, ordered reveal, uncertain-send hold, private privileges' as result;
rollback;
