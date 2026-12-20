-- Games Test only. Run after pine-lock-manual.sql. No game content, jobs or bookings.
begin;
create schema pine_week_test;
revoke all on schema pine_week_test from public,anon,authenticated,service_role,pine_teaser_worker,pine_lock_owner_login;
grant usage on schema pine_week_test to pine_lock_owner_login;

-- Weekend content stays private. For a poll, answer holds the question, never a winning side.
create table pine_week_test.extra (
 id text primary key check(id ~ '^[a-z][a-z0-9-]{1,39}$'),
 game text not null check(game in ('showdown','box')),
 answer text not null check(length(btrim(answer)) between 1 and 120 and length(answer)<=120),
 aliases text[] not null default '{}' check(cardinality(aliases)<=12 and array_position(aliases,null) is null),
 clues text[] not null default '{}' check(array_position(clues,null) is null),
 options text[] not null default '{}' check(array_position(options,null) is null),
 unique(game,answer),
 check(case when game='box' then cardinality(clues)=6 and array_lower(clues,1)=1 and cardinality(options)=0
  else cardinality(clues)=0 and cardinality(aliases)=0 and cardinality(options)=2 and array_lower(options,1)=1
   and length(options[1]) between 1 and 60 and length(options[2]) between 1 and 60
   and btrim(options[1])<>'' and btrim(options[2])<>'' and lower(btrim(options[1]))<>lower(btrim(options[2]))
   and length(jsonb_build_object('question',answer,'options',options)::text)<=300 end)
);

-- A queued game's voice is fixed at approval. Standalone bookings with a
-- non-default voice have no card reference and never reserve a weekly slot.
create table pine_week_test.style (
 round_id text primary key references pine_lock_in_test.rounds(round_id) on delete cascade,
 card_id text,
 play_date date not null,
 kind text not null check(kind in ('lock','showdown','box')),
 tone text not null check(tone in ('classic','friendly','cheeky')),
 check(card_id is not null or (kind='lock' and tone<>'classic'))
);
create index week_play_date on pine_week_test.style(play_date);
create index week_card on pine_week_test.style(card_id);
alter table pine_week_test.extra enable row level security;
alter table pine_week_test.style enable row level security;
revoke all on all tables in schema pine_week_test from public,anon,authenticated,service_role,pine_teaser_worker,pine_lock_owner_login;

-- Never enter the private-answer phase for a poll. finish_send holds the round lock
-- and only makes this transition after an on-time delivery receipt. Failed or
-- ambiguous delivery retains the existing held-for-review behaviour.
create function pine_week_test.complete_poll() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
begin
 if exists(select from pine_week_test.style where round_id=new.round_id and kind='showdown') then
  new.phase:='revealed';
 end if;
 return new;
end $$;
create trigger complete_weekly_poll before update of phase on pine_lock_in_test.rounds
 for each row when (new.phase='open' and new.published=1 and new.game='lock-in-custom')
 execute function pine_week_test.complete_poll();

-- The scheduler already checks active daily reservations. Protect the opposite
-- order as well when an approved daily game is activated or rescheduled later.
create function pine_week_test.check_daily_window() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
begin
 if tg_op='UPDATE' then
  if old.enabled and old.approved and old.chat_id=new.chat_id and old.topic_id=new.topic_id
   and old.starts=new.starts and old.ends=new.ends then return new; end if;
 end if;
 perform pg_advisory_xact_lock(806,20261220);
 if exists(select from pine_lock_in_test.rounds where enabled and chat_id=new.chat_id and topic_id=new.topic_id
  and opens_at<new.ends+300000 and until_at>new.starts)
  then raise exception 'Time already reserved' using errcode='23P01'; end if;
 return new;
end $$;
create trigger preserve_game_windows before insert or update of enabled,approved,chat_id,topic_id,starts,ends
 on pine_daily_queue_test.rounds for each row
 when (new.enabled and new.approved and new.chat_id=-1003721235759 and new.topic_id=806)
 execute function pine_week_test.check_daily_window();

-- Keep default standalone contracts unchanged. Only pass the presentation
-- and voice to the worker, never the private content or bank reference.
create or replace function pine_lock_in_test.active_round() returns jsonb
language sql security definer set search_path=pg_catalog as $$
 with wall as materialized (select floor(extract(epoch from clock_timestamp())*1000)::bigint as t)
 select jsonb_build_object('roundId',round_id,'game',game,'opensAt',opens_at,
  'closesAt',closes_at,'stepMs',step_ms,'until',until_at)
  || case when s.kind is null then '{}'::jsonb else jsonb_build_object('kind',s.kind,'tone',s.tone) end
 from pine_lock_in_test.rounds r left join pine_week_test.style s using(round_id) cross join wall
 where enabled and chat_id=-1003721235759 and topic_id=806 and phase in ('draft','open','closed')
 and opens_at<=t and until_at>t order by opens_at limit 1
