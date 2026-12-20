-- Synthetic import, real role checks. Neither booking nor preferences survive.
begin;
insert into pine_lock_bank_test.cards values
 ('movie-01','lock-in-movie','Fixture film',array['Alt film'],
  array['I1','I2','I3','I4','I5','I6','I7','I8','I9','I10'],array['D1','D2','D3','D4','D5','D6']);
do $$
declare r text;
begin
 foreach r in array array['anon','authenticated','service_role','pine_teaser_worker','pine_lock_owner_login'] loop
  if has_table_privilege(r,'pine_lock_bank_test.cards','SELECT,UPDATE,DELETE,INSERT,TRUNCATE') or
   has_table_privilege(r,'pine_lock_bank_test.defaults','SELECT,UPDATE,DELETE,INSERT,TRUNCATE') or
   has_schema_privilege(r,'pine_lock_bank_test','USAGE')<>(r='pine_lock_owner_login') or
   exists(select from pg_proc p where p.pronamespace='pine_lock_bank_test'::regnamespace and
    has_function_privilege(r,p.oid,'EXECUTE')<>(r='pine_lock_owner_login' and p.proname in ('catalogue','pick','save_preferences')))
   then raise exception 'Unexpected privilege for %',r; end if;
 end loop;
end $$;
set local role pine_lock_owner_login;
do $$
declare b jsonb:=pine_lock_bank_test.catalogue(); prefs jsonb:=b->'preferences'; x jsonb; v integer:=(prefs->>'revision')::int;
begin
 if b->'items' is null or not (b->'items' @> '[{"id":"movie-01","used":false}]'::jsonb)
  or (b->'items')::text like '%Alt film%' or pine_lock_bank_test.pick('movie-01')->'direct'->>3<>'D4'
  or pine_lock_bank_test.pick('missing') is not null then raise exception 'Invalid bank selection'; end if;
 x:=pine_lock_bank_test.save_preferences(v,'random',false,'{"lock-in-song":"expert"}');
 if x is distinct from pine_lock_bank_test.catalogue()->'preferences' or x->>'difficulty'<>'random'
  or x->'byGame'->>'lock-in-song'<>'expert' or (x->>'revision')::int<>v+1 then raise exception 'Failed to persist preferences'; end if;
 begin perform pine_lock_bank_test.save_preferences(v,'easy',false,'{}'); raise exception 'Stale write accepted';
 exception when exclusion_violation then null; end;
 begin perform pine_lock_bank_test.save_preferences(v+1,'expert',true,'{"other":"easy"}'); raise exception 'Bad game accepted';
 exception when invalid_parameter_value then null; end;
 begin perform pine_lock_bank_test.save_preferences(v+1,'test',true,'{}'); raise exception 'Bad level accepted';
 exception when invalid_parameter_value then null; end;
 if (pine_lock_bank_test.catalogue()->'items') is distinct from b->'items' then raise exception 'Preferences changed bank content'; end if;
end $$;
rollback;
