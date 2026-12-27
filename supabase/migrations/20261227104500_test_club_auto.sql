-- Test-only preflight for the existing combined club queue. No Telegram calls.
-- The timer is independent of the temporary attendance dispatch timer (the
-- latter removes itself whenever the last pending job finishes).
create table pine_attendance.prep_control (
  id boolean primary key default true check (id),
  mode text not null default 'manual' check (mode in ('auto','manual')),
  revision integer not null default 0
);
insert into pine_attendance.prep_control default values;
create table pine_attendance.prep_log (
  week date not null check(extract(isodow from week)=1),
  topic text not null check(topic in ('cjs','afterdark','ecclesia')),
  outcome text not null check(outcome in ('preparing','existing','attached','queued','skipped','cancelled','manual','review')),
  revision integer not null, attempts integer not null default 0,
  ticket uuid unique, lease uuid unique, expires timestamptz, changed timestamptz not null default now(),
  primary key(week,topic)
);
alter table pine_attendance.prep_control enable row level security;
alter table pine_attendance.prep_log enable row level security;
revoke all on pine_attendance.prep_control,pine_attendance.prep_log from public,anon,authenticated,service_role;

-- The same wall times apply through both UK clock changes. Leave at least
-- half an hour for the existing operator preview and cancellation controls.
create function pine_attendance.prep_monday(t timestamptz) returns date language sql stable set search_path='' as $$
  select case when extract(isodow from uk)=7 and uk::time>=time '06:00' then uk::date+1
              when extract(isodow from uk)=1 and uk::time<time '08:31' then uk::date end
  from (select t at time zone 'Europe/London' as uk) s
$$;
create function pine_attendance.prep_clock() returns boolean language sql stable set search_path='' as $$
 select pine_attendance.active()
   and exists(select from cron.job where jobname='pineapple-test-club-prep' and active
       and username=current_user and command='select pine_attendance.prepare_clubs()')
   and not exists(select from cron.job where jobname='pineapple-approved-attendance-test'
       and (not active or command<>'select pine_attendance.wake()' or username<>current_user))
$$;

-- Take the existing queue lock both when deciding what needs a poster
-- and again before saving. Cancelled rows are a veto, including races.
create function pine_attendance.prep_guard(monday date,target text) returns text
language plpgsql stable set search_path='' as $$
declare n int; j pine_attendance.jobs%rowtype;
begin
  select count(*) into n from pine_attendance.jobs where week=monday and topic=target;
  if exists(select from pine_attendance.jobs where week=monday and topic=target and status='cancelled')
    then return 'cancelled'; end if;
  if n>1 then return 'manual'; end if;
  if n=1 then
    select * into strict j from pine_attendance.jobs where week=monday and topic=target;
    if j.status in ('failed','held','uncertain') then return 'review'; end if;
    if j.item?'clubPack' or j.status in ('sending','sent') then return 'existing'; end if;
    if j.status<>'queued' or not j.timed or j.due<>((monday+time '09:00') at time zone 'Europe/London')
       then return 'manual'; end if;
  end if;
  -- Browser-generated images may have different PNG bytes. Avoid combining
  -- a second set of posters with a recent standalone calendar delivery.
  if exists(select from public.calendar_test_deliveries d where d.topic=target
    and d.created_at>=((monday-1)::timestamp at time zone 'Europe/London')) then return 'review'; end if;
  if not exists(select from jsonb_array_elements(pine_attendance.club_rows(monday,target)) v
      where (v->>'event_date')::date between monday and monday+6)
    then return case when n=0 then 'skipped' else 'review' end; end if;
  return null;
end
$$;

create function pine_attendance.prepare_clubs() returns void
language plpgsql set search_path='' as $$
declare
  monday date:=pine_attendance.prep_monday(now()); target text; c pine_attendance.prep_control%rowtype;
  previous pine_attendance.prep_log%rowtype; state text; token uuid;
begin
  if monday is null then return; end if;
  perform pg_advisory_xact_lock(824174,83119);
  select * into strict c from pine_attendance.prep_control where id;
  if c.mode<>'auto' or not pine_attendance.prep_clock() then return; end if;
  foreach target in array array['cjs','afterdark','ecclesia'] loop
    select * into previous from pine_attendance.prep_log where week=monday and topic=target;
    if found and previous.outcome not in ('preparing','skipped') then continue; end if;
    if previous.outcome='preparing' and previous.expires>now() then continue; end if;
    state:=pine_attendance.prep_guard(monday,target);
    if previous.outcome='skipped' and state='skipped' then continue; end if;
    -- A missed internal wake can be reissued. Never replay a claimed build
    -- with an unknown outcome, a message or a delivery attempt.
    if state is null and (previous.lease is not null or previous.attempts>=3) then state:='review'; end if;
    token:=case when state is null then gen_random_uuid() end;
    insert into pine_attendance.prep_log(week,topic,outcome,revision,attempts,ticket,expires)
      values(monday,target,coalesce(state,'preparing'),c.revision,
        coalesce(previous.attempts,0)+case when token is null then 0 else 1 end,
        token,case when token is not null then now()+interval '90 seconds' end)
      on conflict(week,topic) do update set outcome=excluded.outcome,revision=c.revision,
        attempts=excluded.attempts,ticket=excluded.ticket,lease=null,expires=excluded.expires,changed=now();
    if token is not null then
      perform net.http_post(
        url:='https://gbmsovbnvokdqxvihyek.supabase.co/functions/v1/pineapple-club-prep-test',
        body:='{"environment":"test","action":"prepare"}'::jsonb,
        headers:=jsonb_build_object('Content-Type','application/json','x-club-prep',token::text),
        timeout_milliseconds:=48000);
    end if;
  end loop;
