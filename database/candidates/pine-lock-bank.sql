-- Isolated Games Test project only, after pine-lock-in-scheduler.sql.
-- No catalogue answers in the public site or source repository.
begin;
create schema pine_lock_bank_test;
revoke all on schema pine_lock_bank_test from public, anon, authenticated, service_role, pine_teaser_worker;
grant usage on schema pine_lock_bank_test to pine_lock_owner_login;

create table pine_lock_bank_test.cards (
 id text primary key check (id ~ '^[a-z][a-z0-9-]{1,39}$'),
 game text not null check (game in ('lock-in-movie','lock-in-song','lock-in-scotty','lock-in-celebrity','lock-in-mystery-monday')),
 answer text not null check (length(btrim(answer)) between 1 and 120),
 aliases text[] not null check (cardinality(aliases) <= 12 and array_position(aliases,null) is null),
 indirect text[] not null check (cardinality(indirect)=10 and array_position(indirect,null) is null),
 direct text[] not null check (cardinality(direct)=6 and array_position(direct,null) is null),
 unique(game,answer)
);
create table pine_lock_bank_test.defaults (
 owner_slot boolean primary key default true check(owner_slot),
 revision integer not null default 0 check(revision>=0),
 difficulty text not null default 'hard' check(difficulty in ('easy','medium','hard','expert','nightmare','random')),
 indirect boolean not null default true,
 by_game jsonb not null default '{}' check(jsonb_typeof(by_game)='object')
);
insert into pine_lock_bank_test.defaults default values;
alter table pine_lock_bank_test.cards enable row level security;
alter table pine_lock_bank_test.defaults enable row level security;
revoke all on all tables in schema pine_lock_bank_test from public, anon, authenticated, service_role, pine_teaser_worker, pine_lock_owner_login;

-- The owner login is the authenticated edge function's single, restricted database role.
-- Only this routine correlates a bank title with an existing booking. Never return schedule contents.
create function pine_lock_bank_test.catalogue() returns jsonb
language sql stable security definer set search_path=pg_catalog as $$
 select jsonb_build_object(
  'preferences',jsonb_build_object('revision',d.revision,'difficulty',d.difficulty,'indirect',d.indirect,'byGame',d.by_game),
  'items', coalesce((
   select jsonb_agg(jsonb_build_object('id',c.id,'game',c.game,'answer',c.answer,
    'used',exists(select from pine_lock_in_test.rounds r
      where r.enabled and r.game=c.game and r.chat_id=-1003721235759 and r.topic_id=806
       and (lower(c.answer)=any(r.variants) or lower(r.answer)=any(array(select lower(s) from unnest(c.aliases) s)))))
     order by lower(c.answer),c.id)
   from pine_lock_bank_test.cards c),'[]'::jsonb))
 from pine_lock_bank_test.defaults d where d.owner_slot
$$;
create function pine_lock_bank_test.pick(p_id text) returns jsonb
language sql stable security definer set search_path=pg_catalog as $$
 select jsonb_build_object('id',id,'game',game,'answer',answer,'aliases',aliases,'indirect',indirect,'direct',direct)
 from pine_lock_bank_test.cards where id=p_id
$$;
create function pine_lock_bank_test.save_preferences(p_revision integer,p_difficulty text,p_indirect boolean,p_games jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare result jsonb;
begin
 if p_revision is null or p_revision<0 or p_difficulty is null or p_indirect is null or p_games is null
  or p_difficulty not in ('easy','medium','hard','expert','nightmare','random') or jsonb_typeof(p_games)<>'object'
  then raise exception 'Invalid default' using errcode='22023'; end if;
 if exists(select from jsonb_each_text(p_games) where
   key not in ('lock-in-movie','lock-in-song','lock-in-scotty','lock-in-celebrity','lock-in-mystery-monday')
   or value is null or value not in ('easy','medium','hard','expert','nightmare','random'))
  then raise exception 'Invalid game preference' using errcode='22023'; end if;
 update pine_lock_bank_test.defaults set revision=revision+1,difficulty=p_difficulty,indirect=p_indirect,by_game=p_games
 where owner_slot and revision=p_revision
 returning jsonb_build_object('revision',revision,'difficulty',difficulty,'indirect',indirect,'byGame',by_game) into result;
 if not found then raise exception 'Defaults changed' using errcode='23P01'; end if;
 return result;
end $$;
revoke all on all functions in schema pine_lock_bank_test from public, anon, authenticated, service_role, pine_teaser_worker;
grant execute on function pine_lock_bank_test.catalogue(),pine_lock_bank_test.pick(text),
 pine_lock_bank_test.save_preferences(integer,text,boolean,jsonb) to pine_lock_owner_login;
commit;
