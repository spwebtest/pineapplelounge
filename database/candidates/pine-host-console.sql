-- Pineapple Games Test only. Install after pine-host-day. No posts, bookings or clock changes.
begin;
create schema pine_host_test;
revoke all on schema pine_host_test from public,anon,authenticated,service_role,pine_teaser_worker,pine_lock_owner_login;
grant usage on schema pine_host_test to pine_lock_owner_login;

-- 'held' is already excluded by worker discovery, cron and private answer intake.
-- Distinguish host pauses from transport holds: the latter are never resumable here.
create table pine_host_test.controls (
 round_id text primary key references pine_lock_in_test.rounds(round_id) on delete cascade,
 tag_start bigint not null,
 version integer not null check(version>0),
 mode text not null check(mode in ('running','paused','stopped')),
 paused_at bigint,
 check((mode='paused')=(paused_at is not null))
);
create table pine_host_test.library (
 singleton boolean primary key default true check(singleton),
 revision integer not null default 0 check(revision>=0),
 lines jsonb not null default '{}' check(jsonb_typeof(lines)='object')
);
insert into pine_host_test.library default values;
alter table pine_host_test.controls enable row level security;
alter table pine_host_test.library enable row level security;
revoke all on all tables in schema pine_host_test from public,anon,authenticated,service_role,pine_teaser_worker,pine_lock_owner_login;

create function pine_host_test.banter() returns jsonb
language sql stable security definer set search_path=pg_catalog as $$
 select jsonb_build_object('revision',revision,'lines',lines) from pine_host_test.library where singleton
$$;