$$;
create or replace function pine_lock_in_test.owner_list() returns jsonb
language sql security definer set search_path=pg_catalog as $$
 with wall as materialized (select floor(extract(epoch from clock_timestamp())*1000)::bigint as t),
 rows as (select r.*,s.kind,s.tone,s.card_id,wall.t from pine_lock_in_test.rounds r
  left join pine_week_test.style s using(round_id) cross join wall
  where r.chat_id=-1003721235759 and r.topic_id=806 and r.until_at>=wall.t-604800000
  order by (enabled and until_at>wall.t) desc,opens_at desc limit 150)
 select coalesce(jsonb_agg(jsonb_build_object('roundId',round_id,'game',game,'opensAt',opens_at,
  'closesAt',closes_at,'minutes',step_ms/60000,'phase',case when not enabled then 'cancelled'
   when phase<>'revealed' and until_at<=t then 'held' else phase end,'published',published)
  || case when tone is null then '{}'::jsonb when card_id is null then jsonb_build_object('tone',tone)
     else jsonb_build_object('kind',kind,'tone',tone) end
  order by (enabled and until_at>t) desc,case when until_at>t then opens_at else -opens_at end),'[]'::jsonb)
 from rows
$$;

-- Existing individual bookings keep the same timing, conflict and content checks.
create function pine_week_test.schedule(p_game text,p_start bigint,p_minutes integer,
 p_clues text[],p_answer text,p_aliases text[],p_tone text) returns text
language plpgsql security definer set search_path=pg_catalog as $$
declare booked text;
begin
 if p_tone is null or p_tone not in ('classic','friendly','cheeky')
  then raise exception 'Invalid voice' using errcode='22023'; end if;
 booked:=pine_lock_in_test.owner_schedule(p_game,p_start,p_minutes,p_clues,p_answer,p_aliases);
 if p_tone<>'classic' then
  insert into pine_week_test.style(round_id,play_date,kind,tone)
   values(booked,(to_timestamp(p_start/1000.0) at time zone 'Europe/London')::date,'lock',p_tone);
 end if;
 return booked;
end $$;

create function pine_week_test.overview() returns jsonb
language sql security definer set search_path=pg_catalog as $$
 with bank as materialized (select pine_lock_bank_test.catalogue() as data),
 weekend as (
  select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'game',e.game,'answer',e.answer,
   'used',exists(select from pine_week_test.style s join pine_lock_in_test.rounds r using(round_id)
    where s.card_id=e.id and s.kind=e.game and r.enabled))
   order by e.game,e.id),'[]'::jsonb) as items from pine_week_test.extra e
 ),
 windows as (
  select opens_at as start_ms,until_at as stop_ms from pine_lock_in_test.rounds where enabled
  union all
  select starts,ends+300000 from pine_daily_queue_test.rounds where enabled and approved
 )
 select jsonb_build_object('preferences',bank.data->'preferences',
  'items',(bank.data->'items')||weekend.items,'rounds',pine_lock_in_test.owner_list(),
  'blocked',(select coalesce(jsonb_agg(jsonb_build_object('opensAt',start_ms,'until',stop_ms)
    order by start_ms),'[]'::jsonb) from windows
   where stop_ms>floor(extract(epoch from statement_timestamp())*1000)::bigint))
 from bank cross join weekend
$$;

-- Return only the selected private cards and keep the host's order.
create function pine_week_test.cards(p_ids jsonb) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
declare
 key_id text; card jsonb; result jsonb:='[]'; seen text[]:='{}';
begin
 if jsonb_typeof(p_ids) is distinct from 'array' or jsonb_array_length(p_ids) not between 1 and 7
  then raise exception 'Invalid selection' using errcode='22023'; end if;
 for key_id in select jsonb_array_elements_text(p_ids) loop
  if key_id is null or key_id !~ '^[a-z][a-z0-9-]{1,39}$' or key_id=any(seen)
   then raise exception 'Invalid selection' using errcode='22023'; end if;
  seen:=array_append(seen,key_id);
  card:=pine_lock_bank_test.pick(key_id);
  if card is null then
   select jsonb_build_object('id',id,'game',game,'answer',answer,'aliases',aliases,'clues',clues,'options',options)
    into card from pine_week_test.extra where id=key_id;
  end if;
  if card is null then raise exception 'Missing card' using errcode='22023'; end if;
  result:=result||jsonb_build_array(card);
 end loop;
 return result;
