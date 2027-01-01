-- Run with the schema in place. Every write is rolled back, including the
-- temporary game, template, fake Saved poll and catalogue assignments.
begin;
set local statement_timeout='10s';
set local lock_timeout='2s';
do $test$
declare
 before_count int; dest text; existing jsonb; after_assign jsonb; original jsonb;
 q jsonb:='{"type":"open","question":"Test fixture?","answer":"Yes","options":[],"seconds":15}';
 vote jsonb:='{"type":"poll","question":"Red or blue?","answer":"","options":["Red","Blue"],"seconds":120}';
 tf jsonb:='{"type":"true-false","question":"A test?","answer":"True","options":["True","False"],"seconds":600}';
 item jsonb; g jsonb; result jsonb; saved jsonb; tpl jsonb; command jsonb; identifier text; fixture_id text:=gen_random_uuid()::text;
begin
 if has_function_privilege('anon','public.pine_mixed_library_v1(jsonb)','execute')
   or has_function_privilege('service_role','public.pine_mixed_library_v1(jsonb)','execute')
   or not has_function_privilege('authenticated','public.pine_mixed_library_v1(jsonb)','execute')
   or has_function_privilege('authenticated','pine_bot_hub.mixed_library_control(jsonb)','execute')
   or has_table_privilege('authenticated','pine_bot_hub.mixed_games','SELECT')
   or has_table_privilege('anon','pine_bot_hub.mixed_games','INSERT')
   or not (select relrowsecurity from pg_class where oid='pine_bot_hub.mixed_games'::regclass)
   then raise exception 'Unexpected permissions';end if;
 begin
  perform public.pine_mixed_library_v1('{"action":"list"}');
  raise exception 'Missing owner check';
 exception when insufficient_privilege then null;end;
 result:=pine_bot_hub.mixed_library_control('{"action":"catalogue"}');
 if jsonb_array_length(result->'rows')=0 or exists(select from jsonb_array_elements(result->'rows') r
   where r->>'id'='unassigned-content' or r->>'id' like 'format-%' or not (r ?& array['id','name']))
   then raise exception 'Missing or invalid catalogue';end if;
 select g0.game_id,lib.rounds into strict dest,existing from public.game_catalogue g0 inner join public.game_library lib on lib.game_id=g0.game_id
   where g0.game_id not like 'format-%' and g0.game_id<>'unassigned-content' limit 1;
 select rounds into strict original from public.game_library where game_id='unassigned-content';
 update public.game_library set rounds=rounds||jsonb_build_array(jsonb_build_object('id',fixture_id,'content_type','Polls',
  'question','Example?','options',E'Left\r\nRight\n','status','Ready','answer','Right'),
  jsonb_build_object('id',fixture_id,'content_type','Questions','question','Ignored?','options',E'Left\nRight'))
  where game_id='unassigned-content';
 result:=pine_bot_hub.mixed_library_control('{"action":"polls"}');
 if (select count(*) from jsonb_array_elements(result->'rows') row where row->>'id'=fixture_id)<>1 or not exists(
  select from jsonb_array_elements(result->'rows') row where row->>'id'=fixture_id and row->'options'='["Left","Right"]'::jsonb
    and row->>'stage'='approved' and row->>'answer'='Right' and row->>'usage'='unused')
  then raise exception 'Saved poll parsing';end if;
 update public.game_library set rounds=original where game_id='unassigned-content';
 before_count:=jsonb_array_length(pine_bot_hub.mixed_library_control('{"action":"list"}')->'rows');
 g:=jsonb_build_object('id','','revision',0,'kind','game','title','Mixed fixture','mode','bot',
   'rounds',jsonb_build_array(q,vote,tf,vote||'{"answer":"Red"}'::jsonb));
 for item in select value from jsonb_array_elements(jsonb_build_array(
  q||'{"answer":"line\ntwo"}',q||'{"question":"line\rtwo"}',
  q||'{"type":"other"}',q||'{"seconds":14}',q||'{"seconds":601}',q||'{"seconds":30.5}',q||'{"seconds":"30"}',
  q||'{"answer":""}',q||'{"question":"  "}',q||'{"question":null}',q||'{"options":["x"]}',q||'{"extra":true}',
  vote||'{"options":["One"]}',vote||'{"options":[" YES ","yes"]}',vote||'{"options":["left","  "]}',
  vote||'{"options":["Yes",false]}',vote||'{"options":["Yes","N\no"]}',vote||'{"answer":"Green"}',
  vote||jsonb_build_object('question',repeat('Q',301)),vote||jsonb_build_object('options',jsonb_build_array(repeat('q',101),'a')),
  vote||jsonb_build_object('options',(select jsonb_agg(n::text) from generate_series(1,13)n)),
  tf||'{"answer":"Maybe"}',tf||'{"options":["False","True"]}',tf-'options',q-'seconds',q||'{"question":[]}'
 )) loop
  result:=pine_bot_hub.mixed_library_control(jsonb_build_object('action','save','game',
    g||jsonb_build_object('rounds',jsonb_build_array(q,item))));
  if result is distinct from '{"ok":false,"error":"invalid","row":2}'::jsonb then raise exception 'Malformed round allowed % %',item,result;end if;
 end loop;
 if pine_bot_hub.mixed_invalid_round(jsonb_build_array(vote||jsonb_build_object('question',repeat('x',301))),'game','manual') is not null
  then raise exception 'Manual poll checks';end if;
 if (pine_bot_hub.mixed_library_control(jsonb_build_object('action','save','game',g||'{"kind":"template"}'::jsonb))->>'error')
   is distinct from 'invalid' then raise exception 'Content stored in a template';end if;
 if jsonb_array_length(pine_bot_hub.mixed_library_control('{"action":"list"}')->'rows')<>before_count then raise exception 'Validation saved partial data';end if;
 result:=pine_bot_hub.mixed_library_control(jsonb_build_object('action','save','game',g));
 identifier:=result->>'id';
 select entry into strict saved from jsonb_array_elements(result->'rows') entry where entry->>'id'=identifier;
 if saved->'rounds' is distinct from g->'rounds' or saved->>'revision'<>'1' or saved->>'archived'<>'false' then raise exception 'Mixed save';end if;
 command:=jsonb_build_object('id',identifier,'revision',1,'gameId',dest,'action','assign');
 if pine_bot_hub.mixed_library_control(command||'{"gameId":"unassigned-content"}')->>'error' is distinct from 'invalid'
   or pine_bot_hub.mixed_library_control(command||'{"gameId":"format-fake"}')->>'error' is distinct from 'invalid'
   or pine_bot_hub.mixed_library_control(command||'{"gameId":"not-a-game-in-this-catalogue-123"}')->>'error' is distinct from 'invalid'
   then raise exception 'Invalid destination';end if;
 result:=pine_bot_hub.mixed_library_control(command);
 if result is distinct from '{"ok":true,"added":4,"skipped":0}'::jsonb then raise exception 'First assignment %',result;end if;
 select rounds into after_assign from public.game_library where game_id=dest;
 if after_assign->-4->>'question' is distinct from q->>'question' or after_assign->-3->>'status' is distinct from 'Draft'
   or after_assign->-3->>'content_type' is distinct from 'Polls' or after_assign->-3->>'options' is distinct from E'Red\nBlue'
   or after_assign->-2->>'options' is distinct from E'True\nFalse' or after_assign->-2->>'seconds' is distinct from '600'
   or after_assign->-1->>'answer' is distinct from 'Red' or after_assign-(-1)-(-1)-(-1)-(-1) is distinct from existing
   then raise exception 'Assignment order or fields';end if;
 if pine_bot_hub.mixed_library_control(command) is distinct from '{"ok":true,"added":0,"skipped":4}'::jsonb
   then raise exception 'Repeat assignment';end if;
 result:=pine_bot_hub.mixed_library_control(jsonb_build_object('action','save','game',saved||'{"title":"New title"}'::jsonb));
 if (select revision from pine_bot_hub.mixed_games where id=identifier::uuid)<>2 or result->>'id' is distinct from identifier
   then raise exception 'Revised title';end if;
 if pine_bot_hub.mixed_library_control(jsonb_build_object('action','save','game',saved))->>'error' is distinct from 'conflict'
   or pine_bot_hub.mixed_library_control(command)->>'error' is distinct from 'conflict' then raise exception 'Stale revision accepted';end if;
 if pine_bot_hub.mixed_library_control(jsonb_build_object('id',identifier,'action','archive','revision',2))->>'ok' is distinct from 'true'
   or pine_bot_hub.mixed_library_control(command||'{"revision":3}')->>'error' is distinct from 'conflict'
   or pine_bot_hub.mixed_library_control(jsonb_build_object('id',identifier,'action','restore','revision',3))->>'ok' is distinct from 'true'
   or pine_bot_hub.mixed_library_control(command||'{"revision":4}')->>'skipped' is distinct from '4'
   then raise exception 'Archive, restore or assigning same content after restore';end if;
 if (select rounds from public.game_library where game_id=dest) is distinct from after_assign
    or (select rounds from public.game_library where game_id='unassigned-content') is distinct from original
   then raise exception 'Edited an existing copy';end if;
 tpl:=g||jsonb_build_object('kind','template','rounds',(select jsonb_agg(v||'{"question":"","answer":"","options":[]}'::jsonb)
   from jsonb_array_elements(g->'rounds') v));
 result:=pine_bot_hub.mixed_library_control(jsonb_build_object('action','save','game',tpl));
 if result->>'ok' is distinct from 'true' or pine_bot_hub.mixed_library_control(command||jsonb_build_object('id',result->>'id'))->>'error'
   is distinct from 'invalid' then raise exception 'Template save or assignment';end if;
 for n in 100..101 loop
  result:=pine_bot_hub.mixed_library_control(jsonb_build_object('action','save','game',
   g||jsonb_build_object('rounds',(select jsonb_agg(q||jsonb_build_object('question','Fixture '||v)) from generate_series(1,n)v))));
  if result->>'ok' is distinct from (n=100)::text then raise exception 'Round limit %',n;end if;
 end loop;
end $test$;
select 'Mixed game storage checks passed' as status;
rollback;
