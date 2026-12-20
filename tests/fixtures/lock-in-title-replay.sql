-- Run as the owner of the isolated test schema. All receipts are simulated.
-- Shift only the fixture's windows. No network calls or live round updates.
begin;
do $$
declare
 id constant text:='fixture-lock-title-replay';
 chat constant bigint:=-1003721235759;
 topic constant bigint:=806;
 player constant bigint:=201;
 words constant text[]:=array['One','Two','Three','Four','Five','Six'];
 t bigint:=floor(extract(epoch from clock_timestamp())*1000)::bigint;
 c uuid; q jsonb; s bigint; response text;
begin
 insert into pine_lock_in_test.rounds(round_id,chat_id,topic_id,opens_at,step_ms,closes_at,until_at,
   enabled,clues,answer,variants)
 values(id,chat,topic,t-10000,60000,t+350000,t+650000,true,words,'Home Alone',array['home alone']);

 for n in 1..6 loop
  t:=floor(extract(epoch from clock_timestamp())*1000)::bigint;
  update pine_lock_in_test.rounds set opens_at=t-10000-(n-1)*60000,closes_at=t-10000+(7-n)*60000
   where round_id=id;
  if not pine_lock_in_test.tick(id,chat,topic) then raise exception 'Missing clue %',n; end if;
  c:=gen_random_uuid();
  q:=pine_lock_in_test.claim_next(id,chat,topic,c);
  s:=(q->>'seq')::bigint;
  if s is null or q is distinct from jsonb_build_object('seq',s,'clue',n,'kind','clue','body',words[n])
    or not pine_lock_in_test.ready_send(id,chat,topic,s,c)
    or not pine_lock_in_test.finish_send(id,chat,topic,s,c,'sent') then
   raise exception 'Failed simulated clue % receipt',n;
  end if;
  if n in (2,5) then
   select published_at into strict t from pine_lock_in_test.rounds
    where round_id=id and published=n and phase='open';
   -- Distinct update IDs distinguish an intentional second try from Telegram redelivery.
   response:=pine_lock_in_test.submit(id,chat,topic,'telegram:0000'||n,player,n,t/1000*1000,'home alone');
   if response is distinct from (case when n=2 then 'locked' else 'already' end) then
    raise exception 'Unexpected result on clue %: %',n,response;
   end if;
  end if;
 end loop;

 if (select count(*) from pine_lock_in_test.entries where round_id=id)<>1
  or not exists(select from pine_lock_in_test.entries where round_id=id and player_id=player
    and clue=2 and correct and not passed) then
  raise exception 'Expected one correct lock on clue 2';
 end if;
 update pine_lock_in_test.rounds set closes_at=t-1 where round_id=id;
 if not pine_lock_in_test.tick(id,chat,topic) then raise exception 'Missing reveal'; end if;
 c:=gen_random_uuid();
 q:=pine_lock_in_test.claim_next(id,chat,topic,c);
 s:=(q->>'seq')::bigint;
 if s is null or q is distinct from jsonb_build_object('seq',s,'clue',0,'kind','reveal','body',
   E'🍍 LOCK IN OR PASS\nThe answer was Home Alone.\n🏆 1 winner on clue 2!\nCorrect answers · 1')
  or not pine_lock_in_test.ready_send(id,chat,topic,s,c)
  or not pine_lock_in_test.finish_send(id,chat,topic,s,c,'sent') then
  raise exception 'Wrong movie, winner, clue or correct count in reveal';
 end if;
 if pine_lock_in_test.tick(id,chat,topic)
  or (select phase from pine_lock_in_test.rounds where round_id=id) is distinct from 'revealed' then
  raise exception 'Reveal did not close exactly once';
 end if;
 -- No entry and a wrong lock are different outcomes. A pass is not an answer.
 for i in 0..2 loop
  t:=floor(extract(epoch from clock_timestamp())*1000)::bigint;
  insert into pine_lock_in_test.rounds(round_id,chat_id,topic_id,opens_at,step_ms,closes_at,until_at,
    enabled,clues,answer,variants,phase,published,published_at)
  values(id||i,chat,topic,t-370000,60000,t-10000,t+290000,true,words,'Home Alone',
    array['home alone'],'open',6,t-70000);
  if i>0 then
   insert into pine_lock_in_test.entries(event_id,round_id,player_id,clue,passed,correct,accepted_at)
    values('telegram:03000'||i,id||i,player,6,i=1,false,t-60000);
  end if;
  if not pine_lock_in_test.tick(id||i,chat,topic) then raise exception 'Missing status %',i; end if;
  select body into strict response from pine_lock_in_test.outbox where round_id=id||i and kind='reveal';
  if response is distinct from E'🍍 LOCK IN OR PASS\nThe answer was Home Alone.\n' ||
     (case when i=2 then 'No correct locks this time.' else 'No answers were locked in.' end) then
   raise exception 'Wrong no-winner status %',i;
  end if;
 end loop;
end $$;
select 'PASS Home Alone locked on clue 2, repeat on clue 5 rejected, one winner on clue 2, empty and wrong rounds distinguished' as result;
rollback;
