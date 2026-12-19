-- REVIEW CANDIDATE ONLY: not an automatic migration or approved live deployment.
-- Direct DB connection via a dedicated restricted login role granted pine_teaser_worker.
-- Keep this schema outside Data API exposure. No browser role or service key required.
-- The role is NOLOGIN and requires a separately provisioned server credential.
-- Existing bot/database objects are not altered. Default-off controls.
begin;
create role pine_teaser_worker nologin;
create schema pine_teaser_private;
revoke all on schema pine_teaser_private from public,anon,authenticated,service_role;
grant usage on schema pine_teaser_private to pine_teaser_worker;
create table pine_teaser_private.control(
 singleton boolean primary key check(singleton), intake_enabled boolean not null default false,
 delivery_enabled boolean not null default false);
insert into pine_teaser_private.control(singleton) values(true);
alter table pine_teaser_private.control enable row level security;
create table pine_teaser_private.reservations(
 day date primary key, prepared jsonb not null,
 release_at bigint not null, close_at bigint not null,
 active boolean not null default false,
 revision bigint not null default 0 check(revision between 0 and 9007199254740990),
 setup_hash text, checkpoint jsonb,
 check(release_at>=0 and close_at>release_at and close_at<=9007199254700000),
 check(jsonb_typeof(prepared)='object' and prepared->>'id' ~ '^[A-Za-z0-9_-]{1,40}$'),
 check((revision=0 and setup_hash is null and checkpoint is null) or
       (revision>0 and setup_hash ~ '^[a-f0-9]{64}$' and checkpoint is not null))
);
create table pine_teaser_private.replies(
 event_id text primary key check(event_id ~ '^telegram:[0-9]{1,16}$'),
 day date not null references pine_teaser_private.reservations(day),
 recipient bigint not null check(recipient between 1 and 9007199254740991),
 kind text not null check(kind in ('recorded','passed')),
 state text not null default 'queued' check(state in ('queued','inflight','sent','failed','uncertain')),
 attempts integer not null default 0 check(attempts between 0 and 3),
 due_at bigint not null, claim uuid, lease_until bigint,
 check((state='inflight' and claim is not null and lease_until is not null) or
       (state<>'inflight' and claim is null and lease_until is null))
);
create index on pine_teaser_private.replies(day,state,due_at,event_id);
alter table pine_teaser_private.reservations enable row level security;
alter table pine_teaser_private.replies enable row level security;
revoke all on all tables in schema pine_teaser_private from public,pine_teaser_worker,anon,authenticated,service_role;

create function pine_teaser_private.valid_checkpoint(p jsonb) returns boolean
language plpgsql immutable set search_path=pg_catalog as $$
declare e jsonb; previous_time bigint:=0; event_time bigint; last_time bigint;
begin
  if p is null or jsonb_typeof(p) is distinct from 'object' or octet_length(p::text)>24000000
     or p->'version' is distinct from '1'::jsonb or jsonb_typeof(p->'entries') is distinct from 'array'
     or jsonb_typeof(p->'lastTime') is distinct from 'number' then return false; end if;
  if (select count(*) from jsonb_object_keys(p))<>3 or jsonb_array_length(p->'entries')>103100 then return false; end if;
  if (p->>'lastTime') !~ '^[0-9]{1,16}$' then return false; end if;
  last_time:=(p->>'lastTime')::bigint;
  if last_time>9007199254740991 then return false; end if;
  for e in select value from jsonb_array_elements(p->'entries') loop
    if jsonb_typeof(e) is distinct from 'object' or jsonb_typeof(e->'time') is distinct from 'number' or
       (e->>'time') !~ '^[0-9]{1,16}$' then return false; end if;
    event_time:=(e->>'time')::bigint;
    if event_time<previous_time or event_time>last_time then return false; end if;
    previous_time:=event_time;
    if e->>'kind'='accepted' then
      if (select count(*) from jsonb_object_keys(e))<>7
         or jsonb_typeof(e->'eventId') is distinct from 'string' or (e->>'eventId') !~ '^telegram:[0-9]{1,16}$'
         or jsonb_typeof(e->'roundId') is distinct from 'string' or (e->>'roundId') !~ '^[A-Za-z0-9_-]{1,64}$'
         or jsonb_typeof(e->'playerId') is distinct from 'string' or (e->>'playerId') !~ '^[1-9][0-9]{0,15}$'
         or jsonb_typeof(e->'passed') is distinct from 'boolean' or jsonb_typeof(e->'correct') is distinct from 'boolean'
         or (e->'passed'='true'::jsonb and e->'correct'='true'::jsonb) then return false; end if;
    elsif e->>'kind'='host' then
      if e->>'action' in ('start') then
        if (select count(*) from jsonb_object_keys(e))<>3 then return false; end if;
      elsif e->>'action' in ('next-clue','close','reveal','advance') then
        if (select count(*) from jsonb_object_keys(e))<>4
          or jsonb_typeof(e->'roundId') is distinct from 'string' or (e->>'roundId') !~ '^[A-Za-z0-9_-]{1,64}$' then return false; end if;
      elsif e->>'action'='publish-results' then
        if (select count(*) from jsonb_object_keys(e))<>4 or (e->>'mode') is null or (e->>'mode') not in ('individual','team') then return false; end if;
      else return false; end if;
    else return false; end if;
  end loop;
  if exists(select 1 from jsonb_array_elements(p->'entries') a(v) where v->>'kind'='accepted'
     group by v->>'eventId' having count(*)>1) then return false; end if;
  if exists(select 1 from jsonb_array_elements(p->'entries') a(v) where v->>'kind'='accepted'
     group by v->>'roundId',v->>'playerId' having count(*)>1) then return false; end if;
  return true;
