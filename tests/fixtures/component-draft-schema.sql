-- Disposable fixture setup; never apply to real database.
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