end $$;

-- One owner action, one transaction. Serialise with individual reservations and
-- calendar writes, then recheck the bank and every window. Any failure aborts the batch.
create function pine_week_test.approve(p_tone text,p_days jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare
 variants constant text[]:=array['lock-in-mystery-monday','lock-in-song','lock-in-scotty',
  'lock-in-celebrity','lock-in-movie','showdown','box'];
 items jsonb; d jsonb; card jsonb; key_id text; variant text; mode text;
 start_ms bigint; local_time timestamp; dow integer; previous_day integer:=0; monday date;
 words text[]; spellings text[]; booked text;
begin
 if p_tone is null or p_tone not in ('classic','friendly','cheeky')
  or jsonb_typeof(p_days) is distinct from 'array' or jsonb_array_length(p_days) not between 1 and 7
  then raise exception 'Invalid week' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(806,20261220);
 items:=pine_week_test.overview()->'items';
 for d in select jsonb_array_elements(p_days) loop
  if jsonb_typeof(d) is distinct from 'object' or not (d ?& array['id','game','opensAt','minutes','clues'])
    or d-array['id','game','opensAt','minutes','clues']<>'{}'::jsonb
    or jsonb_typeof(d->'opensAt')<>'number' or d->>'opensAt' !~ '^[0-9]{1,13}$'
    or jsonb_typeof(d->'clues')<>'array'
    then raise exception 'Invalid day' using errcode='22023'; end if;
  key_id:=d->>'id';
  variant:=d->>'game';
  start_ms:=(d->>'opensAt')::bigint;
  local_time:=to_timestamp(start_ms/1000.0) at time zone 'Europe/London';
  dow:=extract(isodow from local_time)::integer;
  if monday is null then monday:=local_time::date-(dow-1); end if;
  if variant is distinct from variants[dow] or dow<=previous_day or local_time::date<>monday+(dow-1)
   or local_time=((to_timestamp(start_ms/1000.0)+interval '1 hour') at time zone 'Europe/London')
   or local_time=((to_timestamp(start_ms/1000.0)-interval '1 hour') at time zone 'Europe/London')
   or d->'minutes' is distinct from to_jsonb(case when dow=6 then 1 else 5 end)
   or jsonb_array_length(d->'clues')<>(case when dow<=5 then 6 else 0 end)
   or exists(select from jsonb_array_elements(d->'clues') x where jsonb_typeof(x)<>'string')
   then raise exception 'Invalid weekday, time or game' using errcode='22023'; end if;
  previous_day:=dow;
  card:=pine_week_test.cards(jsonb_build_array(key_id))->0;
  if card->>'game' is distinct from variant then raise exception 'Wrong card' using errcode='22023'; end if;
  if not (items @> jsonb_build_array(jsonb_build_object('id',key_id,'game',variant,'used',false)))
   or exists(select from pine_week_test.style s join pine_lock_in_test.rounds r using(round_id)
     where s.card_id is not null and s.play_date=local_time::date and r.enabled)
   then raise exception 'Card or day already reserved' using errcode='23P01'; end if;
  mode:=case when dow<=5 then 'lock' else variant end;
  spellings:=array(select jsonb_array_elements_text(card->'aliases'));
  if mode='showdown' then
   -- Use the first slot of the existing six-minute reservation. The trigger above
   -- ends delivery immediately on receipt. Telegram closes the anonymous poll.
   words:=array[jsonb_build_object('question',card->>'answer','options',card->'options')::text,
    'Reserved 2','Reserved 3','Reserved 4','Reserved 5','Reserved 6'];
  elsif mode='box' then words:=array(select jsonb_array_elements_text(card->'clues'));
  else words:=array(select jsonb_array_elements_text(d->'clues'));
  end if;
  booked:=pine_lock_in_test.owner_schedule(case when mode='lock' then variant else 'lock-in-custom' end,
    start_ms,(d->>'minutes')::integer,words,card->>'answer',spellings);
  insert into pine_week_test.style(round_id,card_id,play_date,kind,tone)
   values(booked,key_id,local_time::date,mode,p_tone);
 end loop;
 return pine_week_test.overview();
end $$;
revoke all on all functions in schema pine_week_test from public,anon,authenticated,service_role,pine_teaser_worker,pine_lock_owner_login;
grant execute on function pine_week_test.overview(),pine_week_test.cards(jsonb),pine_week_test.approve(text,jsonb),
 pine_week_test.schedule(text,bigint,integer,text[],text,text[],text)
 to pine_lock_owner_login;
commit;
