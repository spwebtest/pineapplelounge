-- CI-only PostgreSQL prototype. DO NOT apply to the live project.
-- Synthetic roles and identity function model the trusted API gateway, not real Supabase Auth.
begin;
create role pine_fixture_anon nologin;
create role pine_fixture_authenticated nologin;
create schema pine_draft_fixture;
revoke all on schema pine_draft_fixture from public;
grant usage on schema pine_draft_fixture to pine_fixture_anon,pine_fixture_authenticated;
create function pine_draft_fixture.uid() returns uuid language sql stable
  set search_path=pg_catalog
  as $$select nullif(current_setting('pine_fixture.uid', true),'')::uuid$$;
revoke all on function pine_draft_fixture.uid() from public;
grant execute on function pine_draft_fixture.uid() to pine_fixture_authenticated;

create table pine_draft_fixture.hosts (owner_id uuid primary key);
alter table pine_draft_fixture.hosts enable row level security;
grant select on pine_draft_fixture.hosts to pine_fixture_authenticated;
create policy own_membership on pine_draft_fixture.hosts for select to pine_fixture_authenticated
  using (owner_id = (select pine_draft_fixture.uid()));

create function pine_draft_fixture.valid_plan(p jsonb) returns boolean language plpgsql immutable
  set search_path=pg_catalog as $$
