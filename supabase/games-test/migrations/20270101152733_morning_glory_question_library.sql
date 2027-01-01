-- Private Morning Glory catalogue. Keep the existing bank and immutable
-- question text in saved calendar rows. Never expose this table via PostgREST.
alter table pine_sunday.question_bank
  add column library_id uuid not null default gen_random_uuid() unique,
  add column library_revision integer not null default 1 check (library_revision>0),
  add column category text not null default 'General' check (length(btrim(category)) between 1 and 60),
  add column engines text[] not null default '{}' check (cardinality(engines)<=12),
  add column stage text not null default 'approved' check (stage in ('draft','approved','archived'));
alter table pine_sunday.question_bank alter column stage set default 'draft';
alter table pine_sunday.question_bank enable row level security;
revoke all on pine_sunday.question_bank from public, anon, authenticated, service_role, pine_calendar_draft_login;

create function pine_teaser_planner.answer_key(raw text)
 returns text language sql immutable strict set search_path='' as $fn$
  select lower(btrim(regexp_replace(normalize(raw,NFKC), '[[:space:]]+', ' ', 'g')))
$fn$;
revoke all on function pine_teaser_planner.answer_key(text) from public,anon,authenticated,service_role,pine_calendar_draft_login;

create function pine_teaser_planner.question_body(question text)
 returns text language sql immutable strict set search_path='' as $fn$
  select E'🍍 PINEAPPLE GAMES — MORNING GLORY\n\n'||question||
    E'\n\nType your guesses right here in this topic. You can guess more than once. No private messages or commands needed!'
$fn$;
revoke all on function pine_teaser_planner.question_body(text) from public,anon,authenticated,service_role,pine_calendar_draft_login;

-- Derive the exact fixed route and locking discipline from the existing
-- private planner. Keep group identifiers out of the public migration.
do $setup$
declare guard text[]; plan text; pattern text; n integer;
begin
 select pg_catalog.regexp_match(prosrc,'pg_advisory_xact_lock\(([0-9]+),([0-9]+)\)') into strict guard
  from pg_catalog.pg_proc where oid='pine_teaser_planner.store_week(jsonb,boolean)'::regprocedure;
 if guard is null then raise exception 'Review planner lock';end if;
 execute format($define$
  create function pine_teaser_planner.lock_questions() returns void language sql volatile set search_path=''
   as 'select pg_catalog.pg_advisory_xact_lock(%s,%s)'
 $define$,guard[1],guard[2]);

 -- Full test-only calendar filters are copied from the pre-existing history reader.
 select prosrc into strict plan from pg_catalog.pg_proc where oid='pine_teaser_planner.history()'::regprocedure;
 pattern:='from pine_daily_queue_test.rounds';
 n:=strpos(plan,pattern);
 if n=0 or plan not like '%chat_id=%' or plan not like '%topic_id=%' or plan not like '%round_id ~ %'
   then raise exception 'Review historical question scope';end if;
 execute format($define$
  create function pine_teaser_planner.question_usage()
  returns table (question_key text, usage text, day date)
  language sql stable set search_path='' as $lookup$
    select pine_teaser_planner.question_key(start_body),
      case when phase='cancelled' then 'cancelled'
        when phase='draft' then 'scheduled' else 'used' end,
      (to_timestamp(starts/1000.0) at time zone 'Europe/London')::date
    %s
  $lookup$
 $define$,substr(plan,n));
end $setup$;
revoke all on function pine_teaser_planner.lock_questions(), pine_teaser_planner.question_usage()
 from public,anon,authenticated,service_role,pine_calendar_draft_login;

create function pine_teaser_planner.question_rows()
returns jsonb language sql stable set search_path='' as $rows$
 with used as materialized (
  select distinct on (question_key) question_key,usage,day
    from pine_teaser_planner.question_usage()
   order by question_key,(usage='scheduled') desc,(usage='used') desc,day desc
 )
 select coalesce(jsonb_agg(jsonb_build_object(
   'id',b.library_id,'revision',b.library_revision,
   'question',substr(b.body,position(E'\n\n' in b.body)+2,
       length(b.body)-length(pine_teaser_planner.question_body(''))),
   'answer',b.solution,'variants',b.accept,'hint',b.hint,'difficulty',b.difficulty,
   'category',b.category,'engines',b.engines,'stage',b.stage,
   'usage',coalesce(u.usage,'unused'),'day',u.day)
   order by b.body,b.library_id),'[]'::jsonb)
 from pine_sunday.question_bank b
 left join used u on u.question_key=pine_teaser_planner.question_key(b.body)
