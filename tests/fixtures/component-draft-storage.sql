-- CI-only PostgreSQL prototype. DO NOT apply to the live project.
-- Synthetic roles and identity function model the trusted API gateway, not real Supabase Auth.
begin;
\ir component-draft-schema.sql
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
