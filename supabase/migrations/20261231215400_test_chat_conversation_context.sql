-- Short-lived test chat memory consists of a category and library index.
-- The optional model trial starts with zero calls. No names, transcripts or
-- Telegram user IDs are stored. Existing actor expiry and grants still apply.
alter table pine_bot_hub.test_chat
  add column ai_remaining integer not null default 0 check (ai_remaining between 0 and 100);
alter table pine_bot_hub.test_chat_turns
  add column topic text check (topic in ('joke','patter','day','work','weekend','general','hello','thanks','bold','tease','slow','crown','callback')),
  add column line_no integer check (line_no between 0 and 65535),
  add column settings_rev integer,
  add column ai_reserved boolean not null default false,
  add column answer_tag text check (answer_tag ~ '^[a-f0-9]{64}$');

-- Keep the existing worker signature, grants, service check and fixed search path.
create or replace function pine_bot_hub.test_chat_worker(op text,p jsonb)
returns jsonb language plpgsql security definer set search_path='' as $worker$
declare
  cfg pine_bot_hub.test_chat;
  actor_key text:=p->>'actor';
  prior pine_bot_hub.test_chat_turns;
  recent int;
  lines jsonb;
  event_id bigint;
  use_ai boolean;
  quiet constant jsonb:='{"ok":false}';
begin
  if current_setting('role',true) is distinct from 'service_role' then raise insufficient_privilege; end if;
  if op='status' then
    return jsonb_build_object('enabled',(select enabled from pine_bot_hub.test_chat where id),
      'faqEnabled',(select cfg2.cfg->'faqEnabled' from pine_bot_hub.welcome cfg2 where id));
  end if;
  if actor_key is null or actor_key !~ '^[a-f0-9]{64}$' or (p->>'event') is null or
     (p->>'event') !~ '^[1-9][0-9]{0,15}$' then return quiet; end if;
  event_id:=(p->>'event')::bigint;
  if op in ('claim','confirm') then
    select * into cfg from pine_bot_hub.test_chat where id for update;
  elsif op='read' then
    select * into cfg from pine_bot_hub.test_chat where id;
  else return quiet; end if;
  if cfg.enabled is not true then return quiet; end if;
  if op='confirm' then
    -- A delayed model response must not outlive a pause or a newer exchange.
    if p->>'revision' is distinct from cfg.revision::text or
       exists(select 1 from pine_bot_hub.test_chat_turns where actor=actor_key and event>event_id)
       then return quiet; end if;
    update pine_bot_hub.test_chat_turns set answer_tag=p->>'tag'
      where event=event_id and actor=actor_key and settings_rev=cfg.revision
        and ai_reserved and answer_tag is null and at>clock_timestamp()-interval '12 seconds';
    return jsonb_build_object('ok',found);
  end if;
  if exists(select 1 from pine_bot_hub.test_chat_turns where event=event_id or
      (actor=actor_key and (event>event_id or at>clock_timestamp()-interval '1500 milliseconds'))) then return quiet; end if;
  select count(*) into recent from pine_bot_hub.test_chat_turns where at>clock_timestamp()-interval '60 seconds';
  if recent>=10 then return quiet; end if;
  if op='claim' then
    if p->>'revision' is distinct from cfg.revision::text then return quiet; end if;
    use_ai:=cfg.ai_remaining>0 and coalesce(p->'wantAI'='true'::jsonb,false);
    insert into pine_bot_hub.test_chat_turns(event,actor,mood,topic,line_no,settings_rev,ai_reserved)
      values(event_id,actor_key,p->>'mood',p->>'topic',(p->>'line')::int,cfg.revision,use_ai)
      on conflict do nothing;
    if not found then return quiet; end if;
    if use_ai then
      update pine_bot_hub.test_chat set ai_remaining=ai_remaining-1 where id;
    end if;
    return jsonb_build_object('ok',true,'ai',use_ai);
  end if;
  select * into prior from pine_bot_hub.test_chat_turns
    where actor=actor_key and at>clock_timestamp()-interval '10 minutes'
      and (settings_rev is null or settings_rev=cfg.revision) order by at desc limit 1;
  if cfg."useLibrary" then
    select jsonb_object_agg(voice,categories) into lines from (
      select voice,jsonb_object_agg(kind,lineset) categories from (
        select l.voice,l.kind,l.lines as lineset from pine_bot_hub.reply_library l
        where l.voice=cfg.voice or (cfg.voice='daily' and l.voice=p->>'daily')
      ) r group by voice
    ) a;
  end if;
  return jsonb_build_object('ok',true,'chat',to_jsonb(cfg)-'id','custom',lines,
    'previous',coalesce(prior.topic,prior.mood),'line',prior.line_no,'tag',prior.answer_tag);
end $worker$;
