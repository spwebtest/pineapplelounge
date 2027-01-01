-- Website project. Games are private snapshots, independent of the source
-- question banks. Templates store format and duration only. None of these
-- operations start games, schedule messages or change release settings.
create table pine_bot_hub.mixed_games (
 id uuid primary key default gen_random_uuid(),
 revision integer not null default 1 check (revision>0),
 title text not null check (char_length(title) between 1 and 100),
 kind text not null check (kind in ('game','template')),
 mode text not null check (mode in ('manual','bot')),
 rounds jsonb not null check (jsonb_typeof(rounds)='array' and jsonb_array_length(rounds) between 1 and 100),
 archived boolean not null default false,
 updated_at timestamptz not null default clock_timestamp()
);
alter table pine_bot_hub.mixed_games enable row level security;
revoke all on pine_bot_hub.mixed_games from public,anon,authenticated,service_role;

-- Return the first invalid round number, or null on success.
create function pine_bot_hub.mixed_invalid_round(items jsonb,kind text,mode text)
returns integer language plpgsql immutable set search_path='' as $check$
declare
 r jsonb; n integer:=0; t text; q text; a text; opts jsonb;
 fields constant text[]:=array['type','question','answer','options','seconds'];
begin
 if jsonb_typeof(items) is distinct from 'array' then return 0;end if;
 if jsonb_array_length(items) not between 1 and 100 then return 0;end if;
 for r in select value from jsonb_array_elements(items) loop
  n:=n+1;
  if jsonb_typeof(r)<>'object' or not (r ?& fields) or r-fields<>'{}'::jsonb or
     jsonb_typeof(r->'type')<>'string' or jsonb_typeof(r->'question')<>'string' or
     jsonb_typeof(r->'answer')<>'string' or jsonb_typeof(r->'options')<>'array' or
     jsonb_typeof(r->'seconds')<>'number' or r->>'seconds'!~'^[1-9][0-9]{1,2}$'
   then return n;end if;
  t:=r->>'type'; q:=r->>'question'; a:=r->>'answer'; opts:=r->'options';
  if t not in ('open','poll','true-false') or (r->>'seconds')::int not between 15 and 600
   then return n;end if;
  if kind='template' then
   if q<>'' or a<>'' or opts<>'[]'::jsonb then return n;end if;
   continue;
  end if;
  if q!~'[^[:space:]]' or char_length(q)>1000 or char_length(a)>256 or
    translate(q,E'\n\t','')~'[[:cntrl:]]' or a~'[[:cntrl:]]' or
    (mode='bot' and t<>'open' and char_length(q)>300) then return n;end if;
  if t='open' then
   if a!~'[^[:space:]]' or opts<>'[]'::jsonb then return n;end if;
  elsif t='true-false' then
   if opts<>'["True","False"]'::jsonb or a not in ('True','False') then return n;end if;
  else
   if jsonb_array_length(opts) not between 2 and 12
      or (a<>'' and not (opts ? a))
      or exists(select from jsonb_array_elements(opts) v where jsonb_typeof(v)<>'string'
        or char_length(v#>>'{}') not between 1 and 100 or v#>>'{}'~'[[:cntrl:]]' or v#>>'{}'!~'[^[:space:]]')
      or (select count(distinct lower(btrim(regexp_replace(v,'[[:space:]]+',' ','g'))))
           from jsonb_array_elements_text(opts) v)<>jsonb_array_length(opts)
    then return n;end if;
  end if;
 end loop;
 return null;
end $check$;
revoke all on function pine_bot_hub.mixed_invalid_round(jsonb,text,text) from public,anon,authenticated,service_role;

-- Only server-side owner operations can call these private functions.
create function pine_bot_hub.mixed_library_control(p jsonb)
returns jsonb language plpgsql set search_path='' as $run$
declare
 op text:=p->>'action'; obj jsonb; source pine_bot_hub.mixed_games%rowtype;
 ident uuid; expected integer; n integer:=0; dest text; item jsonb; candidate jsonb;
 original jsonb; appended jsonb:='[]'::jsonb; result jsonb; options_text text; had_source boolean; changed int:=0;
 invalid constant jsonb:='{"ok":false,"error":"invalid"}';
 conflict constant jsonb:='{"ok":false,"error":"conflict"}';
 unavailable constant jsonb:='{"ok":false,"error":"unavailable"}';
begin
 if jsonb_typeof(p) is distinct from 'object' or jsonb_typeof(p->'action') is distinct from 'string'
  or octet_length(p::text)>1250000 then return invalid;end if;
 if p='{"action":"catalogue"}'::jsonb then
  select coalesce(jsonb_agg(jsonb_build_object('id',game_id,'name',title) order by lower(title),game_id),'[]'::jsonb)
   into result from public.game_catalogue where game_id~'^[a-z0-9-]+$' and game_id<>'unassigned-content' and game_id not like 'format-%';
  return jsonb_build_object('ok',true,'rows',result);
 elsif p='{"action":"polls"}'::jsonb then
  -- Read only Polls from the existing unassigned bank. Older rows store
  -- options one per line. Keep their order and never write them back here.
  select coalesce(jsonb_agg(jsonb_build_object(
   'id',r->>'id','question',r->>'question','answer',coalesce(r->>'answer',''),
   'options',(select coalesce(jsonb_agg(btrim(v) order by pos),'[]'::jsonb)
     from jsonb_array_elements_text(case when jsonb_typeof(r->'options')='array' then r->'options'
       else to_jsonb(regexp_split_to_array(coalesce(r->>'options',''),E'[\\r\\n]+')) end)
       with ordinality vals(v,pos) where v~'[^[:space:]]'),
   'category',coalesce(r->>'topic',''),
   'stage',case r->>'status' when 'Archived' then 'archived' when 'Ready' then 'approved'
       when 'Used' then 'approved' else 'draft' end,
   'usage',case r->>'status' when 'Used' then 'used' else 'unused' end
  ) order by ord),'[]'::jsonb) into result
  from public.game_library lib cross join lateral jsonb_array_elements(lib.rounds) with ordinality entries(r,ord)
  where lib.game_id='unassigned-content' and r->>'content_type'='Polls'
    and jsonb_typeof(r->'id')='string' and btrim(r->>'id')<>''
    and jsonb_typeof(r->'question')='string' and btrim(r->>'question')<>'';
  -- The poll builder stores single-answer quizzes with a zero-based index.
  -- Attendance is managed separately. Never copy recipients, votes or IDs
  -- belonging to other owners, or infer that an older poll was unused.
  select result||coalesce(jsonb_agg(jsonb_build_object(
   'id','tg-'||t.id::text,'question',t.question,'answer',coalesce(t.options->>t.correct_option,''),
   'options',t.options,'category','Poll Builder','stage','draft','usage',null
  ) order by t.updated_at desc,t.id),'[]'::jsonb) into result
  from public.telegram_poll_library t
  where t.owner_id=(select auth.uid()) and t.multiple_answers is false and t.kind in ('regular','quiz')
    and not exists(select from jsonb_array_elements(t.options) opt where jsonb_typeof(opt)<>'string');
  return jsonb_build_object('ok',true,'rows',result);
 elsif op='save' then
  if p-'action'-'game'<>'{}'::jsonb or jsonb_typeof(p->'game') is distinct from 'object'
   then return invalid;end if;
  obj:=p->'game';
  if not (obj ?& array['id','revision','kind','title','mode','rounds'])
    or obj-array['id','revision','kind','title','mode','rounds','archived']<>'{}'::jsonb
    or (obj ? 'archived' and obj->'archived'<>'false'::jsonb)
    or jsonb_typeof(obj->'id')<>'string' or jsonb_typeof(obj->'revision')<>'number'
    or obj->>'revision'!~'^(0|[1-9][0-9]{0,8})$'
    or jsonb_typeof(obj->'title')<>'string' or char_length(obj->>'title') not between 1 and 100
    or obj->>'title'!~'[^[:space:]]' or obj->>'title'~'[[:cntrl:]]'
    or coalesce(obj->>'kind','') not in ('game','template') or coalesce(obj->>'mode','') not in ('manual','bot')
   then return invalid;end if;
  n:=pine_bot_hub.mixed_invalid_round(obj->'rounds',obj->>'kind',obj->>'mode');
  if n=0 then return invalid;elsif n is not null then return invalid||jsonb_build_object('row',n);end if;
  expected:=(obj->>'revision')::int;
  if obj->>'id'='' then
   if expected<>0 then return invalid;end if;
   insert into pine_bot_hub.mixed_games(kind,title,mode,rounds)
    values(obj->>'kind',btrim(obj->>'title'),obj->>'mode',obj->'rounds') returning id into ident;
  else
   if expected=0 then return invalid;end if;
   ident:=(obj->>'id')::uuid;
   update pine_bot_hub.mixed_games set title=btrim(obj->>'title'),mode=obj->>'mode',
    rounds=obj->'rounds', revision=revision+1,updated_at=clock_timestamp()
    where id=ident and revision=expected and not archived and kind=obj->>'kind';
   if not found then return conflict;end if;
  end if;
 elsif op in ('assign','archive','restore') then
  if jsonb_typeof(p->'id') is distinct from 'string' or jsonb_typeof(p->'revision') is distinct from 'number'
    or p->>'revision'!~'^[1-9][0-9]{0,8}$' then return invalid;end if;
  ident:=(p->>'id')::uuid;expected:=(p->>'revision')::int;
  if op='assign' then
   if p-array['id','action','revision','gameId']<>'{}'::jsonb or jsonb_typeof(p->'gameId') is distinct from 'string'
    then return invalid;end if;
   dest:=p->>'gameId';
   if dest!~'^[a-z0-9-]+$' or dest='unassigned-content' or dest like 'format-%'
     or not exists(select from public.game_catalogue where game_id=dest) then return invalid;end if;
   select * into source from pine_bot_hub.mixed_games where id=ident and revision=expected and not archived for update;
   if not found then return conflict;end if;
   if source.kind<>'game' then return invalid;end if;
   -- Lock existing destinations before appending. If a destination is
   -- created concurrently, a uniqueness conflict aborts the whole change.
   select rounds into original from public.game_library where game_id=dest for update;
   had_source:=found;
   if not had_source then original:='[]'::jsonb;end if;
   if jsonb_typeof(original) is distinct from 'array' then return unavailable;end if;
   for item in select value from jsonb_array_elements(source.rounds) loop
    n:=n+1;
    options_text:=array_to_string(array(select jsonb_array_elements_text(item->'options')),E'\n');
    candidate:=jsonb_build_object(
     'mixed_game_id',source.id,'mixed_round',n,'mixed_type',item->>'type','seconds',item->'seconds',
     'content_type',case item->>'type' when 'open' then 'Questions' else 'Polls' end,
     'question',item->>'question','answer',item->>'answer','options',options_text);
    -- A retry, rename or restore leaves previous copies alone, including
    -- their status and independently tracked play history.
    if original @> jsonb_build_array(candidate) then continue;end if;
    appended:=appended||jsonb_build_array(candidate||jsonb_build_object(
     'id',gen_random_uuid(),'mixed_revision',source.revision,'title',source.title||' · '||n,
     'topic',left(source.title,60),'difficulty','Mixed','media','[]'::jsonb,'puzzle_style','','status','Draft'));
    changed:=changed+1;
   end loop;
   if changed>0 then
    if had_source then update public.game_library set rounds=original||appended where game_id=dest;
    else insert into public.game_library(game_id,rounds) values(dest,appended);end if;
   end if;
   return jsonb_build_object('ok',true,'added',changed,'skipped',n-changed);
  end if;
  if p-array['id','action','revision']<>'{}'::jsonb then return invalid;end if;
  update pine_bot_hub.mixed_games set archived=(op='archive'),revision=revision+1,updated_at=clock_timestamp()
   where id=ident and revision=expected and archived=(op='restore');
  if not found then return conflict;end if;
 elsif p<>'{"action":"list"}'::jsonb then return invalid;
 end if;
 select coalesce(jsonb_agg(to_jsonb(m)-'updated_at' order by updated_at desc,id),'[]'::jsonb)
   into result from pine_bot_hub.mixed_games m;
 return jsonb_build_object('ok',true,'rows',result)||case when ident is null then '{}'::jsonb else jsonb_build_object('id',ident) end;
exception
 when data_exception or check_violation or not_null_violation then return invalid;
 when unique_violation or lock_not_available or serialization_failure then return conflict;
end $run$;
revoke all on function pine_bot_hub.mixed_library_control(jsonb) from public,anon,authenticated,service_role;

create function pine_bot_hub.mixed_library_owner(p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $owner$
begin
 if pine_bot_hub.can_manage_commands() is not true then raise insufficient_privilege;end if;
 return pine_bot_hub.mixed_library_control(p);
end $owner$;
create function public.pine_mixed_library_v1(p jsonb) returns jsonb
language sql security invoker set search_path='' as $api$
 select pine_bot_hub.mixed_library_owner(p)
$api$;
revoke all on function pine_bot_hub.mixed_library_owner(jsonb),public.pine_mixed_library_v1(jsonb)
 from public,anon,authenticated,service_role;
grant execute on function pine_bot_hub.mixed_library_owner(jsonb),public.pine_mixed_library_v1(jsonb) to authenticated;
