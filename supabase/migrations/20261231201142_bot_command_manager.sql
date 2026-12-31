-- Only the existing Bot Hub owner may edit commands. Neither profile names nor
-- Telegram destinations are supplied by the browser. No live rows are seeded.
do $bind$
declare who uuid; secondary uuid;
begin
  select (regexp_match(prosrc,$re$auth[.]uid[(][)] is distinct from '([a-f0-9-]{36})'$re$))[1]::uuid into who
    from pg_proc where oid='pine_bot_hub.manage(text,text,jsonb,integer)'::regprocedure;
  select (regexp_match(prosrc,$re$auth[.]uid[(][)] is distinct from '([a-f0-9-]{36})'$re$))[1]::uuid into secondary
    from pg_proc where oid='pine_bot_hub.reply_library_owner(jsonb)'::regprocedure;
  if who is null or secondary is distinct from who then raise exception 'Check the Bot Hub owner'; end if;
  execute format($create$create function pine_bot_hub.can_manage_commands()
    returns boolean language sql stable set search_path='' as $fn$select auth.uid() is not distinct from %L::uuid$fn$$create$,who);
end $bind$;
revoke all on function pine_bot_hub.can_manage_commands() from public,anon,service_role;
grant execute on function pine_bot_hub.can_manage_commands() to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('command-media','command-media',false,20000000,array['image/jpeg','image/png','video/mp4']);
create policy command_upload on storage.objects for insert to authenticated with check (
  bucket_id='command-media' and (select pine_bot_hub.can_manage_commands())
  and name ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}[.](jpg|png|mp4)$');
create policy command_preview on storage.objects for select to authenticated using (
  bucket_id='command-media' and (select pine_bot_hub.can_manage_commands()));

create table pine_bot_hub.custom_commands(
  id uuid primary key default gen_random_uuid(),
  revision integer not null default 1,
  name text not null check(name ~ '^[a-z][a-z0-9_]{0,31}$' and name not in (
    'commands','help','topics','menu','start','heypineapple','rules','links','forms','events',
    'schedule','weekend','nextweekend','clubs','clubwebsites','faq','lock','pass',
    'close','pintest','themetest','topicid','pinehotcold','pinereveal')),
  description text not null check(char_length(description) between 1 and 60 and description ~ '[^[:space:]]'
    and description !~ '[[:cntrl:]]' and description !~ U&'[\2028\2029\202A-\202E\2066-\2069]'),
  "text" text not null check(char_length("text") between 1 and 1000 and "text" ~ '[^[:space:]]'),
  url text not null default '' check(url='' or (length(url)<=512 and url ~ '^https://[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?[.][A-Za-z]{2,63}([/?#][^[:space:]]*)?$' and url !~ '[[:cntrl:]]')),
  media text not null default '' check(media='' or media ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}[.](jpg|png|mp4)$'),
  enabled boolean not null default false,
  environment text not null check(environment in ('test','live')),
  topics text[] not null check(cardinality(topics) between 1 and 8 and array_position(topics,null) is null and
    (topics=array['any'] or topics <@ array['main','games','themes','polls','cjs','afterdark','ecclesia','socials'])),
  access text not null check(access in ('admins','members')),
  check(environment='test' or topics=array['main']),
  unique(environment,name)
);
create table pine_bot_hub.command_receipts(
  event bigint primary key, command_id uuid not null, at timestamptz not null default clock_timestamp()
);
alter table pine_bot_hub.custom_commands enable row level security;
alter table pine_bot_hub.command_receipts enable row level security;
revoke all on pine_bot_hub.custom_commands,pine_bot_hub.command_receipts from public,anon,authenticated,service_role;
select cron.schedule('pine-commands-expire','*/10 * * * *',
  $$delete from pine_bot_hub.command_receipts where at < now() - interval '10 minutes'$$);

