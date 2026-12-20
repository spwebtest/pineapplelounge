-- Synthetic cards only. No booking, clock, outbox or network operations.
begin;
insert into pine_lock_bank_test.cards(id,game,answer,aliases,indirect,direct)
 select 'fixture-manual-'||n,'lock-in-movie','Manual fixture '||n,array[]::text[],
  array['I1','I2','I3','I4','I5','I6','I7','I8','I9','I10'],array['D1','D2','D3','D4','D5','D6']
 from generate_series(1,2) n;
do $$
declare r text;
begin
 foreach r in array array['anon','authenticated','service_role','pine_teaser_worker','pine_lock_owner_login'] loop
  if has_table_privilege(r,'pine_lock_bank_test.manual_history','SELECT,UPDATE,DELETE,INSERT,TRUNCATE')
   or has_table_privilege(r,'pine_lock_bank_test.manual_transfers','SELECT,UPDATE,DELETE,INSERT,TRUNCATE')
   or has_schema_privilege(r,'pine_lock_bank_test','USAGE')<>(r='pine_lock_owner_login')
   or exists(select from pg_proc p where p.pronamespace='pine_lock_bank_test'::regnamespace
    and has_function_privilege(r,p.oid,'EXECUTE')<>(r='pine_lock_owner_login' and
      p.proname in ('catalogue','pick','save_preferences','manual_prepare','manual_take','manual_played')))
   then raise exception 'Unexpected private bank privilege for %',r; end if;
 end loop;
 if exists(select from pg_class c where c.relnamespace='pine_lock_bank_test'::regnamespace
   and c.relkind='r' and not c.relrowsecurity)
  then raise exception 'RLS required for bank tables'; end if;
end $$;

-- An abandoned draft must be swept by either entry point.
insert into pine_lock_bank_test.manual_transfers(card_id,game,difficulty,clues,answer,expires_at)
 values('fixture-manual-1','lock-in-movie','easy',array['1','2','3','4','5','6'],'Expired',clock_timestamp()-interval '1 second');
set local role pine_lock_owner_login;
do $$
declare
 id1 constant text:='fixture-manual-1';
 id2 constant text:='fixture-manual-2';
 game constant text:='lock-in-movie';
 hints constant text[]:=array['Private one','Private two','Private three','Private four','Private five',repeat('x',300)];
 original jsonb:=pine_lock_bank_test.catalogue();
 result jsonb;
 ticket1 uuid;
 ticket2 uuid;
 bad record;
begin
 if not (original->'items' @> '[{"id":"fixture-manual-1","used":false},{"id":"fixture-manual-2","used":false}]'::jsonb)
  then raise exception 'Unexpected history before exercise'; end if;
 for bad in select * from (values
  ('unknown',game,'hard',hints,'Edit'),
  (id1,'lock-in-song','hard',hints,'Edit'),
  (id1,game,'random',hints,'Edit'),
  (id1,game,'medium',hints[1:5],'Edit'),
  (id1,game,'medium',array_append(hints,'Seven'),'Edit'),
  (id1,game,'medium',array_append(hints[1:5],null),'Edit'),
  (id1,game,'medium',array_append(hints[1:5],E'  \t '),'Edit'),
  (id1,game,'medium',array_append(hints[1:5],' PRIVATE  one '),'Edit'),
  (id1,game,'medium',array_append(hints[1:5],repeat('z',301)),'Edit'),
  (id1,game,'expert',hints,repeat('z',121)),
  (id1,game,'easy',hints,E'\t '),
  (id1,game,'easy',hints,null)
 ) inputs(card_id,variant,level,clues,answer)
 loop
  begin
   perform pine_lock_bank_test.manual_prepare(bad.card_id,bad.variant,bad.level,bad.clues,bad.answer);
   raise exception 'Invalid draft accepted';
  exception when invalid_parameter_value then null; end;
 end loop;
 ticket1:=pine_lock_bank_test.manual_prepare(id1,game,'nightmare',hints,'Edited answer');
 ticket2:=pine_lock_bank_test.manual_prepare(id1,game,'easy',hints,repeat('z',120));
 if ticket1 is null or ticket2 is null or ticket1=ticket2 or pine_lock_bank_test.catalogue() is distinct from original
  then raise exception 'Tickets must be unique and absent from the catalogue'; end if;
 if pine_lock_bank_test.manual_take(gen_random_uuid()) is not null
  then raise exception 'Unknown ticket accepted'; end if;
 result:=pine_lock_bank_test.manual_take(ticket1);
 if result is distinct from jsonb_build_object('id',id1,'game',game,'difficulty','nightmare','clues',hints,'answer','Edited answer')
  then raise exception 'Unexpected transferred draft'; end if;
 if pine_lock_bank_test.manual_take(ticket1) is not null then raise exception 'Reused ticket'; end if;
 if pine_lock_bank_test.manual_take(ticket2)->>'answer' is distinct from repeat('z',120)
  then raise exception 'Concurrent transfer lost'; end if;
 if pine_lock_bank_test.manual_played(id1,'lock-in-song') is distinct from false or
    pine_lock_bank_test.manual_played('unknown',game) is distinct from false
  then raise exception 'Incorrect game or id accepted'; end if;
 if pine_lock_bank_test.catalogue() is distinct from original then raise exception 'Preview marked a play'; end if;
 if pine_lock_bank_test.manual_played(id1,game) is distinct from true then raise exception 'Play rejected'; end if;
 if pine_lock_bank_test.manual_played(id1,game) is distinct from true then raise exception 'Repeated play rejected'; end if;
 result:=pine_lock_bank_test.catalogue();
 if not (result->'items' @> '[{"id":"fixture-manual-1","used":true},{"id":"fixture-manual-2","used":false}]'::jsonb)
   or result->'preferences' is distinct from original->'preferences'
   or pine_lock_bank_test.pick(id1)->>'answer' is distinct from 'Manual fixture 1'
  then raise exception 'Manual history or content mismatch'; end if;
 perform pine_lock_bank_test.manual_prepare(id2,game,'expert',hints,'Abandoned');
end $$;
reset role;

do $$
declare token uuid;
begin
 if exists(select from pine_lock_bank_test.manual_transfers where card_id='fixture-manual-1')
  or (select count(*) from pine_lock_bank_test.manual_history where card_id='fixture-manual-1')<>1
  then raise exception 'Expired or consumed transfer retained, or duplicate history'; end if;
 select ticket into strict token from pine_lock_bank_test.manual_transfers
  where card_id='fixture-manual-2' and expires_at between clock_timestamp()+interval '9 minutes' and clock_timestamp()+interval '10 minutes';
 update pine_lock_bank_test.manual_transfers set expires_at=clock_timestamp()-interval '1 second' where ticket=token;
 if pine_lock_bank_test.manual_take(token) is not null then raise exception 'Expired ticket accepted'; end if;
 if exists(select from pine_lock_bank_test.manual_transfers where ticket=token)
  then raise exception 'Expired draft retained'; end if;
end $$;
rollback;
