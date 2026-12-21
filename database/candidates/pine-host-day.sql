-- Games Test only, after pine-game-week.sql. Preserve the current function grants.
-- A two-hour interval is the fixed six-clue UK daytime edition, including on clock-change days.
begin;
create or replace function pine_lock_in_test.owner_schedule(p_game text,p_start bigint,p_minutes integer,p_clues text[],p_answer text,p_aliases text[])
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
  or p_minutes is null or p_minutes not in (1,2,5,10,15,30,60,120)
  or (p_minutes=120 and (to_timestamp(p_start/1000.0) at time zone 'Europe/London')::time<>time '08:00')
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

create or replace function pine_week_test.approve(p_tone text,p_days jsonb) returns jsonb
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
   or (case when dow=6 then d->'minutes' is distinct from '1'::jsonb
        else d->'minutes' not in ('5'::jsonb,'120'::jsonb) end)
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
commit;