end $$;
revoke all on function pine_teaser_private.valid_checkpoint(jsonb) from public;

create function pine_teaser_private.load_runtime(p_day date) returns jsonb
language sql security definer set search_path=pg_catalog as $$
 select jsonb_build_object('prepared',prepared,'revision',revision,'setupHash',setup_hash,'checkpoint',checkpoint,'databaseNow',floor(extract(epoch from clock_timestamp())*1000)::bigint,'releaseAt',release_at,'closeAt',close_at)
 from pine_teaser_private.reservations where day=p_day and active and exists(select 1 from pine_teaser_private.control where singleton and intake_enabled)
$$;

create function pine_teaser_private.commit_runtime(p_day date,p_revision bigint,p_hash text,p_checkpoint jsonb) returns text
language plpgsql security definer set search_path=pg_catalog as $$
declare r pine_teaser_private.reservations%rowtype; db_now bigint; prior jsonb; e jsonb; added jsonb; accepted jsonb; round_code text; et bigint;
begin
 if p_revision is null or p_revision<0 or p_hash is null or p_hash !~ '^[a-f0-9]{64}$' or
    not pine_teaser_private.valid_checkpoint(p_checkpoint) then raise exception 'invalid checkpoint'; end if;
 perform 1 from pine_teaser_private.control where singleton and intake_enabled for share;
 if not found then return 'conflict'; end if;
 select * into r from pine_teaser_private.reservations where day=p_day for update;
 if not found or not r.active or r.revision<>p_revision or (r.setup_hash is not null and r.setup_hash<>p_hash) then return 'conflict'; end if;
 db_now:=floor(extract(epoch from clock_timestamp())*1000)::bigint;
 prior:=coalesce(r.checkpoint,'{"version":1,"lastTime":0,"entries":[]}'::jsonb);
 db_now:=greatest(db_now,(prior->>'lastTime')::bigint);
 if (p_checkpoint->>'lastTime')::bigint<(prior->>'lastTime')::bigint or (p_checkpoint->>'lastTime')::bigint>db_now then return 'conflict'; end if;
 if jsonb_array_length(p_checkpoint->'entries')<jsonb_array_length(prior->'entries') or
    exists(select 1 from jsonb_array_elements(prior->'entries') with ordinality as a(value,ord)
       where a.value is distinct from (p_checkpoint->'entries')->((a.ord-1)::integer)) then raise exception 'checkpoint not append-only'; end if;
 select coalesce(jsonb_agg(value order by ord),'[]'::jsonb) into added
 from jsonb_array_elements(p_checkpoint->'entries') with ordinality as a(value,ord)
 where ord>jsonb_array_length(prior->'entries');
 if jsonb_array_length(added)>1 then raise exception 'one operation per commit'; end if;
 round_code:=(r.prepared->>'id')||'-'||to_char(p_day,'YYYY-MM-DD');
 for e in select value from jsonb_array_elements(added) loop
  et:=(e->>'time')::bigint;
  if et<(prior->>'lastTime')::bigint then raise exception 'backdated operation'; end if;
  if e->>'kind'='accepted' or e->>'action' in ('start','next-clue') then
   if db_now<r.release_at or db_now>=r.close_at or et<r.release_at or et>=r.close_at then return 'conflict'; end if;
  elsif e->>'action' in ('close','reveal') then
   if db_now<r.close_at or et<r.close_at then return 'conflict'; end if;
  else raise exception 'unsupported daily teaser action'; end if;
  if e->>'action' is distinct from 'start' and e->>'roundId' is distinct from round_code then raise exception 'wrong round'; end if;
  if e->>'kind'='accepted' then accepted:=e; end if;
 end loop;
 if accepted is not null then
  -- Unique update ID across daily dates. ON CONFLICT avoids a partial checkpoint
  -- and handles two transactions on different reservation rows racing for one event.
  insert into pine_teaser_private.replies(event_id,day,recipient,kind,due_at)
  values(accepted->>'eventId',p_day,(accepted->>'playerId')::bigint,
    case when (accepted->>'passed')::boolean then 'passed' else 'recorded' end,(accepted->>'time')::bigint)
  on conflict(event_id) do nothing;
  if not found then return 'event-conflict'; end if;
 end if;
 update pine_teaser_private.reservations set revision=revision+1,setup_hash=p_hash,checkpoint=p_checkpoint where day=p_day;
 return 'ok';
