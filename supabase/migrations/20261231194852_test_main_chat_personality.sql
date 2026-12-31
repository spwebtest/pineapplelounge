-- Test Main Chat settings and short-lived delivery guards. There is no live route.
create table pine_bot_hub.test_chat (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  voice text not null default 'cheeky' check(voice in
    ('cheeky','classic','daily','friendly','sarcastic','dramatic','host','savage','scottish','dad','grumpy')),
  level integer not null default 7 check(level between 1 and 10),
  match boolean not null default true,
  jokes boolean not null default true,
  "useLibrary" boolean not null default true,
  revision integer not null default 1
);
insert into pine_bot_hub.test_chat default values;

-- No chat text, names or Telegram user IDs. The webhook supplies a rotating keyed digest.
create table pine_bot_hub.test_chat_turns (
  event bigint primary key,
  actor text not null check(actor ~ '^[a-f0-9]{64}$'),
  at timestamptz not null default clock_timestamp(),
  mood text not null check(mood in ('scott','boundary','listen','admin','other'))
);
alter table pine_bot_hub.test_chat enable row level security;
alter table pine_bot_hub.test_chat_turns enable row level security;
revoke all on pine_bot_hub.test_chat, pine_bot_hub.test_chat_turns from public,anon,authenticated,service_role;
select cron.schedule('pine-test-chat-expire','*/10 * * * *',
  $$delete from pine_bot_hub.test_chat_turns where at < now() - interval '10 minutes'$$);

-- Extend the existing owner check and revision handling in place. Retain owner
-- and grants from the installed routines, fail if hooks have changed.
do $install$
declare src text; needle text;
begin
  src:=pg_get_functiondef('pine_bot_hub.reply_library_owner(jsonb)'::regprocedure);
  needle:=$s$return jsonb_build_object('ok',true,'rows',r);$s$;
  if strpos(src,needle)=0 or strpos(src,'raise insufficient_privilege')=0 then raise exception 'Unexpected library RPC'; end if;
  src:=replace(src,needle,$s$return jsonb_build_object('ok',true,'rows',r,'chat',
       (select to_jsonb(c)-'id' from pine_bot_hub.test_chat c where id));$s$);
  needle:=$s$if a is distinct from 'save' or$s$;
  if strpos(src,needle)=0 then raise exception 'Missing library save handler'; end if;
  execute replace(src,needle,$s$
  if a='chat' then
    if jsonb_typeof(p) is distinct from 'object' or
      p-array['action','voice','level','match','jokes','enabled','useLibrary','revision'] <> '{}'::jsonb or
      jsonb_typeof(p->'voice') is distinct from 'string' or
      (v<>'daily' and not exists(select 1 from pine_bot_hub.reply_library l where l.voice=v)) or
      jsonb_typeof(p->'level') is distinct from 'number' or (p->>'level') !~ '^([1-9]|10)$' or
      jsonb_typeof(p->'enabled') is distinct from 'boolean' or
      jsonb_typeof(p->'useLibrary') is distinct from 'boolean' or
      jsonb_typeof(p->'match') is distinct from 'boolean' or
      jsonb_typeof(p->'jokes') is distinct from 'boolean' or
      jsonb_typeof(p->'revision') is distinct from 'number' or (p->>'revision') !~ '^[0-9]{1,10}$'
      then return invalid; end if;
    update pine_bot_hub.test_chat c set enabled=(p->>'enabled')::boolean, voice=v,
      level=(p->>'level')::int, match=(p->>'match')::boolean, jokes=(p->>'jokes')::boolean,
      "useLibrary"=(p->>'useLibrary')::boolean, revision=c.revision+1
      where c.id and c.revision=(p->>'revision')::bigint returning to_jsonb(c)-'id' into r;
    if not found then return '{"conflict":true}'::jsonb; end if;
    return jsonb_build_object('ok',true,'chat',r);
  end if;
  $s$||needle);

  src:=pg_get_functiondef('pine_bot_hub.manage(text,text,jsonb,integer)'::regprocedure);
  needle:=$s$if cmd='pause_all' then perform pine_bot_hub.welcome_owner('stop',null,null);$s$;
  if strpos(src,needle)=0 then raise exception 'Missing pause handler'; end if;
  src:=replace(src,needle,needle||$s$
    update pine_bot_hub.test_chat set enabled=false,revision=test_chat.revision+1 where enabled;
  $s$);
  needle:=$s$'faqEnabled',cfg->'faqEnabled'$s$;
  if strpos(src,needle)=0 then raise exception 'Missing community state'; end if;
  execute replace(src,needle,needle||$s$,'chatEnabled',(select c.enabled from pine_bot_hub.test_chat c where c.id)$s$);
