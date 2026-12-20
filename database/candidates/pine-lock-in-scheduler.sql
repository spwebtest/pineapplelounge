-- Apply only in Pineapple Games Test, after the existing six-clue game.
-- The owner can schedule and cancel. The worker can only discover the current window.
begin;
create role pine_lock_owner_login nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls connection limit 3;
grant usage on schema pine_lock_in_test to pine_lock_owner_login;
alter table pine_lock_in_test.rounds add column game text not null default 'lock-in-movie'
 check(game in ('lock-in-movie','lock-in-scotty','lock-in-celebrity','lock-in-song',
  'lock-in-mystery-monday','lock-in-mystery-member','lock-in-custom'));
create index lock_in_game_times on pine_lock_in_test.rounds(opens_at,until_at) where enabled;
create function pine_lock_in_test.owner_schedule(p_game text,p_start bigint,p_minutes integer,p_clues text[],p_answer text,p_aliases text[])
returns text language plpgsql security definer set search_path=pg_catalog as $$
declare
 t bigint; finish bigint; stop_at bigint; names text[];
 id text:='lock-'||gen_random_uuid()::text;
begin
 perform pg_advisory_xact_lock(806,20261220);
 t:=floor(extract(epoch from clock_timestamp())*1000)::bigint;
 if p_game is null or p_game not in ('lock-in-movie','lock-in-scotty','lock-in-celebrity','lock-in-song',
  'lock-in-mystery-monday','lock-in-mystery-member','lock-in-custom')
  or p_start is null or p_start%60000<>0 or p_start not between t+120000 and t+7776000000
  or p_minutes is null or p_minutes not in (1,2,5,10,15,30,60)
  or p_clues is null or array_ndims(p_clues)<>1 or array_lower(p_clues,1)<>1 or cardinality(p_clues)<>6
  or (select count(distinct lower(btrim(c))) from unnest(p_clues) c)<>6
  or exists(select from unnest(p_clues) c where c is null or length(btrim(c)) not between 1 and 300)
  or p_answer is null or length(btrim(p_answer)) not between 1 and 120
  or p_aliases is null or cardinality(p_aliases)>12 or array_ndims(p_aliases)>1
  or exists(select from unnest(p_aliases) a where a is null or length(btrim(a)) not between 1 and 120)
  then raise exception 'Invalid game' using errcode='22023'; end if;
 finish:=p_start+6::bigint*p_minutes*60000;
 stop_at:=finish+300000;
 if exists(select from pine_lock_in_test.rounds where enabled and opens_at<stop_at and until_at>p_start)
  or exists(select from pine_daily_queue_test.rounds where enabled and approved and starts<stop_at and ends+300000>p_start)
  or (select count(*) from pine_lock_in_test.rounds where enabled and opens_at>t)>=50
  then raise exception 'Time already reserved' using errcode='23P01'; end if;
 select array_agg(distinct lower(btrim(regexp_replace(a,'[[:space:]]+',' ','g'))))
 into names from unnest(array_prepend(p_answer,p_aliases)) a;
 insert into pine_lock_in_test.rounds(round_id,game,chat_id,topic_id,opens_at,step_ms,closes_at,until_at,
  enabled,clues,answer,variants) values(id,p_game,-1003721235759,806,p_start,p_minutes*60000,finish,
  stop_at,true,p_clues,btrim(regexp_replace(p_answer,'[[:space:]]+',' ','g')),names);
 return id;
end $$;
create function pine_lock_in_test.owner_cancel(p_id text) returns boolean
language plpgsql security definer set search_path=pg_catalog as $$
begin
 perform pg_advisory_xact_lock(806,20261220);
 update pine_lock_in_test.rounds r set enabled=false
  where r.round_id=p_id and r.chat_id=-1003721235759 and r.topic_id=806 and enabled and phase='draft'
  and published=0 and opens_at>floor(extract(epoch from clock_timestamp())*1000)::bigint
  and not exists(select from pine_lock_in_test.outbox o where o.round_id=r.round_id);
 return found;
end $$;
create function pine_lock_in_test.owner_list() returns jsonb
language sql security definer set search_path=pg_catalog as $$
 with wall as materialized (select floor(extract(epoch from clock_timestamp())*1000)::bigint as t),
 rows as (select r.*,wall.t from pine_lock_in_test.rounds r cross join wall
  where r.chat_id=-1003721235759 and r.topic_id=806 and r.until_at>=wall.t-604800000
  order by (enabled and until_at>wall.t) desc,opens_at desc limit 150)
 select coalesce(jsonb_agg(jsonb_build_object('roundId',round_id,'game',game,'opensAt',opens_at,
  'closesAt',closes_at,'minutes',step_ms/60000,'phase',case when not enabled then 'cancelled'
   when phase<>'revealed' and until_at<=t then 'held' else phase end,'published',published)
  order by (enabled and until_at>t) desc,case when until_at>t then opens_at else -opens_at end),'[]'::jsonb)
 from rows
$$;
create function pine_lock_in_test.active_round() returns jsonb
language sql security definer set search_path=pg_catalog as $$
 with wall as materialized (select floor(extract(epoch from clock_timestamp())*1000)::bigint as t)
 select jsonb_build_object('roundId',round_id,'game',game,'opensAt',opens_at,
  'closesAt',closes_at,'stepMs',step_ms,'until',until_at)
 from pine_lock_in_test.rounds r cross join wall
 where enabled and chat_id=-1003721235759 and topic_id=806 and phase in ('draft','open','closed')
 and opens_at<=t and until_at>t order by opens_at limit 1
$$;
revoke all on function pine_lock_in_test.owner_schedule(text,bigint,integer,text[],text,text[]),
 pine_lock_in_test.owner_list(),pine_lock_in_test.owner_cancel(text),pine_lock_in_test.active_round()
 from public,anon,authenticated,service_role,pine_teaser_worker,pine_lock_owner_login;
grant execute on function pine_lock_in_test.owner_schedule(text,bigint,integer,text[],text,text[]),
 pine_lock_in_test.owner_list(),pine_lock_in_test.owner_cancel(text) to pine_lock_owner_login;
grant execute on function pine_lock_in_test.active_round() to pine_teaser_worker;
commit;