$rows$;
revoke all on function pine_teaser_planner.question_rows() from public,anon,authenticated,service_role,pine_calendar_draft_login;

-- The restricted owner calendar SQL login has no table access. Its Edge
-- entry point verifies the owner's existing website identity for each call.
create function pine_teaser_planner.questions(p jsonb)
 returns jsonb language plpgsql security definer set search_path='' as $owner$
declare
 rowdata jsonb; position_in_batch integer:=0; original pine_sunday.question_bank;
 identifier uuid; updated_ids uuid[]:='{}'; aliases text[]; engine_list text[];
 expected text[]:=array['id','revision','question','answer','variants','hint','difficulty','category','engines','stage'];
 body_text text; q text; solution_text text; hint_text text; category_text text; qkey text;
 result text; usage_state text; history jsonb;
begin
 if jsonb_typeof(p) is distinct from 'object' then return '{"ok":false,"error":"invalid"}';end if;
 if p='{"action":"list"}'::jsonb then
   return jsonb_build_object('ok',true,'rows',pine_teaser_planner.question_rows());
 end if;
 if p->>'action' is distinct from 'save' or p-array['action','rows']<>'{}'::jsonb or jsonb_typeof(p->'rows') is distinct from 'array' then
   return '{"ok":false,"error":"invalid"}';
 end if;
 if jsonb_array_length(p->'rows') not between 1 and 100 then return '{"ok":false,"error":"limit"}';end if;
 perform pine_teaser_planner.lock_questions();
 select coalesce(jsonb_object_agg(k,s),'{}'::jsonb) into history
   from (select distinct on (question_key) question_key k, usage s from pine_teaser_planner.question_usage()
          order by question_key,(usage='scheduled') desc,(usage='used') desc,day desc) h;
 for rowdata in select value from jsonb_array_elements(p->'rows') loop
   position_in_batch:=position_in_batch+1;
   result:='invalid';
   if jsonb_typeof(rowdata)<>'object' or not(rowdata ?& expected) or rowdata-expected<>'{}'::jsonb
     or exists(select from jsonb_each(rowdata) x where jsonb_typeof(x.value)<>
       case when x.key='revision' then 'number' when x.key in ('engines','variants') then 'array' else 'string' end)
     or rowdata->>'revision' !~ '^(0|[1-9][0-9]{0,8})$'
     or rowdata->>'stage' not in ('draft','approved','archived') or rowdata->>'difficulty' not in ('easy','medium','hard')
      then raise exception using errcode='P0QBK';end if;
   q:=btrim(rowdata->>'question',E' \t\r\n');
   solution_text:=btrim(rowdata->>'answer');
   hint_text:=btrim(rowdata->>'hint');
   category_text:=btrim(rowdata->>'category');
   body_text:=pine_teaser_planner.question_body(q);
   qkey:=pine_teaser_planner.question_key(body_text);
   if length(q) not between 1 and 1000 or q !~ '[[:alnum:]]'
     or length(solution_text) not between 1 and 256 or length(hint_text)>1000 or length(category_text) not between 1 and 60
     or solution_text||hint_text||category_text ~ '[[:cntrl:]]'
     or length(pine_teaser_planner.answer_key(solution_text)) not between 1 and 256
     or pine_teaser_planner.answer_key(solution_text) like '/%'
     or jsonb_array_length(rowdata->'variants')>20 or jsonb_array_length(rowdata->'engines')>12
     or exists(select from jsonb_array_elements((rowdata->'engines')||(rowdata->'variants')) e where jsonb_typeof(e)<>'string')
      then raise exception using errcode='P0QBK';end if;
   engine_list:=array(select value from jsonb_array_elements_text(rowdata->'engines'));
   aliases:=array(select btrim(value) from jsonb_array_elements_text(rowdata->'variants'));
   if exists(select from unnest(engine_list) t where t !~ '^[A-Za-z0-9_.:-]{1,96}$')
      or cardinality(engine_list)<>(select count(distinct e) from unnest(engine_list) e)
      or exists(select from unnest(aliases) t where length(t) not between 1 and 256 or t ~ '[[:cntrl:]]'
       or length(pine_teaser_planner.answer_key(t)) not between 1 and 256 or pine_teaser_planner.answer_key(t) like '/%')
      or cardinality(aliases)+1<>(select count(distinct pine_teaser_planner.answer_key(x)) from unnest(array_prepend(solution_text,aliases)) x)
        then raise exception using errcode='P0QBK';end if;
   identifier:=null;
   if rowdata->>'id'='' then
     if rowdata->>'revision'<>'0' or rowdata->>'stage'='archived' then raise exception using errcode='P0QBK';end if;
   else
     identifier:=(rowdata->>'id')::uuid;
     select * into original from pine_sunday.question_bank where library_id=identifier for update;
     if not found or original.library_revision<>(rowdata->>'revision')::integer or identifier=any(updated_ids)
      then result:='conflict';raise exception using errcode='P0QBK';end if;
     usage_state:=history->>pine_teaser_planner.question_key(original.body);
     if (usage_state is not null and
       (original.body<>body_text or original.solution<>solution_text or original.accept<>aliases or original.hint<>hint_text))
       or (usage_state='scheduled' and (original.difficulty<>rowdata->>'difficulty' or original.stage<>rowdata->>'stage'))
       then result:='locked';raise exception using errcode='P0QBK';end if;
     updated_ids:=array_append(updated_ids,identifier);
   end if;
   if exists(select from pine_sunday.question_bank b where b.library_id is distinct from identifier and
        pine_teaser_planner.question_key(b.body)=qkey)
      or ((history ? qkey) and (identifier is null or pine_teaser_planner.question_key(original.body)<>qkey))
     then result:='duplicate';raise exception using errcode='P0QBK';end if;
   if identifier is null then
     insert into pine_sunday.question_bank(body,solution,accept,hint,difficulty,category,engines,stage)
       values(body_text,solution_text,aliases,hint_text,rowdata->>'difficulty',category_text,engine_list,rowdata->>'stage');
   else
     update pine_sunday.question_bank set body=body_text,solution=solution_text,accept=aliases,
       hint=hint_text,difficulty=rowdata->>'difficulty',category=category_text,engines=engine_list,
       stage=rowdata->>'stage',library_revision=library_revision+1 where library_id=identifier;
   end if;
 end loop;
 return jsonb_build_object('ok',true,'rows',pine_teaser_planner.question_rows());