declare row_item record;
begin
  if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text)>65536
    or p->'version' is distinct from '1'::jsonb
    or jsonb_typeof(p->'assignments') is distinct from 'object' then return false; end if;
  if (select count(*) from jsonb_object_keys(p))<>2 then return false; end if;
  if (select count(*) from jsonb_object_keys(p->'assignments'))>500 then return false; end if;
  for row_item in select key,value from jsonb_each(p->'assignments') loop
    if length(row_item.key)>1024 or row_item.key !~ '^[A-Za-z0-9][A-Za-z0-9:_%.!~*()\x27-]*$'
      or jsonb_typeof(row_item.value) is distinct from 'array' then return false; end if;
    if jsonb_array_length(row_item.value)>100 then return false; end if;
    if exists(select 1 from jsonb_array_elements(row_item.value) e(v)
      where jsonb_typeof(v) is distinct from 'string' or (v#>>'{}') !~ '^[a-z][a-z0-9-]{0,63}$') then return false; end if;
    if (select count(*) from jsonb_array_elements(row_item.value)) <>
      (select count(distinct v) from jsonb_array_elements(row_item.value) e(v)) then return false; end if;
  end loop;
  return true;
end $$;
revoke all on function pine_draft_fixture.valid_plan(jsonb) from public;
grant execute on function pine_draft_fixture.valid_plan(jsonb) to pine_fixture_authenticated;

create table pine_draft_fixture.drafts (
  owner_id uuid primary key,
  revision bigint not null check(revision>0),
  plan jsonb not null check(pine_draft_fixture.valid_plan(plan))
);
alter table pine_draft_fixture.drafts enable row level security;
grant select,insert on pine_draft_fixture.drafts to pine_fixture_authenticated;
grant update(revision,plan) on pine_draft_fixture.drafts to pine_fixture_authenticated;
create policy host_read on pine_draft_fixture.drafts for select to pine_fixture_authenticated
  using(owner_id=(select pine_draft_fixture.uid()) and exists(select 1 from pine_draft_fixture.hosts h where h.owner_id=drafts.owner_id));
create policy host_insert on pine_draft_fixture.drafts for insert to pine_fixture_authenticated
  with check(owner_id=(select pine_draft_fixture.uid()) and revision=1 and exists(select 1 from pine_draft_fixture.hosts h where h.owner_id=drafts.owner_id));
create policy host_update on pine_draft_fixture.drafts for update to pine_fixture_authenticated
  using(owner_id=(select pine_draft_fixture.uid()) and exists(select 1 from pine_draft_fixture.hosts h where h.owner_id=drafts.owner_id))
  with check(owner_id=(select pine_draft_fixture.uid()) and exists(select 1 from pine_draft_fixture.hosts h where h.owner_id=drafts.owner_id));

-- A stale expected revision returns NULL rather than replacing a newer draft.
-- No SECURITY DEFINER; the caller's actual privileges and RLS always apply.
create function pine_draft_fixture.save_draft(expected_revision bigint, p jsonb) returns bigint
language plpgsql security invoker set search_path=pg_catalog as $$
declare result bigint;
begin
  if expected_revision is null or expected_revision<0 or expected_revision=9223372036854775807
    or not pine_draft_fixture.valid_plan(p) then raise exception 'invalid draft' using errcode='22023'; end if;
  if expected_revision=0 then
    insert into pine_draft_fixture.drafts(owner_id,revision,plan)
    values(pine_draft_fixture.uid(),1,p)
    on conflict(owner_id) do nothing returning revision into result;
  else
    update pine_draft_fixture.drafts set revision=expected_revision+1,plan=p
    where owner_id=pine_draft_fixture.uid() and revision=expected_revision returning revision into result;
  end if;
  return result;
end $$;
revoke all on function pine_draft_fixture.save_draft(bigint,jsonb) from public;
grant execute on function pine_draft_fixture.save_draft(bigint,jsonb) to pine_fixture_authenticated;

insert into pine_draft_fixture.hosts values ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002');
set local role pine_fixture_authenticated;
select set_config('pine_fixture.uid','00000000-0000-0000-0000-000000000001',true);
do $$
declare rev bigint;
begin
  rev:=pine_draft_fixture.save_draft(0,'{"version":1,"assignments":{"polo-game":["intro"],"catalogue:Christmas%20Quiz":["countdown"]}}');
  if rev is distinct from 1 then raise exception 'first save failed'; end if;
  if pine_draft_fixture.save_draft(0,'{"version":1,"assignments":{}}') is not null then raise exception 'duplicate create overwrote'; end if;
  rev:=pine_draft_fixture.save_draft(1,'{"version":1,"assignments":{"polo-game":["intro","outro"]}}');
  if rev is distinct from 2 then raise exception 'revision update failed'; end if;
  if pine_draft_fixture.save_draft(1,'{"version":1,"assignments":{}}') is not null then raise exception 'stale update overwrote'; end if;
  if (select plan->'assignments'->'polo-game' from pine_draft_fixture.drafts) is distinct from '["intro","outro"]'::jsonb then raise exception 'draft content lost'; end if;
  begin
    perform pine_draft_fixture.save_draft(2,'{"version":1,"assignments":{"polo-game":["intro","intro"]}}');
    raise exception 'duplicate component accepted';
  exception when sqlstate '22023' then null; end;
  begin
    perform pine_draft_fixture.save_draft(2,'{"version":1,"assignments":{},"answer":"private"}');
    raise exception 'unexpected top-level content accepted';
  exception when sqlstate '22023' then null; end;
end $$;
select set_config('pine_fixture.uid','00000000-0000-0000-0000-000000000002',true);
do $$
declare n integer;
begin
  select count(*) into n from pine_draft_fixture.drafts;
  if n<>0 then raise exception 'other host draft visible'; end if;
  update pine_draft_fixture.drafts set revision=3 where owner_id='00000000-0000-0000-0000-000000000001';
  get diagnostics n=row_count;
  if n<>0 then raise exception 'other host draft changed'; end if;
  begin
    insert into pine_draft_fixture.drafts values ('00000000-0000-0000-0000-000000000001',1,'{"version":1,"assignments":{}}');
    raise exception 'other owner insert accepted';
  exception when insufficient_privilege then null; end;
  if pine_draft_fixture.save_draft(0,'{"version":1,"assignments":{}}') is distinct from 1 then raise exception 'second host save failed'; end if;
end $$;
select set_config('pine_fixture.uid','00000000-0000-0000-0000-000000000003',true);
do $$
begin
  if exists(select 1 from pine_draft_fixture.drafts) then raise exception 'nonhost read'; end if;
  begin
    perform pine_draft_fixture.save_draft(0,'{"version":1,"assignments":{}}');
    raise exception 'nonhost write';
  exception when insufficient_privilege then null; end;
end $$;
set local role pine_fixture_anon;
do $$
begin
  begin
    perform pine_draft_fixture.save_draft(0,'{"version":1,"assignments":{}}');
    raise exception 'anonymous save executable';
  exception when insufficient_privilege then null; end;
  begin
    perform count(*) from pine_draft_fixture.drafts;
    raise exception 'anonymous draft read';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
select 'PASS: isolated draft persistence, stale revision rejection, owner and host isolation, anonymous denial, validated payload; transaction rolled back' as result;
