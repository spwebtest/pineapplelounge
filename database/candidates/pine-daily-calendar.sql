-- Offline candidate; apply only after pine-public-daily-queue.sql in disposable rehearsal.
-- Invoker/owner only. No scheduled jobs, credentials or external delivery.
begin;
create function pine_daily_queue_test.materialize_calendar(p_rows jsonb,p_chat bigint,p_topic bigint)
returns jsonb language plpgsql security invoker set search_path=pg_catalog as $$
declare j jsonb; n pine_daily_queue_test.rounds%rowtype; old pine_daily_queue_test.rounds%rowtype;
 t bigint; dates text[]:='{}'; inserted int:=0; revised int:=0; unchanged int:=0;
 keys constant text[]:=array['round_id','revision','chat_id','topic_id','enabled','approved','starts','ends','start_body','answer','variants','hint_times','hints','reveal_mode','suspense'];
begin
 if p_chat is distinct from -1003721235759::bigint or p_topic is distinct from 806::bigint
 or p_rows is null or jsonb_typeof(p_rows)<>'array' then raise exception 'Invalid test calendar';end if;
 if jsonb_array_length(p_rows)>31 then raise exception 'Calendar too large';end if;
 -- Serialize calendar writes. Individual row locks also coordinate with existing tick/claim.
 perform pg_advisory_xact_lock(806,20261220);
 t:=pine_daily_queue_test.ms();
 for j in select value from jsonb_array_elements(p_rows) order by value->>'round_id' loop
  if jsonb_typeof(j)<>'object' then raise exception 'Invalid calendar row';end if;
  if not (j ?& keys) or (j-keys)<>'{}'::jsonb or exists(select 1 from jsonb_each(j) where value='null'::jsonb)
  then raise exception 'Invalid calendar fields';end if;
  n:=jsonb_populate_record(null::pine_daily_queue_test.rounds,j);
  if (to_jsonb(n)-array['phase','released','reveal_requested','held','version']) is distinct from j
   or n.approved is distinct from true or n.chat_id is distinct from p_chat or n.topic_id is distinct from p_topic
   or n.round_id !~ '^daily-[0-9]{4}-[0-9]{2}-[0-9]{2}$' or n.round_id=any(dates)
   or n.revision<1 or n.starts<=t or n.starts>t+2764800000 or n.ends<=n.starts or n.ends-n.starts>86400000
   or n.round_id<>'daily-'||to_char(to_timestamp(n.starts/1000.0) at time zone 'Europe/London','YYYY-MM-DD')
   or (to_timestamp(n.starts/1000.0) at time zone 'Europe/London')::date<>(to_timestamp(n.ends/1000.0) at time zone 'Europe/London')::date
   or exists(select 1 from unnest(n.hint_times) with ordinality h(v,i) where i>1 and v<=n.hint_times[(i-1)::int])
   then raise exception 'Invalid calendar scope, date or approval';end if;
  dates:=array_append(dates,n.round_id);
  select * into old from pine_daily_queue_test.rounds where round_id=n.round_id for update;
  if found then
   if old.chat_id<>p_chat or old.topic_id<>p_topic or old.phase<>'draft' or old.held or old.starts<=pine_daily_queue_test.ms()
    or exists(select 1 from pine_daily_queue_test.actions where round_id=n.round_id)
    or exists(select 1 from pine_daily_queue_test.guesses where round_id=n.round_id)
    then raise exception 'Round is immutable';end if;
   if old.revision=n.revision then
    if (to_jsonb(old)-array['phase','released','reveal_requested','held','version']) is distinct from j then raise exception 'Revision conflict';end if;
    unchanged:=unchanged+1;continue;
   end if;
   if n.revision::bigint<>old.revision::bigint+1 then raise exception 'Revision conflict';end if;
  elsif n.revision<>1 then raise exception 'New round must begin at revision 1';
  end if;
  -- Do not permit two enabled games in the same topic with overlapping delivery windows.
  if n.enabled and exists(select 1 from pine_daily_queue_test.rounds r where r.round_id<>n.round_id and r.chat_id=p_chat and r.topic_id=p_topic
   and r.enabled and r.approved and r.phase not in ('cancelled','revealed') and r.starts<n.ends+3600000 and n.starts<r.ends+3600000)
   then raise exception 'Overlapping enabled round';end if;
  if n.starts<=pine_daily_queue_test.ms() then raise exception 'Round no longer future';end if;
  if old.round_id is null then
   insert into pine_daily_queue_test.rounds(round_id,revision,chat_id,topic_id,enabled,approved,starts,ends,start_body,answer,variants,hint_times,hints,reveal_mode,suspense)
   values(n.round_id,n.revision,n.chat_id,n.topic_id,n.enabled,n.approved,n.starts,n.ends,n.start_body,n.answer,n.variants,n.hint_times,n.hints,n.reveal_mode,n.suspense);
   inserted:=inserted+1;
  else
   update pine_daily_queue_test.rounds set revision=n.revision,enabled=n.enabled,approved=n.approved,starts=n.starts,ends=n.ends,start_body=n.start_body,answer=n.answer,
    variants=n.variants,hint_times=n.hint_times,hints=n.hints,reveal_mode=n.reveal_mode,suspense=n.suspense,version=version+1 where round_id=n.round_id;
   revised:=revised+1;
  end if;
 end loop;
 return jsonb_build_object('inserted',inserted,'revised',revised,'unchanged',unchanged);
end $$;
revoke all on function pine_daily_queue_test.materialize_calendar(jsonb,bigint,bigint) from public,anon,authenticated,service_role,pine_teaser_worker;

-- Discovery returns only a routing key; the existing accept_guess still rechecks locked scope and time.
-- No guessing if zero or multiple eligible games exist (including manually created non-calendar games).
create function pine_daily_queue_test.current_calendar_round(p_chat bigint,p_topic bigint)
returns jsonb language sql security definer set search_path=pg_catalog as $$
 with eligible as (
 select round_id,revision from pine_daily_queue_test.rounds where p_chat=-1003721235759 and p_topic=806
 and chat_id=p_chat and topic_id=p_topic and enabled and approved and not held and phase='open'
 and starts<=pine_daily_queue_test.ms() and ends>pine_daily_queue_test.ms()
 )
 select case when count(*)=1 and min(round_id) ~ '^daily-[0-9]{4}-[0-9]{2}-[0-9]{2}$'
 then jsonb_build_object('roundId',min(round_id),'revision',min(revision),'testChatId',p_chat,'topicId',p_topic) else null end from eligible
$$;
revoke all on function pine_daily_queue_test.current_calendar_round(bigint,bigint) from public,anon,authenticated,service_role,pine_teaser_worker;
grant execute on function pine_daily_queue_test.current_calendar_round(bigint,bigint) to pine_teaser_worker;
commit;