-- Internal function is not granted to any API role. Optimistic revisions protect
-- a newly saved command from a stale edit, pause or deletion in another tab.
create function pine_bot_hub.command_editor(p jsonb) returns jsonb
language plpgsql set search_path='' as $edit$
declare op text:=p->>'action'; item jsonb:=p->'item'; c pine_bot_hub.custom_commands;
  invalid constant jsonb:='{"invalid":true,"reason":"Check the name, reply, topic and website address."}';
  stale constant jsonb:='{"conflict":true}';
begin
  if op is null or op not in ('read','save','delete') then return invalid; end if;
  if op<>'read' then lock table pine_bot_hub.custom_commands in share row exclusive mode; end if;
  if op='delete' then
    delete from pine_bot_hub.custom_commands x where x.id::text=p->>'id' and x.revision::text=p->>'revision';
    if not found then return stale; end if;
  elsif op='save' then
    if jsonb_typeof(item) is distinct from 'object' or not item ?& array['id','revision','name','text','description','media','url','topics','enabled','access','environment'] or
        jsonb_typeof(item->'topics') is distinct from 'array' or jsonb_typeof(item->'enabled') is distinct from 'boolean' or
        jsonb_typeof(item->'revision') is distinct from 'number' or
        exists(select 1 from jsonb_each(item-array['id','revision','topics','enabled']) r where jsonb_typeof(r.value)<>'string')
      then return invalid; end if;
    select * into c from jsonb_populate_record(null::pine_bot_hub.custom_commands,item);
    if c.environment='live' and c.enabled and p->'confirmLive' is distinct from 'true'::jsonb then
      return '{"invalid":true,"reason":"Confirm the Live group and topic before enabling this command."}';
    end if;
    if c.media<>'' and not exists(
      select 1 from storage.objects o where bucket_id='command-media' and o.name=c.media
      and o.metadata->>'mimetype'=case right(c.media,3) when 'jpg' then 'image/jpeg' when 'png' then 'image/png' else 'video/mp4' end
      and (o.metadata->>'size')::bigint between 1 and case when right(c.media,3)='mp4' then 20000000 else 9000000 end)
      then return '{"invalid":true,"reason":"Check the uploaded file and try saving again."}'; end if;
    if c.id is not null and not exists(select 1 from pine_bot_hub.custom_commands x where x.id=c.id and x.revision=c.revision and x.environment=c.environment) then return stale; end if;
    if (select count(*) from pine_bot_hub.custom_commands x where x.environment=c.environment and x.id is distinct from c.id)>=25 then
      return '{"invalid":true,"reason":"This group already has 25 custom commands."}'; end if;
    if c.id is null then
      if c.revision is distinct from 0 then return invalid; end if;
      insert into pine_bot_hub.custom_commands(name,description,"text",url,media,enabled,environment,topics,access)
        values(c.name,c.description,c.text,c.url,c.media,c.enabled,c.environment,c.topics,c.access);
    else
      update pine_bot_hub.custom_commands x set name=c.name,description=c.description,"text"=c.text,url=c.url,
        media=c.media,enabled=c.enabled,environment=c.environment,topics=c.topics,access=c.access,revision=x.revision+1
        where x.id=c.id and x.revision=c.revision;
      if not found then return stale; end if;
    end if;
  end if;
  return jsonb_build_object('ok',true,'rows',coalesce((select jsonb_agg(to_jsonb(x) order by x.environment,x.name)
    from pine_bot_hub.custom_commands x),'[]'::jsonb));
exception when unique_violation then return '{"invalid":true,"reason":"That command name is already in use in this group."}';
  when check_violation or not_null_violation or data_exception then return invalid;
