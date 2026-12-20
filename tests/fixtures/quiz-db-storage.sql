-- Disposable CI PostgreSQL fixture ONLY. Never apply to a real project.
-- Worker is a trusted synthetic server role, not a real Supabase Auth role.
\set ON_ERROR_STOP on
begin;
create role pine_quiz_fixture_worker nologin;
create role pine_quiz_fixture_host nologin;
create role pine_quiz_fixture_anon nologin;
create schema pine_quiz_fixture;
revoke all on schema pine_quiz_fixture from public;
grant usage on schema pine_quiz_fixture to pine_quiz_fixture_worker,pine_quiz_fixture_host,pine_quiz_fixture_anon;

create function pine_quiz_fixture.valid_checkpoint(p jsonb) returns boolean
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
revoke all on function pine_quiz_fixture.valid_checkpoint(jsonb) from public;

create table pine_quiz_fixture.sessions(
  session_id uuid primary key,
  setup_hash text not null check(setup_hash ~ '^[a-f0-9]{64}$'),
  revision bigint not null default 0 check(revision>=0),
  checkpoint jsonb,
  check((revision=0 and checkpoint is null) or (revision>0 and checkpoint is not null and pine_quiz_fixture.valid_checkpoint(checkpoint)))
);
alter table pine_quiz_fixture.sessions enable row level security;
-- Accepted-event acknowledgements only. Derived from checkpoint; no raw guesses.
create table pine_quiz_fixture.reply_outbox(
 session_id uuid not null references pine_quiz_fixture.sessions(session_id),
 event_id text not null check(event_id ~ '^telegram:[0-9]{1,16}$'),
 recipient bigint not null check(recipient between 1 and 9007199254740991),
 kind text not null check(kind in ('recorded','passed')),
 state text not null default 'pending' check(state in ('pending','inflight','sent','uncertain','failed')),
 attempts integer not null default 0 check(attempts between 0 and 3),
 due_at bigint not null default 0 check(due_at>=0),
 claim_id uuid,
 lease_until bigint,
 primary key(session_id,event_id)
);
alter table pine_quiz_fixture.reply_outbox enable row level security;
revoke all on pine_quiz_fixture.reply_outbox from public,pine_quiz_fixture_worker,pine_quiz_fixture_host,pine_quiz_fixture_anon;

revoke all on pine_quiz_fixture.sessions from public,pine_quiz_fixture_worker,pine_quiz_fixture_host,pine_quiz_fixture_anon;

-- No direct table grants, no public or host access to private checkpoints.
-- Definer is fixture owner, only trusted worker executes these fixed, qualified functions.
create function pine_quiz_fixture.load_checkpoint(p_id uuid,p_hash text) returns jsonb
language sql security definer set search_path=pg_catalog as $$
  select jsonb_build_object('revision',revision,'checkpoint',checkpoint)
  from pine_quiz_fixture.sessions where session_id=p_id and setup_hash=p_hash
$$;
create function pine_quiz_fixture.commit_checkpoint(p_id uuid,p_hash text,p_revision bigint,p_checkpoint jsonb) returns bigint
language plpgsql security definer set search_path=pg_catalog as $$
declare new_revision bigint;
begin
  if p_revision is null or p_revision<0 or p_revision>=9007199254740991 or not pine_quiz_fixture.valid_checkpoint(p_checkpoint)
    then raise exception 'invalid checkpoint' using errcode='22023'; end if;
  update pine_quiz_fixture.sessions set revision=revision+1,checkpoint=p_checkpoint
    where session_id=p_id and setup_hash=p_hash and revision=p_revision
    returning revision into new_revision;
  if new_revision is not null then
    insert into pine_quiz_fixture.reply_outbox(session_id,event_id,recipient,kind)
      select p_id,e->>'eventId',(e->>'playerId')::bigint,case when (e->>'passed')::boolean then 'passed' else 'recorded' end
      from jsonb_array_elements(p_checkpoint->'entries') a(e) where e->>'kind'='accepted'
      on conflict(session_id,event_id) do nothing;
  end if;
  return new_revision; -- NULL means another worker won, or setup/session mismatched.
end $$;
revoke all on function pine_quiz_fixture.load_checkpoint(uuid,text),pine_quiz_fixture.commit_checkpoint(uuid,text,bigint,jsonb) from public;
grant execute on function pine_quiz_fixture.load_checkpoint(uuid,text),pine_quiz_fixture.commit_checkpoint(uuid,text,bigint,jsonb) to pine_quiz_fixture_worker;
-- Only a scoped trusted worker can claim and finalize a private intent.
create function pine_quiz_fixture.claim_reply(p_id uuid,p_hash text,p_now bigint,p_claim uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare result jsonb;
begin
 if p_now is null or p_now<0 or p_now>9007199254700000 or p_claim is null then raise exception 'invalid claim'; end if;
 if not exists(select 1 from pine_quiz_fixture.sessions where session_id=p_id and setup_hash=p_hash) then return null; end if;
 -- Expired in-flight sends are ambiguous, never automatically resend.
 update pine_quiz_fixture.reply_outbox set state='uncertain',claim_id=null,lease_until=null
  where session_id=p_id and state='inflight' and lease_until<=p_now;
 with candidate as (
   select event_id from pine_quiz_fixture.reply_outbox
   where session_id=p_id and state='pending' and due_at<=p_now and attempts<3
   order by due_at,event_id limit 1 for update skip locked
 )
 update pine_quiz_fixture.reply_outbox o set state='inflight',attempts=o.attempts+1,claim_id=p_claim,lease_until=p_now+30000
 from candidate c where o.session_id=p_id and o.event_id=c.event_id
 returning jsonb_build_object('eventId',o.event_id,'recipient',o.recipient,'kind',o.kind,'attempts',o.attempts) into result;
 return result;
end $$;
create function pine_quiz_fixture.finish_reply(p_id uuid,p_hash text,p_event text,p_claim uuid,p_now bigint,p_outcome text,p_delay bigint) returns boolean
language plpgsql security definer set search_path=pg_catalog as $$
declare changed integer;
begin
 if p_now is null or p_now<0 or p_now>9007199254700000 or p_event is null or p_claim is null or p_outcome is null
    or p_outcome not in ('sent','retry','failed','uncertain') or p_delay is null or p_delay<0 or p_delay>3600000
    or (p_outcome='retry' and p_delay<1000) or (p_outcome<>'retry' and p_delay<>0) then raise exception 'invalid outcome'; end if;
 update pine_quiz_fixture.reply_outbox o set
  state=case when p_outcome='retry' and attempts<3 then 'pending' when p_outcome='retry' then 'failed' else p_outcome end,
  due_at=p_now+p_delay,claim_id=null,lease_until=null
 where session_id=p_id and event_id=p_event and claim_id=p_claim and state='inflight' and lease_until>p_now
 and exists(select 1 from pine_quiz_fixture.sessions s where s.session_id=p_id and s.setup_hash=p_hash);
 get diagnostics changed=row_count;
 return changed=1;
end $$;
revoke all on function pine_quiz_fixture.claim_reply(uuid,text,bigint,uuid),pine_quiz_fixture.finish_reply(uuid,text,text,uuid,bigint,text,bigint) from public;
grant execute on function pine_quiz_fixture.claim_reply(uuid,text,bigint,uuid),pine_quiz_fixture.finish_reply(uuid,text,text,uuid,bigint,text,bigint) to pine_quiz_fixture_worker;
commit;
