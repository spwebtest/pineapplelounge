-- Use the existing owner-only unassigned Content bank. Only add draft
-- questions or adjust engine tags. No game, old round or status is replaced.
create function pine_bot_hub.question_stamp(q text, a text) returns jsonb
language sql immutable strict set search_path='' as $f$
 select jsonb_build_array(
  lower(btrim(regexp_replace(q,'[[:space:]]+',' ','g'))),
  lower(btrim(regexp_replace(a,'[[:space:]]+',' ','g'))))
$f$;
revoke all on function pine_bot_hub.question_stamp(text,text) from public,anon,authenticated,service_role;

create function pine_bot_hub.question_content(p jsonb) returns jsonb
language plpgsql set search_path='' as $f$
declare
 a text:=p->>'action'; dest text:=p->>'engine';
 allowed constant text[]:=array[
  'quiz','puzzle','wordplay','lockin','memory','estimation','creative','connections',
  'prediction','bluff','challenge','mission','risk','auction','race','adventure','treasure',
  'square','wordle','ladder','code','fortunes','wheel','catchphrase','notes','hot-cold',
  'horse-racing','polo','versus','match','deal','deal-teams','size','dice','message'
 ];
 invalid constant jsonb:='{"ok":false,"error":"Check the selected questions and engine."}';
 stale constant jsonb:='{"ok":false,"error":"Content changed. Refresh and check the selection."}';
 source jsonb; batch jsonb; item jsonb; matched jsonb; selected jsonb;
 ids jsonb; stamp jsonb; pos integer; had_source boolean; changed int:=0; q text; ans text;