end $edit$;
revoke all on function pine_bot_hub.command_editor(jsonb) from public,anon,authenticated,service_role;
create function pine_bot_hub.commands_owner(p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $fn$
begin
 if pine_bot_hub.can_manage_commands() is not true then raise insufficient_privilege; end if;
 return pine_bot_hub.command_editor(p);
end $fn$;
create function public.pine_commands_owner_v1(p jsonb) returns jsonb language sql set search_path=''
as $fn$select pine_bot_hub.commands_owner(p)$fn$;
revoke all on function pine_bot_hub.commands_owner(jsonb),public.pine_commands_owner_v1(jsonb) from public,anon,service_role;
grant execute on function pine_bot_hub.commands_owner(jsonb),public.pine_commands_owner_v1(jsonb) to authenticated;

-- The worker receives only the active command requested. A second check at
-- send time prevents an in-flight lookup from ignoring a pause or edit.
create function pine_bot_hub.commands_worker(op text,p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $worker$
declare c pine_bot_hub.custom_commands; quiet constant jsonb:='{"ok":false}'; event_id bigint;
begin
  if current_setting('role',true) is distinct from 'service_role' then raise insufficient_privilege; end if;
  if op='list' then
    return jsonb_build_object('ok',true,'rows',coalesce((select jsonb_agg(jsonb_build_object('name',x.name,'description',x.description) order by x.name)
      from pine_bot_hub.custom_commands x where x.enabled and x.access='members' and x.environment=p->>'environment'
      and ('any'=any(x.topics) or p->>'topic'=any(x.topics))),'[]'::jsonb));
  end if;
  if op='claim' then
    if coalesce(p->>'event','')!~'^[1-9][0-9]{0,15}$' then return quiet; end if;
    event_id:=(p->>'event')::bigint;
    select * into c from pine_bot_hub.custom_commands x where x.id::text=p->>'id' and x.revision::text=p->>'revision' for update;
  elsif op='read' then
    select * into c from pine_bot_hub.custom_commands x where x.name=p->>'name' and x.environment=p->>'environment';
  else return quiet; end if;
  if c.enabled is not true or c.environment is distinct from (p->>'environment') or c.name is distinct from (p->>'name')
    or not ('any'=any(c.topics) or coalesce(p->>'topic','')=any(c.topics)) then return quiet; end if;
  if op='read' then return jsonb_build_object('ok',true,'item',to_jsonb(c)); end if;
  if c.access='admins' and p->'admin' is distinct from 'true'::jsonb then return quiet; end if;
  if exists(select 1 from pine_bot_hub.command_receipts where command_id=c.id and at>clock_timestamp()-interval '3 seconds') then return quiet; end if;
  insert into pine_bot_hub.command_receipts(event,command_id) values(event_id,c.id) on conflict do nothing;
  return jsonb_build_object('ok',found);
end $worker$;
create function public.pine_commands_worker_v1(op text,p jsonb) returns jsonb language sql set search_path=''
as $fn$select pine_bot_hub.commands_worker(op,p)$fn$;
revoke all on function pine_bot_hub.commands_worker(text,jsonb),public.pine_commands_worker_v1(text,jsonb) from public,anon,authenticated;
grant execute on function pine_bot_hub.commands_worker(text,jsonb),public.pine_commands_worker_v1(text,jsonb) to service_role;

-- Preserve the existing hub's access check and release controls.
do $hub$
declare src text:=pg_get_functiondef('pine_bot_hub.manage(text,text,jsonb,integer)'::regprocedure);
 needle text:=$q$'chatEnabled',(select c.enabled from pine_bot_hub.test_chat c where c.id)$q$;
begin
 if strpos(src,needle)=0 then raise exception 'Check community status hook'; end if;
 execute replace(src,needle,needle||$q$,'customCommands',coalesce((
   select jsonb_agg(jsonb_build_object('name',x.name,'description',x.description,'topics',(
    select jsonb_agg(case topic when 'any' then 'Any topic' when 'main' then 'Main Chat'
      when 'games' then 'Pineapple Games' when 'themes' then 'Daily Themes' when 'polls' then 'Game polls'
      when 'cjs' then 'CJ’s' when 'afterdark' then 'Afterdark' when 'ecclesia' then 'Ecclesia'
      when 'socials' then 'Independent socials' end) from unnest(x.topics) topic
    )) order by x.name) from pine_bot_hub.custom_commands x
    where x.enabled and x.environment='test' and x.access='members'),'[]'::jsonb)$q$);
end $hub$;