exception
 when sqlstate 'P0QBK' then return jsonb_build_object('ok',false,'error',result,'row',position_in_batch);
 when unique_violation then return jsonb_build_object('ok',false,'error','duplicate','row',position_in_batch);
 when lock_not_available then return jsonb_build_object('ok',false,'error','conflict');
 when data_exception or check_violation or not_null_violation or program_limit_exceeded
  then return jsonb_build_object('ok',false,'error','invalid','row',position_in_batch);
end $owner$;
revoke all on function pine_teaser_planner.questions(jsonb) from public,anon,authenticated,service_role;
grant execute on function pine_teaser_planner.questions(jsonb) to pine_calendar_draft_login;

-- Keep the existing scheduler, clock, guards, cadence and chat routing.
-- Patch fixed anchors only. An unexpected deployed definition aborts the migration.
do $patch$
declare
 item record; definition text;
begin
 for item in select * from (values
   ('pine_sunday.teasers_pick(date,jsonb)',
    'from pine_sunday.question_bank k where not exists(',
    'from pine_sunday.question_bank k where k.stage=''approved'' and not exists('),
   ('pine_sunday.teasers_pick(date,jsonb)',
    '''hint_times'',array[pine_sunday.at_ms(d,''08:30'')]',
    '''hint_times'',case when b.hint='''' then array[]::bigint[] else array[pine_sunday.at_ms(d,''08:30'')] end'),
   ('pine_sunday.teasers_pick(date,jsonb)',
    '''hints'',array[b.hint]',
    '''hints'',case when b.hint='''' then array[]::text[] else array[b.hint] end'),
   ('pine_daily_queue_test.accept_guess(text,bigint,bigint,integer,text,bigint,text)',
    'p_guess=r.answer or p_guess=any(r.variants)',
    'p_guess=pine_teaser_planner.answer_key(r.answer) or exists(select from unnest(r.variants) a where p_guess=pine_teaser_planner.answer_key(a))')
 ) edit(signature,anchor,replacement)
 loop
  select pg_catalog.pg_get_functiondef(item.signature::regprocedure) into strict definition;
  if length(definition)-length(replace(definition,item.anchor,''))<>length(item.anchor)
    then raise exception 'Review private planner source %',item.signature;end if;
  execute replace(definition,item.anchor,item.replacement);
 end loop;
 if exists(select from pine_sunday.question_bank b where b.body<>pine_teaser_planner.question_body(
   substr(b.body,position(E'\n\n' in b.body)+2,length(b.body)-length(pine_teaser_planner.question_body('')))))
   then raise exception 'Unexpected question wrapper';end if;
end $patch$;

create index if not exists morning_question_key_lookup on pine_sunday.question_bank using hash (pine_teaser_planner.question_key(body));