begin
 if jsonb_typeof(p) is distinct from 'object' or a is null then return invalid; end if;
 if a='list' and p='{"action":"list"}'::jsonb then
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',r->>'id','question',r->>'question','answer',r->>'answer',
    'category',coalesce(r->>'topic',''),
    'difficulty',case lower(r->>'difficulty') when 'easy' then 'easy' when 'hard' then 'hard' else 'medium' end,
    'engines',coalesce((select jsonb_agg(e) from jsonb_array_elements_text(
      case when jsonb_typeof(r->'question_engines')='array' then r->'question_engines' else '[]'::jsonb end) as tag(e)
      where e=any(allowed)),'[]'::jsonb),
    'hint',coalesce(r->>'hint',''),
    'variants',case when jsonb_typeof(r->'variants')='array' then r->'variants' else '[]'::jsonb end,
    'stage',case r->>'status' when 'Ready' then 'approved' when 'Used' then 'approved'
       when 'Archived' then 'archived' else 'draft' end,
    'usage',case when r->>'status'='Used' then 'used' else 'unused' end
  ) order by ord),'[]'::jsonb) into source
  from public.game_library g cross join lateral jsonb_array_elements(g.rounds) with ordinality as t(r,ord)
  where g.game_id='unassigned-content' and r->>'content_type'='Questions'
    and jsonb_typeof(r->'id')='string' and btrim(r->>'id')<>'' and jsonb_typeof(r->'question')='string'
    and jsonb_typeof(r->'answer')='string' and btrim(r->>'question')<>'' and btrim(r->>'answer')<>'';
  return jsonb_build_object('ok',true,'rows',source);
 end if;
 if a not in ('assign','remove') or dest is null or not (dest=any(allowed) or (a='assign' and dest='unassigned-content'))
   or (p-array['action','engine','rows']) <> '{}'::jsonb or jsonb_typeof(p->'rows') is distinct from 'array'
   then return invalid; end if;
 batch:=p->'rows';
 if jsonb_array_length(batch) not between 1 and 100 or octet_length(batch::text)>3500000 then return invalid;end if;
 -- Validate the entire request before taking any locks or writing data.
 for item in select value from jsonb_array_elements(batch) loop
  if jsonb_typeof(item) is distinct from 'object' or not (item ?& array['bank','id','question','answer'])
     or coalesce(item->>'bank','') not in ('teaser','quickie','content')
     or jsonb_typeof(item->'id') is distinct from 'string' or char_length(btrim(item->>'id')) not between 1 and 128
     or jsonb_typeof(item->'question') is distinct from 'string' or (item->>'question')!~'[^[:space:]]'
     or jsonb_typeof(item->'answer') is distinct from 'string' or (item->>'answer')!~'[^[:space:]]'
     then return invalid;end if;
  if a='assign' and item->>'bank'<>'content' then
   if char_length(item->>'question')>1000 or char_length(item->>'answer')>256
     or coalesce(item->>'difficulty','') not in ('easy','medium','hard')
     or coalesce(jsonb_typeof(item->'category'),'string')<>'string' or char_length(item->>'category')>60
     or coalesce(jsonb_typeof(item->'hint'),'string')<>'string' or char_length(item->>'hint')>1000
     or coalesce(jsonb_typeof(item->'variants'),'array')<>'array'
     then return invalid;end if;
   if jsonb_array_length(item->'variants')>20 or exists (
     select from jsonb_array_elements(item->'variants') v where jsonb_typeof(v)<>'string'
       or char_length(btrim(v#>>'{}')) not between 1 and 256) then return invalid;end if;
  end if;
 end loop;
 perform pg_advisory_xact_lock(814,20270101);
 select rounds into source from public.game_library where game_id='unassigned-content' for update;
 had_source:=found;
 if not had_source then source:='[]'::jsonb;end if;
 if jsonb_typeof(source) is distinct from 'array' then return stale;end if;
 for item in select value from jsonb_array_elements(batch) loop
  q:=btrim(item->>'question'); ans:=btrim(item->>'answer'); stamp:=pine_bot_hub.question_stamp(q,ans);
  select (ord-1)::int,r into pos,matched
   from jsonb_array_elements(source) with ordinality as t(r,ord)
   where r->>'content_type'='Questions' and pine_bot_hub.question_stamp(r->>'question',r->>'answer')=stamp
    and (item->>'bank'<>'content' or r->>'id'=item->>'id') order by ord limit 1;
  if not found then
    if item->>'bank'='content' then return stale;end if;
    if a='remove' then continue;end if;
    selected:=jsonb_build_object('id',gen_random_uuid()::text,'title',left(q,85),'content_type','Questions',
      'media','[]'::jsonb,'options','','puzzle_style','','topic',btrim(coalesce(item->>'category','')),
      'difficulty',initcap(item->>'difficulty'),'question',q,'answer',ans,
      'hint',btrim(coalesce(item->>'hint','')),'variants',coalesce(item->'variants','[]'::jsonb),
      'status','Draft','question_engines',case when dest='unassigned-content' then '[]'::jsonb else jsonb_build_array(dest) end);
    source:=source||jsonb_build_array(selected);
  else
    ids:=coalesce(matched->'question_engines','[]'::jsonb);
    if jsonb_typeof(ids)<>'array' then return stale;end if;
    if a='remove' then
      if not (ids ? dest) then continue;end if;
      ids:=ids-dest;
    else
      if dest='unassigned-content' or ids ? dest then continue;end if;
      ids:=ids||jsonb_build_array(dest);
    end if;
    source:=jsonb_set(source,array[pos::text],matched||jsonb_build_object('question_engines',ids));
  end if;
  changed:=changed+1;
 end loop;
 if changed>0 then
  if had_source then update public.game_library set rounds=source where game_id='unassigned-content';
  else insert into public.game_library(game_id,rounds) values('unassigned-content',source);end if;
 end if;
 return jsonb_build_object('ok',true,case when a='assign' then 'added' else 'removed' end,changed,
   'skipped',jsonb_array_length(batch)-changed);
exception when unique_violation or lock_not_available or serialization_failure then return stale;
 when data_exception or check_violation then return invalid;
end $f$;
revoke all on function pine_bot_hub.question_content(jsonb) from public,anon,authenticated,service_role;
create function pine_bot_hub.question_content_owner(p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $f$
begin
 if pine_bot_hub.can_manage_commands() is not true then raise insufficient_privilege;end if;
 return pine_bot_hub.question_content(p);
end $f$;
create function public.pine_question_content_v1(p jsonb) returns jsonb
language sql security invoker set search_path='' as $f$select pine_bot_hub.question_content_owner(p)$f$;
revoke all on function pine_bot_hub.question_content_owner(jsonb),public.pine_question_content_v1(jsonb) from public,anon,service_role;
grant execute on function pine_bot_hub.question_content_owner(jsonb),public.pine_question_content_v1(jsonb) to authenticated;
