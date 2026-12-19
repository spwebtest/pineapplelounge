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
  return new_revision; -- NULL means another worker won, or setup/session mismatched.
end $$;
revoke all on function pine_quiz_fixture.load_checkpoint(uuid,text),pine_quiz_fixture.commit_checkpoint(uuid,text,bigint,jsonb) from public;
grant execute on function pine_quiz_fixture.load_checkpoint(uuid,text),pine_quiz_fixture.commit_checkpoint(uuid,text,bigint,jsonb) to pine_quiz_fixture_worker;
commit;