create function pine_host_test.save_banter(p_revision integer,p_lines jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare tone record; stage record; saved jsonb;
begin
 if p_revision is null or p_revision<0 or p_revision>=2147483647
   or jsonb_typeof(p_lines) is distinct from 'object'
  then raise exception 'Invalid library' using errcode='22023'; end if;
 for tone in select * from jsonb_each(p_lines) loop
  if tone.key not in ('friendly','cheeky') or jsonb_typeof(tone.value)<>'object'
    then raise exception 'Invalid voice' using errcode='22023'; end if;
  for stage in select * from jsonb_each(tone.value) loop
   if stage.key not in ('opening','halfway','last','locked','passed','finalPass','reveal',
                       'winner','joint','none','missed','showdown')
     or jsonb_typeof(stage.value)<>'array'
    then raise exception 'Invalid stage' using errcode='22023'; end if;
   if jsonb_array_length(stage.value) not between 1 and 5
     or exists(select from jsonb_array_elements(stage.value) s where jsonb_typeof(s)<>'string')
     or exists(select from jsonb_array_elements_text(stage.value) s where length(s) not between 1 and 100
       or s<>btrim(s) or s ~ '[[:cntrl:]]' or position(chr(8232) in s)>0 or position(chr(8233) in s)>0)
     or (select count(distinct s) from jsonb_array_elements_text(stage.value) s)<>jsonb_array_length(stage.value)
    then raise exception 'Invalid lines' using errcode='22023'; end if;
  end loop;
 end loop;
 update pine_host_test.library set revision=revision+1,lines=p_lines where singleton and revision=p_revision
  returning jsonb_build_object('revision',revision,'lines',lines) into saved;
 if not found then raise exception 'Library changed' using errcode='23P01'; end if;
 return saved;
end $$;

-- Keep the existing clock and webhook contract when there is no custom copy or shift.
-- A shifted schedule keeps the original Telegram button tag and delivered clue timestamp.
create or replace function pine_lock_in_test.active_round() returns jsonb
language sql security definer set search_path=pg_catalog as $$
 with wall as materialized (select pine_daily_queue_test.ms() as t)
 select jsonb_build_object('roundId',round_id,'game',game,'opensAt',opens_at,
  'closesAt',closes_at,'stepMs',step_ms,'until',until_at)
  || case when s.kind is null then '{}'::jsonb else jsonb_build_object('kind',s.kind,'tone',s.tone) end
  || case when l.lines->s.tone <> '{}'::jsonb then jsonb_build_object('banter',l.lines->s.tone) else '{}'::jsonb end
  || case when c.tag_start<>r.opens_at then jsonb_build_object('tagStart',c.tag_start,
       'published',r.published,'publishedAt',r.published_at) else '{}'::jsonb end
 from pine_lock_in_test.rounds r left join pine_week_test.style s using(round_id)
 left join pine_host_test.controls c using(round_id) cross join wall cross join pine_host_test.library l
 where l.singleton and r.enabled and r.chat_id=-1003721235759 and r.topic_id=806 and r.phase in ('draft','open','closed')
 and r.opens_at<=t and r.until_at>t order by r.opens_at limit 1
$$;

-- Keep the original start date in both scheduler views. Only the internal
-- six-slot clock moves. Scheduled games created before this migration keep their exact shape.
create or replace function pine_lock_in_test.owner_list() returns jsonb
language sql security definer set search_path=pg_catalog as $$
 with wall as materialized (select pine_daily_queue_test.ms() as t),
 rows as (select r.*,s.kind,s.tone,s.card_id,c.mode,coalesce(c.tag_start,r.opens_at) as first_at,wall.t
  from pine_lock_in_test.rounds r left join pine_week_test.style s using(round_id)
  left join pine_host_test.controls c using(round_id) cross join wall
  where r.chat_id=-1003721235759 and r.topic_id=806 and (r.until_at>=wall.t-604800000 or c.mode='paused')
  order by (r.enabled and r.until_at>wall.t) desc,r.opens_at desc limit 150)
 select coalesce(jsonb_agg(jsonb_build_object('roundId',round_id,'game',game,'opensAt',first_at,
  'closesAt',closes_at,'minutes',step_ms/60000,'phase',case when not enabled then 'cancelled'
   when phase<>'revealed' and until_at<=t then 'held' else phase end,'published',published)
  || case when tone is null then '{}'::jsonb when card_id is null then jsonb_build_object('tone',tone)
     else jsonb_build_object('kind',kind,'tone',tone) end
  || case when mode in ('paused','stopped') then jsonb_build_object('control',mode) else '{}'::jsonb end
  order by (enabled and until_at>t) desc,case when until_at>t then first_at else -first_at end),'[]'::jsonb)
 from rows
$$;

-- Use the same checks to advertise and execute a control. Do not intervene
-- in a claimed, queued or uncertain send or revive an automatic delivery hold.
create function pine_host_test.actions(r pine_lock_in_test.rounds,t bigint) returns text[]
language plpgsql stable set search_path=pg_catalog as $$
declare result text[]:='{}'; due_at bigint:=r.opens_at+r.published::bigint*r.step_ms;
begin
 if not r.enabled or r.chat_id<>-1003721235759 or r.topic_id<>806
   or r.round_id !~ '^lock-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
   or exists(select from pine_lock_in_test.outbox o where o.round_id=r.round_id and o.state<>'sent')
  then return result; end if;
 if r.phase='draft' and r.published=0 and r.opens_at>t
   and not exists(select from pine_lock_in_test.outbox o where o.round_id=r.round_id)
  then return array['cancel']; end if;
 if exists(select from pine_week_test.style s where s.round_id=r.round_id and s.kind='showdown')
  then return result; end if;
 if r.phase='held' and exists(select from pine_host_test.controls c where c.round_id=r.round_id and c.mode='paused')
  then return array['resume','stop']; end if;
 if r.phase='open' and r.published between 1 and 6 and t>=r.published_at and t<due_at
   and pine_lock_in_test.in_window(r,r.published,t) then
  result:=array['pause'];
  if (t/60000+1)*60000<due_at then result:=array_append(result,'advance'); end if;
  result:=array_append(result,'stop');
 end if;
 return result;
end $$;

-- No question, answer, guess text, user identifier, Telegram destination or raw outbox data.
-- Public formats are monitor-only. For those, locks is the number of accepted guesses.
create function pine_host_test.dashboard() returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare
 t bigint:=pine_daily_queue_test.ms();
 recent bigint:=t-604800000;
 hot jsonb:='[]'; board jsonb;
begin
 -- Some isolated installations only have the Lock In and Daily Teaser engines.
 if to_regclass('pine_hot_cold_test.rounds') is not null and to_regclass('pine_hot_cold_test.guesses') is not null then
  select coalesce(jsonb_agg(jsonb_build_object(
   'roundId',r.round_id,'game','hot','kind','hot','tone','classic',
   'phase',case when r.phase<>'revealed' and t>=r.closes_at then 'held'
          when r.phase='starting' then 'draft' else r.phase end,
   'opensAt',r.opens_at,'closesAt',r.closes_at-300000,'minutes',0,'published',0,'version',0,
   'players',g.players,'locks',g.total,'correct',g.correct,'passes',0,
   'nextAt',case when r.phase in ('draft','starting') and r.opens_at>t then r.opens_at
          when r.phase='open' and r.closes_at-300000>t then r.closes_at-300000 end,
   'actions','[]'::jsonb)),'[]'::jsonb)
   into hot
  from pine_hot_cold_test.rounds r
  cross join lateral (select count(distinct player_id) players,count(*) total,
    count(distinct player_id) filter(where correct) as correct
    from pine_hot_cold_test.guesses where round_id=r.round_id) g
  where r.enabled and r.chat_id=-1003721235759 and r.topic_id=806 and r.closes_at>=recent
   and r.closes_at-300000>r.opens_at;
 end if;
 with locks as (
  select jsonb_build_object('roundId',r.round_id,'game',r.game,'kind',coalesce(s.kind,'lock'),
   'tone',coalesce(s.tone,'classic'),
   'phase',case when not r.enabled then 'cancelled' when c.mode in ('paused','stopped') then c.mode
     when s.kind='showdown' and r.phase='revealed' and t<r.closes_at then 'open'
     when r.phase<>'revealed' and t>=r.until_at then 'held' else r.phase end,
   'opensAt',coalesce(c.tag_start,r.opens_at),'closesAt',r.closes_at,'minutes',r.step_ms/60000,
   'published',r.published,'players',g.players,'locks',g.locked,'correct',g.correct,'passes',g.passes,
   'nextAt',case when not r.enabled or t>=r.until_at then null
     when s.kind='showdown' and r.phase='revealed' and t<r.closes_at then r.closes_at
     when r.phase in ('draft','open','closed') then r.opens_at+r.published::bigint*r.step_ms end,
   'version',coalesce(c.version,0),'actions',pine_host_test.actions(r,t)) as item
  from pine_lock_in_test.rounds r left join pine_week_test.style s using(round_id)
   left join pine_host_test.controls c using(round_id)
   cross join lateral (select count(distinct player_id) players,count(*) filter(where not passed) as locked,
    count(*) filter(where correct) as correct,count(*) filter(where passed) as passes
    from pine_lock_in_test.entries where round_id=r.round_id) g
  where r.chat_id=-1003721235759 and r.topic_id=806 and (r.until_at>=recent or c.mode='paused')
 ), teasers as (
  select jsonb_build_object('roundId',r.round_id,'game','teaser','kind','teaser','tone','classic',
   'phase',case when r.held or (r.phase not in ('cancelled','revealed') and t>=r.ends+3600000) then 'held'
     when r.phase='starting' then 'draft' else r.phase end,
   'opensAt',r.starts,'closesAt',r.ends,'minutes',0,'published',r.released,'players',g.players,
   'locks',g.total,'correct',g.correct,'passes',0,
   'nextAt',case when r.held then null when r.phase in ('draft','starting') and r.ends>t then r.starts
     when r.phase='open' then coalesce(r.hint_times[r.released+1],r.ends)
     when r.phase='closed' and r.reveal_mode='scheduled' and t<r.ends+3600000 then r.ends end,
   'version',0,'actions','[]'::jsonb) as item
  from pine_daily_queue_test.rounds r
   cross join lateral (select count(distinct player_id) players,count(*) total,
    count(distinct player_id) filter(where correct) as correct
    from pine_daily_queue_test.guesses where round_id=r.round_id) g
  where r.enabled and r.approved and r.chat_id=-1003721235759 and r.topic_id=806 and r.ends>=recent
 ), merged as (
  select item from locks union all select item from teasers union all select value from jsonb_array_elements(hot)
 ), ordered as (
  select item,(item->>'opensAt')::bigint as started,
    case when item->>'phase' in ('open','paused','closed') then 0
         when item->>'phase'='draft' then 1 else 2 end as priority
  from merged
  order by priority,case when item->>'phase'='draft' then (item->>'opensAt')::bigint
    else -(item->>'opensAt')::bigint end limit 150
 )
 select jsonb_build_object('rounds',coalesce(jsonb_agg(item order by priority,
   case when priority=1 then started else -started end),'[]'::jsonb)) into board from ordered;
 return board;
end $$;

-- Advisory lock serialises reservations. The round lock serialises all actions
-- against worker ticks, delivery claims and private submissions. Counters survive.
create function pine_host_test.control(p_round text,p_action text,p_published integer,p_version integer)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
 r pine_lock_in_test.rounds%rowtype;
 c pine_host_test.controls%rowtype;
 t bigint; shift_ms bigint; moved bigint; finish bigint; expiry bigint;
begin
 if p_round is null or p_action is null or p_action not in ('pause','resume','advance','stop','cancel')
  or p_version is null or p_version<0 or p_published is null or p_published not between 0 and 6
  then raise exception 'Invalid request' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(806,20261220);
 select * into r from pine_lock_in_test.rounds
  where round_id=p_round and chat_id=-1003721235759 and topic_id=806 for update;
 if not found then raise exception 'Unavailable' using errcode='23P01'; end if;
 select * into c from pine_host_test.controls where round_id=p_round;
 t:=pine_daily_queue_test.ms();
 if p_version<>coalesce(c.version,0) or p_published<>r.published or p_version>=2147483647
   or not (p_action=any(pine_host_test.actions(r,t)))
  then raise exception 'Changed or unavailable' using errcode='23P01'; end if;
 if p_action='cancel' then
  if not pine_lock_in_test.owner_cancel(p_round) then raise exception 'Unable to cancel' using errcode='23P01'; end if;
  return pine_host_test.dashboard();
 end if;
 if p_action in ('resume','advance') then
  -- Use the difference between minute boundaries to preserve time remaining
  -- on the current clue. Advance schedules the next slot on the next clock tick.
  if p_action='resume' then
   shift_ms:=(t/60000-c.paused_at/60000)*60000;
  else
   shift_ms:=(t/60000+1)*60000-(r.opens_at+r.published::bigint*r.step_ms);
  end if;
  moved:=r.opens_at+shift_ms;
  finish:=r.closes_at+shift_ms;
  expiry:=r.until_at+shift_ms;
  if moved<0 or moved>t or finish<=t
    or exists(select from pine_lock_in_test.rounds x where x.round_id<>p_round and x.enabled
      and x.opens_at<expiry and x.until_at>t)
    or exists(select from pine_daily_queue_test.rounds x where x.enabled and x.approved
      and x.chat_id=r.chat_id and x.topic_id=r.topic_id and x.starts<expiry and x.ends+300000>t)
   then raise exception 'Time already reserved' using errcode='23P01'; end if;
  if to_regclass('pine_hot_cold_test.rounds') is not null then
   if exists(select from pine_hot_cold_test.rounds x where x.enabled and x.chat_id=r.chat_id
     and x.topic_id=r.topic_id and x.opens_at<expiry and x.closes_at>t and x.phase<>'revealed')
    then raise exception 'Time already reserved' using errcode='23P01'; end if;
  end if;
  update pine_lock_in_test.rounds set opens_at=moved,closes_at=finish,until_at=expiry,phase='open'
   where round_id=p_round;
 else
  update pine_lock_in_test.rounds set phase='held' where round_id=p_round;
 end if;
 insert into pine_host_test.controls(round_id,tag_start,version,mode,paused_at)
 values(p_round,coalesce(c.tag_start,r.opens_at),p_version+1,
  case p_action when 'pause' then 'paused' when 'stop' then 'stopped' else 'running' end,
  case when p_action='pause' then t end)
 on conflict(round_id) do update set version=excluded.version,mode=excluded.mode,paused_at=excluded.paused_at;
 return pine_host_test.dashboard();
end $$;

revoke all on all functions in schema pine_host_test from public,anon,authenticated,service_role,pine_teaser_worker,pine_lock_owner_login;
grant execute on function pine_host_test.dashboard(),pine_host_test.control(text,text,integer,integer),
 pine_host_test.banter(),pine_host_test.save_banter(integer,jsonb) to pine_lock_owner_login;
commit;