end
$$;

create function pine_attendance.club_auto(op text,data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  cfg pine_attendance.prep_control%rowtype; task pine_attendance.prep_log%rowtype;
  monday date; results jsonb; state text; book jsonb; review jsonb; answer jsonb;
begin
  perform pg_advisory_xact_lock(824174,83119);
  select * into strict cfg from pine_attendance.prep_control where id;
  if op='settings' then
    monday:=(data->>'week')::date;
    if monday is null or extract(isodow from monday)<>1 then return '{"status":"invalid"}'; end if;
    if data?'mode' then
      if (data->>'revision')::integer is distinct from cfg.revision or
         coalesce(data->>'mode','') not in ('manual','auto') then return '{"status":"changed"}'; end if;
      update pine_attendance.prep_control set mode=data->>'mode',revision=revision+1 where id returning * into cfg;
      -- Switching off while rendering must not let stale work commit.
      delete from pine_attendance.prep_log where outcome='preparing';
    end if;
    select coalesce(jsonb_object_agg(l.topic,
      case when exists(select from pine_attendance.jobs j where j.week=l.week and j.topic=l.topic and j.status='cancelled')
                then 'cancelled'
           when exists(select from pine_attendance.jobs j where j.week=l.week and j.topic=l.topic and j.status in ('held','uncertain','failed'))
                or (l.outcome='preparing' and l.expires<=now()) then 'review'
           else l.outcome end),'{}'::jsonb)
      into results from pine_attendance.prep_log l where l.week=monday;
    return jsonb_build_object('status','ok','week',monday,'mode',cfg.mode,'revision',cfg.revision,
      'outcomes',results,'clock_active',pine_attendance.prep_clock());
  end if;
  if cfg.mode<>'auto' or not pine_attendance.prep_clock() then return '{"status":"paused"}'; end if;
  monday:=pine_attendance.prep_monday(now());
  if op='start' then
    update pine_attendance.prep_log set ticket=null,lease=gen_random_uuid(),changed=now(),expires=now()+interval '2 minutes'
      where ticket=(data->>'ticket')::uuid and expires>now() and outcome='preparing' and week=monday and revision=cfg.revision
      returning * into task;
    if not found then return '{"status":"denied"}'; end if;
    review:=pine_attendance.club_week('preview',jsonb_build_object('week',monday));
    return jsonb_build_object('status','ready','topic',task.topic,'lease',task.lease,'review',review);
  end if;
  if op is distinct from 'complete' then return '{"status":"invalid"}'; end if;
  select * into task from pine_attendance.prep_log where lease=(data->>'lease')::uuid and week=monday
    and expires>now() and revision=cfg.revision and outcome='preparing' for update;
  if not found then return '{"status":"denied"}'; end if;
  state:=pine_attendance.prep_guard(monday,task.topic);
  if state is null then
    state:='review';
    book:=data->'reservation';
    -- Do not pass an immediate, poll-only, off-time, or different club
    -- reservation into the sender's booking procedure.
    if data->>'status'='ready' and (book->>'week')::date=monday and book->>'topic'=task.topic
      and book->'item'->'poll'->'anonymous'='false'::jsonb
      and jsonb_typeof(book->'item'->'clubPack')='object'
      and ((book->>'ref' is null and (book->>'scheduled_at')::timestamptz=((monday+time '09:00') at time zone 'Europe/London'))
        or (book->>'ref' is not null and book->>'scheduled_at' is null)) then
      answer:=pine_attendance.club_week('book',book);
      if answer->>'status' in ('attached','queued') then state:=answer->>'status'; end if;
    end if;
  end if;
  update pine_attendance.prep_log set outcome=state,lease=null,expires=null,changed=now()
    where week=monday and topic=task.topic;
  return jsonb_build_object('status',state);
end
$$;

create function public.pine_club_auto_v1(op text,data jsonb) returns jsonb language sql security invoker set search_path='' as $$
 select pine_attendance.club_auto(op,data)
$$;
revoke all on function pine_attendance.prep_monday(timestamptz),pine_attendance.prep_clock(),
 pine_attendance.prep_guard(date,text),pine_attendance.prepare_clubs(),pine_attendance.club_auto(text,jsonb),
 public.pine_club_auto_v1(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function pine_attendance.club_auto(text,jsonb),public.pine_club_auto_v1(text,jsonb) to service_role;
do $check$
begin
  if exists(select from cron.job where jobname='pineapple-test-club-prep') or
    has_function_privilege('anon','public.pine_club_auto_v1(text,jsonb)','execute') or
    has_function_privilege('authenticated','public.pine_club_auto_v1(text,jsonb)','execute') or
    not has_function_privilege('service_role','public.pine_club_auto_v1(text,jsonb)','execute') then
    raise exception 'Check TEST preparer clock or permissions';
  end if;
  perform cron.schedule('pineapple-test-club-prep','0,30 * * * 0,1','select pine_attendance.prepare_clubs()');
end
$check$;
notify pgrst,'reload schema';
