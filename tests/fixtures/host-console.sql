-- Synthetic replay, isolated database only. No network calls and no persistent writes.
begin;
do $$
declare role_name text;
begin
 foreach role_name in array array['anon','authenticated','service_role','pine_teaser_worker','pine_lock_owner_login'] loop
  if has_schema_privilege(role_name,'pine_host_test','USAGE')<>(role_name='pine_lock_owner_login')
   or exists(select from pg_class c where c.relnamespace='pine_host_test'::regnamespace and c.relkind='r'
      and (not c.relrowsecurity or has_table_privilege(role_name,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')))
   or exists(select from pg_proc p where p.pronamespace='pine_host_test'::regnamespace
      and has_function_privilege(role_name,p.oid,'EXECUTE')<>(role_name='pine_lock_owner_login'
       and p.proname in ('dashboard','control','banter','save_banter')))
   then raise exception 'Unexpected host permissions for %',role_name; end if;
 end loop;
end $$;
set local role pine_lock_owner_login;
do $$
declare
 b jsonb:=pine_host_test.banter(); v integer:=(b->>'revision')::int;
 saved jsonb; bad jsonb;
 lines jsonb:='{"friendly":{"locked":["Got it!"]},"cheeky":{"opening":["Take a seat!","🍍 Ready?"],"winner":["Nicely done!"]}}';
begin
 for bad in select value from jsonb_array_elements('[
   {"classic":{"opening":["Hi"]}},{"cheeky":[]},{"friendly":{"unknown":["Hi"]}},
   {"cheeky":{"winner":["x","x"]}},{"friendly":{"reveal":[]}},{"friendly":{"passed":[false]}},
   {"friendly":{"passed":[""]}},{"cheeky":{"locked":["x\ny"]}},
   {"cheeky":{"locked":["a","b","c","d","e","f"]}}]') loop
  begin perform pine_host_test.save_banter(v,bad); raise exception 'Bad library saved';
   exception when invalid_parameter_value then null; end;
 end loop;
 begin
  perform pine_host_test.save_banter(v,jsonb_build_object('friendly',jsonb_build_object('last',array[repeat('🎁',101)])));
  raise exception 'Long line accepted';
 exception when invalid_parameter_value then null; end;
 saved:=pine_host_test.save_banter(v,lines);
 if saved<>pine_host_test.banter() or saved->'lines'<>lines or (saved->>'revision')::integer<>v+1
  then raise exception 'Invalid private library'; end if;
 begin perform pine_host_test.save_banter(v,'{}'); raise exception 'Stale write accepted';
  exception when exclusion_violation then null; end;
end $$;
reset role;

-- Create a current, fully delivered first clue and a separate future poll.
insert into pine_lock_in_test.rounds(
 round_id,game,chat_id,topic_id,enabled,opens_at,step_ms,closes_at,until_at,clues,answer,variants,phase,published,published_at)
 select rid,game,-1003721235759,806,true,t,step,t+6*step,t+6*step+300000,
  array['Fixture private clue','B','C','D','E','F'],'Secret fixture',array['secret fixture'],phase,published,at_ms
 from (select pine_daily_queue_test.ms()/60000*60000-60000 as start_ms) q
 cross join lateral (values
 ('lock-11100806-1111-4000-8000-000000000001','lock-in-movie',q.start_ms,300000,'open',1,q.start_ms+1000),
 ('lock-11100806-1111-4000-8000-000000000002','lock-in-custom',q.start_ms+4000000000,60000,'draft',0,null)
 ) c(rid,game,t,step,phase,published,at_ms);
insert into pine_week_test.style(round_id,card_id,play_date,kind,tone) values
 ('lock-11100806-1111-4000-8000-000000000001',null,current_date,'lock','cheeky'),
 ('lock-11100806-1111-4000-8000-000000000002','fixture-poll',current_date+46,'showdown','friendly');
insert into pine_lock_in_test.entries(event_id,round_id,player_id,clue,passed,correct,accepted_at)
 select 'telegram:'||event,'lock-11100806-1111-4000-8000-000000000001',event,1,pass,win,pine_daily_queue_test.ms()
 from (values (88880000806001,false,true),(88880000806002,false,false),(88880000806003,true,false)) f(event,pass,win);
insert into pine_daily_queue_test.rounds(round_id,revision,chat_id,topic_id,enabled,approved,starts,ends,start_body,answer)
 select 'host-console-teaser',1,-1003721235759,806,true,true,until_at,until_at+600000,'Content','Private teaser'
 from pine_lock_in_test.rounds where round_id='lock-11100806-1111-4000-8000-000000000001';
do $$
declare active jsonb:=pine_lock_in_test.active_round();
begin
 if active->>'roundId' is distinct from 'lock-11100806-1111-4000-8000-000000000001'
  or active->'banter' is distinct from pine_host_test.banter()->'lines'->'cheeky'
  or active ? 'tagStart' or active ? 'publishedAt' then raise exception 'Wrong worker copy'; end if;
end $$;
set local role pine_lock_owner_login;
do $$
declare
 rid text:='lock-11100806-1111-4000-8000-000000000001';
 poll text:='lock-11100806-1111-4000-8000-000000000002';
 board jsonb:=pine_host_test.dashboard();
 item jsonb;
begin
 if board::text ~ '(Secret fixture|Fixture private clue|Private teaser|8888000080600|playerId|player_id|answer|banter)'
  then raise exception 'Private data on dashboard'; end if;
 select value into strict item from jsonb_array_elements(board->'rounds') where value->>'roundId'=rid;
 if not (item @> '{"phase":"open","players":3,"correct":1,"locks":2,"passes":1,"published":1,
  "version":0,"tone":"cheeky","actions":["pause","advance","stop"]}'::jsonb)
  then raise exception 'Wrong count or action'; end if;
 if not (board->'rounds' @> '[{"roundId":"host-console-teaser","kind":"teaser","actions":[]}]'::jsonb)
  then raise exception 'Missing daily'; end if;
 begin perform pine_host_test.control('host-console-teaser','stop',0,0); raise exception 'Controlled public game';
  exception when exclusion_violation then null; end;
 begin perform pine_host_test.control(rid,'stop',0,0); raise exception 'Stale clue accepted';
  exception when exclusion_violation then null; end;
 begin perform pine_host_test.control(poll,'pause',0,0); raise exception 'Paused poll';
  exception when exclusion_violation then null; end;
 board:=pine_host_test.control(poll,'cancel',0,0);
 if not (board->'rounds' @> jsonb_build_array(jsonb_build_object('roundId',poll,'phase','cancelled')))
  then raise exception 'Cancel failed'; end if;
 board:=pine_host_test.control(rid,'pause',1,0);
 if not (board->'rounds' @> jsonb_build_array(jsonb_build_object('roundId',rid,'phase','paused','version',1)))
   or not (pine_lock_in_test.owner_list() @> jsonb_build_array(jsonb_build_object('roundId',rid,'control','paused')))
  then raise exception 'Pause failed'; end if;
 begin perform pine_host_test.control(rid,'resume',1,0); raise exception 'Stale revision accepted';
  exception when exclusion_violation then null; end;
end $$;
reset role;
do $$
declare
 rid text:='lock-11100806-1111-4000-8000-000000000001';
 t bigint:=pine_daily_queue_test.ms();
 tag bigint; active jsonb; board jsonb; v integer;
begin
 select opens_at into strict tag from pine_lock_in_test.rounds where round_id=rid;
 if pine_lock_in_test.active_round() is not null or pine_lock_in_test.tick(rid,-1003721235759,806)
  or pine_lock_in_test.submit(rid,-1003721235759,806,'telegram:88880000806008',17,1,t,'Secret fixture')='locked'
  then raise exception 'Paused round visible to worker'; end if;
 -- Move only the synthetic pause time to force a collision with our next booking.
 update pine_host_test.controls set paused_at=paused_at-60000 where round_id=rid;
 begin perform pine_host_test.control(rid,'resume',1,1); raise exception 'Daily clash accepted';
  exception when exclusion_violation then null; end;
 update pine_daily_queue_test.rounds set enabled=false where round_id='host-console-teaser';
 board:=pine_host_test.control(rid,'resume',1,1);
 active:=pine_lock_in_test.active_round();
 if (active->>'tagStart')::bigint is distinct from tag or (active->>'opensAt')::bigint<tag+60000
   or active->>'published' is distinct from '1' or (active->>'publishedAt')::bigint<>tag+1000
   or not (board->'rounds' @> jsonb_build_array(jsonb_build_object('roundId',rid,'phase','open','version',2)))
  then raise exception 'Shifted round lost original tag or history'; end if;
 insert into pine_lock_in_test.outbox(round_id,kind,clue,body,state,claim,lease_until)
  values(rid,'clue',2,'Synthetic','inflight',gen_random_uuid(),t+45000);
 begin perform pine_host_test.control(rid,'stop',1,2); raise exception 'Interrupted in-flight send';
  exception when exclusion_violation then null; end;
 delete from pine_lock_in_test.outbox where round_id=rid;
 board:=pine_host_test.control(rid,'advance',1,2);
 active:=pine_lock_in_test.active_round();
 if (active->>'tagStart')::bigint is distinct from tag
   or (active->>'opensAt')::bigint+300000 not between t and pine_daily_queue_test.ms()+60000
   or (select count(*) from pine_lock_in_test.entries where round_id=rid)<>3
  then raise exception 'Advance changed tag, player records or due time'; end if;
 board:=pine_host_test.control(rid,'stop',1,3);
 if pine_lock_in_test.active_round() is not null
  or not (board->'rounds' @> jsonb_build_array(jsonb_build_object('roundId',rid,'phase','stopped','version',4)))
  then raise exception 'Stop failed'; end if;
 begin perform pine_host_test.control(rid,'resume',1,4); raise exception 'Stopped round resumed';
  exception when exclusion_violation then null; end;
 v:=(pine_host_test.banter()->>'revision')::integer;
 if pine_host_test.save_banter(v,'{}')->'lines' <> '{}'::jsonb then raise exception 'Defaults not restored'; end if;
end $$;
select 'PASS host permissions, anonymous counts, voice revision, pause, collision, resume, advance, stop, cancel and stale requests' as result;
rollback;
