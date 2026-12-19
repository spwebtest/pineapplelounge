-- Disposable PostgreSQL integration candidate ONLY. Never apply to production.
-- Depends on the existing disposable quiz checkpoint validator.
\set ON_ERROR_STOP on
begin;
create role pine_teaser_fixture_worker nologin;
create role pine_teaser_fixture_anon nologin;
create role pine_teaser_fixture_host nologin;
create schema pine_teaser_fixture;
revoke all on schema pine_teaser_fixture from public;
grant usage on schema pine_teaser_fixture to pine_teaser_fixture_worker,pine_teaser_fixture_anon,pine_teaser_fixture_host;

-- Owner-controlled artificial clock only for reproducible tests. A production adapter
-- MUST use an authoritative DB clock (clock_timestamp), never a client value.
create table pine_teaser_fixture.fixture_clock(singleton boolean primary key check(singleton), now_ms bigint not null check(now_ms between 0 and 9007199254700000));
insert into pine_teaser_fixture.fixture_clock values(true,0);
create table pine_teaser_fixture.reservations(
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
create table pine_teaser_fixture.replies(
 event_id text primary key check(event_id ~ '^telegram:[0-9]{1,16}$'),
 day date not null references pine_teaser_fixture.reservations(day),
 recipient bigint not null check(recipient between 1 and 9007199254740991),
 kind text not null check(kind in ('recorded','passed')),
 state text not null default 'queued' check(state in ('queued','inflight','sent','failed','uncertain')),
 attempts integer not null default 0 check(attempts between 0 and 3),
 due_at bigint not null, claim uuid, lease_until bigint,
 check((state='inflight' and claim is not null and lease_until is not null) or
       (state<>'inflight' and claim is null and lease_until is null))
);
create index on pine_teaser_fixture.replies(day,state,due_at,event_id);
alter table pine_teaser_fixture.fixture_clock enable row level security;
alter table pine_teaser_fixture.reservations enable row level security;
alter table pine_teaser_fixture.replies enable row level security;
revoke all on all tables in schema pine_teaser_fixture from public,pine_teaser_fixture_worker,pine_teaser_fixture_host,pine_teaser_fixture_anon;

create function pine_teaser_fixture.load_runtime(p_day date) returns jsonb
language sql security definer set search_path=pg_catalog as $$
 select jsonb_build_object('prepared',prepared,'revision',revision,'setupHash',setup_hash,'checkpoint',checkpoint)
 from pine_teaser_fixture.reservations where day=p_day and active
$$;

create function pine_teaser_fixture.commit_runtime(p_day date,p_revision bigint,p_hash text,p_checkpoint jsonb) returns text
language plpgsql security definer set search_path=pg_catalog as $$
declare r pine_teaser_fixture.reservations%rowtype; db_now bigint; prior jsonb; e jsonb; added jsonb; accepted jsonb; round_code text; et bigint;
begin
 if p_revision is null or p_revision<0 or p_hash is null or p_hash !~ '^[a-f0-9]{64}$' or
    not pine_quiz_fixture.valid_checkpoint(p_checkpoint) then raise exception 'invalid checkpoint'; end if;
 select * into r from pine_teaser_fixture.reservations where day=p_day for update;
 if not found or not r.active or r.revision<>p_revision or (r.setup_hash is not null and r.setup_hash<>p_hash) then return 'conflict'; end if;
 select now_ms into db_now from pine_teaser_fixture.fixture_clock where singleton;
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
  insert into pine_teaser_fixture.replies(event_id,day,recipient,kind,due_at)
  values(accepted->>'eventId',p_day,(accepted->>'playerId')::bigint,
    case when (accepted->>'passed')::boolean then 'passed' else 'recorded' end,(accepted->>'time')::bigint)
  on conflict(event_id) do nothing;
  if not found then return 'event-conflict'; end if;
 end if;
 update pine_teaser_fixture.reservations set revision=revision+1,setup_hash=p_hash,checkpoint=p_checkpoint where day=p_day;
 return 'ok';
end $$;

-- Lock order: reservation first, then reply; all lease timing uses the test DB clock.
create function pine_teaser_fixture.claim_reply(p_day date,p_claim uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare enabled boolean; t bigint; result jsonb;
begin
 if p_claim is null then raise exception 'missing claim'; end if;
 select active into enabled from pine_teaser_fixture.reservations where day=p_day for update;
 if not found then return null; end if;
 select now_ms into t from pine_teaser_fixture.fixture_clock where singleton;
 update pine_teaser_fixture.replies set state='uncertain',claim=null,lease_until=null where day=p_day and state='inflight' and lease_until<=t;
 if not enabled then
  update pine_teaser_fixture.replies set state='failed' where day=p_day and state='queued';return null;
 end if;
 with candidate as (select event_id from pine_teaser_fixture.replies where day=p_day and state='queued' and due_at<=t and attempts<3 order by due_at,event_id limit 1)
 update pine_teaser_fixture.replies o set state='inflight',attempts=o.attempts+1,claim=p_claim,lease_until=t+30000
 from candidate c where o.event_id=c.event_id returning jsonb_build_object('eventId',o.event_id,'recipient',o.recipient,'kind',o.kind,'attempts',o.attempts) into result;
 return result;
end $$;
create function pine_teaser_fixture.ready_reply(p_day date,p_event text,p_claim uuid) returns boolean
language sql security definer set search_path=pg_catalog as $$
 select exists(select 1 from pine_teaser_fixture.replies o join pine_teaser_fixture.reservations r using(day)
 cross join pine_teaser_fixture.fixture_clock c
 where o.day=p_day and o.event_id=p_event and o.state='inflight' and o.claim=p_claim and o.lease_until>c.now_ms and r.active)
$$;
create function pine_teaser_fixture.finish_reply(p_day date,p_event text,p_claim uuid,p_outcome text,p_delay bigint) returns text
language plpgsql security definer set search_path=pg_catalog as $$
declare enabled boolean; t bigint; result text;
begin
 if p_claim is null or p_outcome is null or p_outcome not in ('sent','retry','failed','uncertain') or p_delay is null or
    (p_outcome='retry' and p_delay not between 1000 and 3600000) or (p_outcome<>'retry' and p_delay<>0) then raise exception 'invalid outcome'; end if;
 select active into enabled from pine_teaser_fixture.reservations where day=p_day for update;
 if not found then return 'uncertain'; end if;
 select now_ms into t from pine_teaser_fixture.fixture_clock where singleton;
 update pine_teaser_fixture.replies set state='uncertain',claim=null,lease_until=null where day=p_day and state='inflight' and lease_until<=t;
 update pine_teaser_fixture.replies set state=case when p_outcome='retry' and attempts<3 and enabled then 'queued' when p_outcome='retry' then 'failed' else p_outcome end,
 due_at=t+p_delay,claim=null,lease_until=null
 where day=p_day and event_id=p_event and state='inflight' and claim=p_claim and lease_until>t
 returning state into result;
 return case when result='queued' then 'retry' else coalesce(result,'uncertain') end;
end $$;
revoke all on all functions in schema pine_teaser_fixture from public,pine_teaser_fixture_host,pine_teaser_fixture_anon;
grant execute on all functions in schema pine_teaser_fixture to pine_teaser_fixture_worker;
commit;