end
$install$;

create function pine_bot_hub.test_chat_worker(op text, p jsonb)
returns jsonb language plpgsql security definer set search_path='' as $worker$
declare
  cfg pine_bot_hub.test_chat;
  actor_key text:=p->>'actor';
  prior text;
  recent int;
  lines jsonb;
  event_id bigint;
  quiet constant jsonb:='{"ok":false}';
begin
  if current_setting('role',true) is distinct from 'service_role' then raise insufficient_privilege; end if;
  if op='status' then
    return jsonb_build_object('enabled',(select enabled from pine_bot_hub.test_chat where id),
      'faqEnabled',(select cfg2.cfg->'faqEnabled' from pine_bot_hub.welcome cfg2 where id));
  end if;
  if actor_key is null or actor_key !~ '^[0-9a-f]{64}$' or (p->>'event') is null or
     (p->>'event') !~ '^[1-9][0-9]{0,15}$' then return quiet; end if;
  event_id:=(p->>'event')::bigint;
  if op='claim' then
    -- Serialize the final switch, deduplication and throttle checks before sending.
    select * into cfg from pine_bot_hub.test_chat where id for update;
  elsif op='read' then
    select * into cfg from pine_bot_hub.test_chat where id;
  else return quiet;
  end if;
  if cfg.enabled is not true then return quiet; end if;
  if exists(select 1 from pine_bot_hub.test_chat_turns where event=event_id or
      (actor=actor_key and at>clock_timestamp()-interval '4 seconds')) then return quiet; end if;
  select count(*) into recent from pine_bot_hub.test_chat_turns where at>clock_timestamp()-interval '60 seconds';
  if recent>=10 then return quiet; end if;
  if op='claim' then
    if p->>'revision' is distinct from cfg.revision::text then return quiet; end if;
    insert into pine_bot_hub.test_chat_turns(event,actor,mood) values(event_id,actor_key,p->>'mood')
      on conflict do nothing;
    return jsonb_build_object('ok',found);
  end if;
  select mood into prior from pine_bot_hub.test_chat_turns
    where actor=actor_key and at>clock_timestamp()-interval '10 minutes' order by at desc limit 1;
  if cfg."useLibrary" then
    select jsonb_object_agg(voice,categories) into lines from (
      select voice,jsonb_object_agg(kind,lineset) categories from (
        select l.voice,l.kind,l.lines as lineset from pine_bot_hub.reply_library l
        where l.voice=cfg.voice or (cfg.voice='daily' and l.voice=p->>'daily')
      ) r group by voice
    ) a;
  end if;
  return jsonb_build_object('ok',true,'chat',to_jsonb(cfg)-'id','previous',prior,'custom',lines);
end $worker$;
create function public.pine_test_chat_worker_v1(op text,p jsonb)
returns jsonb language sql set search_path='' as $rpc$
  select pine_bot_hub.test_chat_worker(op,p)
$rpc$;
revoke all on function pine_bot_hub.test_chat_worker(text,jsonb),public.pine_test_chat_worker_v1(text,jsonb) from public,anon,authenticated;
grant execute on function pine_bot_hub.test_chat_worker(text,jsonb),public.pine_test_chat_worker_v1(text,jsonb) to service_role;