end $$;

-- Lock order: controls, reservation, then reply. All lease timing uses DB wall clock.
create function pine_teaser_private.claim_reply(p_day date,p_claim uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare enabled boolean; t bigint; result jsonb;
begin
 if p_claim is null then raise exception 'missing claim'; end if;
 perform 1 from pine_teaser_private.control where singleton and delivery_enabled for share;
 if not found then return null; end if;
 select active into enabled from pine_teaser_private.reservations where day=p_day for update;
 if not found then return null; end if;
 t:=floor(extract(epoch from clock_timestamp())*1000)::bigint;
 update pine_teaser_private.replies set state='uncertain',claim=null,lease_until=null where day=p_day and state='inflight' and lease_until<=t;
 if not enabled then
  update pine_teaser_private.replies set state='failed' where day=p_day and state='queued';return null;
 end if;
 with candidate as (select event_id from pine_teaser_private.replies where day=p_day and state='queued' and due_at<=t and attempts<3 order by due_at,event_id limit 1)
 update pine_teaser_private.replies o set state='inflight',attempts=o.attempts+1,claim=p_claim,lease_until=t+30000
 from candidate c where o.event_id=c.event_id returning jsonb_build_object('eventId',o.event_id,'recipient',o.recipient,'kind',o.kind,'attempts',o.attempts) into result;
 return result;
end $$;
create function pine_teaser_private.ready_reply(p_day date,p_event text,p_claim uuid) returns boolean
language sql security definer set search_path=pg_catalog as $$
 select exists(select 1 from pine_teaser_private.replies o join pine_teaser_private.reservations r using(day)
 cross join pine_teaser_private.control c
 where o.day=p_day and o.event_id=p_event and o.state='inflight' and o.claim=p_claim and o.lease_until>floor(extract(epoch from clock_timestamp())*1000)::bigint and r.active and c.delivery_enabled)
$$;
create function pine_teaser_private.finish_reply(p_day date,p_event text,p_claim uuid,p_outcome text,p_delay bigint) returns text
language plpgsql security definer set search_path=pg_catalog as $$
declare enabled boolean; delivery boolean; t bigint; result text;
begin
 if p_claim is null or p_outcome is null or p_outcome not in ('sent','retry','failed','uncertain') or p_delay is null or
    (p_outcome='retry' and p_delay not between 1000 and 3600000) or (p_outcome<>'retry' and p_delay<>0) then raise exception 'invalid outcome'; end if;
 select delivery_enabled into delivery from pine_teaser_private.control where singleton for share;
 select active into enabled from pine_teaser_private.reservations where day=p_day for update;
 if not found then return 'uncertain'; end if;
 t:=floor(extract(epoch from clock_timestamp())*1000)::bigint;
 update pine_teaser_private.replies set state='uncertain',claim=null,lease_until=null where day=p_day and state='inflight' and lease_until<=t;
 update pine_teaser_private.replies set state=case when p_outcome='retry' and attempts<3 and enabled then 'queued' when p_outcome='retry' then 'failed' else p_outcome end,
 due_at=t+p_delay,claim=null,lease_until=null
 where day=p_day and event_id=p_event and state='inflight' and claim=p_claim and lease_until>t
 returning state into result;
 return case when result='queued' then 'retry' else coalesce(result,'uncertain') end;
end $$;
revoke all on all functions in schema pine_teaser_private from public,anon,authenticated,service_role;
grant execute on function pine_teaser_private.load_runtime(date),pine_teaser_private.commit_runtime(date,bigint,text,jsonb),
 pine_teaser_private.claim_reply(date,uuid),pine_teaser_private.ready_reply(date,text,uuid),
 pine_teaser_private.finish_reply(date,text,uuid,text,bigint) to pine_teaser_worker;
commit;
