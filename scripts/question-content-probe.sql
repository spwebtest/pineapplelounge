-- Run in a transaction, after the migration, and roll back. No external calls.
do $probe$
declare old_rows jsonb; first_row jsonb; added jsonb; result jsonb;
 q jsonb:='{"id":"fixture","bank":"teaser","question":"Fixture   test review","answer":"Placeholder","hint":"Sample","variants":["alternate"],"category":"Testing","difficulty":"hard"}';
begin
 select rounds into old_rows from public.game_library where game_id='unassigned-content';
 result:=pine_bot_hub.question_content('{"action":"list"}');
 if result->>'ok' is distinct from 'true' then raise exception 'list';end if;
 first_row:=result#>'{rows,0}';
 result:=pine_bot_hub.question_content(jsonb_build_object('action','assign','engine','quiz','rows',jsonb_build_array(q,q||'{"question":"   fixture TEST review"}')));
 if result is distinct from '{"ok":true,"added":1,"skipped":1}'::jsonb then raise exception 'assign + skip';end if;
 added:=pine_bot_hub.question_content('{"action":"list"}')#>'{rows,-1}';
 if added->>'stage' is distinct from 'draft' or added->'engines' is distinct from '["quiz"]'::jsonb or added->>'difficulty' is distinct from 'hard' or added->'variants' is distinct from q->'variants' then raise exception 'bad copy';end if;
 result:=pine_bot_hub.question_content(jsonb_build_object('action','assign','engine','puzzle','rows',jsonb_build_array(added||'{"bank":"content"}'::jsonb)));
 if result->>'added' is distinct from '1' then raise exception 'link existing';end if;
 result:=pine_bot_hub.question_content(jsonb_build_object('action','assign','engine','unknown','rows',jsonb_build_array(q)));
 if result->>'ok' is distinct from 'false' then raise exception 'bad engine';end if;
 result:=pine_bot_hub.question_content(jsonb_build_object('action','assign','engine','quiz','rows',jsonb_build_array(q||'{"question":"New"}'::jsonb,added||'{"bank":"content","id":"stale"}'::jsonb)));
 if result->>'ok' is distinct from 'false' then raise exception 'stale accepted';end if;
 result:=pine_bot_hub.question_content(jsonb_build_object('action','remove','engine','quiz','rows',jsonb_build_array(q)));
 if result is distinct from '{"ok":true,"removed":1,"skipped":0}'::jsonb or
  (pine_bot_hub.question_content('{"action":"list"}')#>'{rows,-1,engines}') is distinct from '["puzzle"]'::jsonb then raise exception 'untag';end if;
 if old_rows is not null and (select rounds-(-1) from public.game_library where game_id='unassigned-content') is distinct from old_rows then raise exception 'changed existing';end if;
 if has_function_privilege('anon','public.pine_question_content_v1(jsonb)','execute') or has_function_privilege('authenticated','pine_bot_hub.question_content(jsonb)','execute') then raise exception 'grant';end if;
 begin
  perform public.pine_question_content_v1('{"action":"list"}');
  raise exception 'non-owner unexpectedly succeeded';
 exception when insufficient_privilege then null;end;
end $probe$;
select 'Content checks passed' as test;
