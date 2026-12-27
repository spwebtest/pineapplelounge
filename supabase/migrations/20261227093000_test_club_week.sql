-- 27 December 2026. The editor stores association codes. Older records may
-- use display names. Emit the same codes for both, without editing events.
-- Apply in one migration transaction. Only replace the installed function so
-- its owner and grants are retained. Do not create a new public RPC by accident.
do $guard$
begin
  if to_regprocedure('public.prepare_weekly_event_data(date)') is null then
    raise exception 'The weekly event preparation function is missing';
  end if;
end;
$guard$;

create or replace function public.prepare_weekly_event_data(p_day date)
returns void
language sql
security invoker
set search_path to ''
as $function$
  insert into public.weekly_event_preparations(week_start, range_start, range_end, events)
  with approved as (
    select e.*,
      case
        when e.category <> 'Community Socials' then e.associated_club
        when lower(btrim(e.associated_club)) in ('cjs', 'cj''s', 'cj’s') then 'cjs'
        else nullif(lower(btrim(e.associated_club)), '')
      end as association
    from public.community_events e
    where e.approval_status = 'Approved'
      and coalesce(lower(e.availability), '') <> 'cancelled'
      and e.event_date >= p_day
      and e.event_date < (p_day + interval '1 month')::date
  )
  select date_trunc('week', p_day::timestamp)::date, p_day,
         (p_day + interval '1 month')::date,
         coalesce(jsonb_agg(jsonb_build_object(
           'id', id, 'category', category, 'club', club, 'associated_club', association,
           'title', title, 'event_date', event_date, 'event_time', event_time,
           'availability', availability, 'booking_requirement', booking_requirement,
           'ticket_price', ticket_price, 'event_type', event_type
         ) order by event_date, title), '[]'::jsonb)
  from approved
  where (category = 'Club Events' and club in ('Afterdark','CJ''s','Ecclesia'))
     or (category = 'Community Socials' and (
          association in ('afterdark','cjs','ecclesia')
          or (association is null and club in
             ('Afterdark','CJ''s','Ecclesia','Pineapple & Independent','Pineapple','Independent'))
        ))
  on conflict (week_start) do nothing;
$function$;

-- Each community event has one identity, including socials appearing in both feeds.
-- Keep the public views intact. Validate the source against the canonical row.
create unique index if not exists attendance_one_claim_per_event on pine_attendance.claims(event_id);
create or replace function pine_attendance.current_events(items jsonb) returns boolean
language sql stable set search_path='' as $$
 select jsonb_typeof(items)='array' and jsonb_array_length(items) between 1 and 10 and not exists (
  select from jsonb_array_elements(items) as t(e) where not exists (
   select from public.community_events c
   where c.id=(e->>'id')::uuid and c.approval_status='Approved'
     and lower(coalesce(c.availability,''))<>'cancelled'
     and c.event_date=(e->>'date')::date and c.event_date>=(now() at time zone 'Europe/London')::date
     and c.title=e->>'title' and coalesce(c.event_time::text,'')=e->>'time'
     and coalesce(c.club,'')=e->>'club'
     and ((c.category='Club Events' and e->>'source'='clubs' and e->>'association'=''
            and exists(select from public.weekly_public_events w where w.id=c.id))
       or (c.category='Community Socials' and e->>'source'='socials'
            and coalesce(c.associated_club,'')=e->>'association'
            and exists(select from public.upcoming_public_socials s where s.id=c.id)))
  )
 )
$$;

-- Only calendar fields used for the poster or attendance poll leave this function.
-- Compare the whole month again when booking and just before releasing the posters.
create or replace function pine_attendance.club_rows(monday date, target text)
returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',id,'event_date',event_date,'event_time',event_time,'category',category,'title',title,
  'club',club,'associated_club',associated_club,'booking_requirement',booking_requirement,
  'ticket_price',ticket_price,'event_type',event_type,'availability',availability
 ) order by event_date,title,id),'[]'::jsonb)
 from public.community_events
 where approval_status='Approved' and lower(coalesce(availability,''))<>'cancelled'
   and event_date>=monday and event_date<(monday+interval '1 month')::date
   and target in ('cjs','afterdark','ecclesia')
   and case category when 'Club Events' then
       case club when 'CJ''s' then 'cjs' when 'Afterdark' then 'afterdark' when 'Ecclesia' then 'ecclesia' end
     when 'Community Socials' then
       case when lower(trim(associated_club)) in ('cj''s','cj’s') then 'cjs' else lower(trim(associated_club)) end
   end=target
$$;

-- Existing jobs stay poll-only. A combined booking is always an explicit owner
-- action. Both forms of booking share the poll queue's lock, clock and claims.
create or replace function pine_attendance.club_week(op text,data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 monday date:=(data->>'week')::date; target text; entries jsonb; links jsonb; wording text;
 pending pine_attendance.jobs%rowtype; current_version text; amount integer; locked boolean;
 cards jsonb:='[]'; booked jsonb; event_ids jsonb; chosen jsonb; p jsonb; outcome jsonb;
begin
 if monday is null or extract(isodow from monday)<>1 or
    monday not between (now() at time zone 'Europe/London')::date-6 and (now() at time zone 'Europe/London')::date+56
    then return '{"status":"invalid"}'; end if;
 if op not in ('preview','book','check') or op is null then return '{"status":"invalid"}'; end if;
 if op<>'preview' then
   perform pg_advisory_xact_lock(824174,83119);
   if not pine_attendance.active() then return '{"status":"paused"}'; end if;
 end if;
 select coalesce(pref.data->'whatsOn','{}'),pref.data->'messageText'->>'attendance'
   into strict links,wording from pine_bot_hub.preferences pref where pref.id;
 foreach target in array array['cjs','afterdark','ecclesia'] loop
   if op<>'preview' and target is distinct from data->>'topic' then continue; end if;
   entries:=pine_attendance.club_rows(monday,target);
   current_version:=encode(sha256(convert_to(jsonb_build_array(
     monday,target,entries,links->'pineLabel',links->'pineUrl',links->(target||'Label'),links->(target||'Url'))::text,'UTF8')),'hex');
   select coalesce(jsonb_agg(v->'id' order by v->>'id'),'[]') into event_ids
     from jsonb_array_elements(entries) v where (v->>'event_date')::date<monday+7;
   select count(*) into amount from pine_attendance.jobs j
     where j.week=monday and j.topic=target and j.status<>'cancelled';
   select * into pending from pine_attendance.jobs j
     where j.week=monday and j.topic=target and j.status<>'cancelled' order by j.created,j.position limit 1;
   booked:=null;
   locked:=amount>1 or jsonb_array_length(event_ids) not between 1 and 10;
   if amount>0 then
     booked:=jsonb_build_object('status',pending.status,'due',pending.due,'ref',pending.id,
       'attached',pending.item?'clubPack','poll',pending.item->'poll');
     locked:=locked or not pending.timed or pending.status<>'queued' or pending.item?'clubPack'
       or pending.due<now()+interval '2 minutes'
       or pine_attendance.current_events(pending.item->'events') is not true
       or (select jsonb_agg(x->'id' order by x->>'id') from jsonb_array_elements(pending.item->'events') x)
           is distinct from event_ids;
   end if;
   if op='preview' then
     cards:=cards||jsonb_build_array(jsonb_build_object('topic',target,'events',entries,'version',current_version,
       'booking',booked,'blocked',locked));
     continue;
   end if;
   if current_version is distinct from data->>'version' then return '{"status":"changed"}'; end if;
   if op='check' then
     if amount<>1 or pending.status<>'sending' or pending.id is distinct from (data->>'id')::uuid
       or pending.item->'clubPack'->>'version' is distinct from current_version
       or pending.due<now()-interval '10 minutes'
       or pine_attendance.current_events(pending.item->'events') is not true
       then return '{"status":"changed"}'; end if;
     return '{"status":"current"}';
   end if;
   if locked or (data->>'ref')::uuid is distinct from pending.id then return '{"status":"overlap"}'; end if;
   chosen:=data->'item'; p:=chosen->'clubPack';
   if chosen->>'topic' is distinct from target or p->>'version' is distinct from current_version
      or jsonb_typeof(p->'images') is distinct from 'array' or jsonb_array_length(p->'images') not between 1 and 6
      or length(p::text)>6300000 or pine_attendance.current_events(chosen->'events') is not true
      or (select jsonb_agg(x->'id' order by x->>'id') from jsonb_array_elements(chosen->'events') x)
         is distinct from event_ids then return '{"status":"changed"}'; end if;
   if exists(select from public.calendar_test_deliveries d where d.fingerprint=p->>'fingerprint')
      then return '{"status":"overlap"}'; end if;
   if amount=1 then
     if chosen->'poll' is distinct from pending.item->'poll' or data->>'scheduled_at' is not null then
       return '{"status":"changed"}';
     end if;
     update pine_attendance.jobs set item=jsonb_set(item,'{clubPack}',p),changed=now()
       where id=pending.id and status='queued' and timed and not (item?'clubPack');
     if not found then return '{"status":"overlap"}'; end if;
     return jsonb_build_object('status','attached','scheduled_at',pending.due);
   end if;
   if data->>'scheduled_at' is null then return '{"status":"invalid"}'; end if;
   outcome:=pine_attendance.manage('reserve',jsonb_build_object('week',monday,
     'scheduled_at',data->>'scheduled_at','items',jsonb_build_array(chosen)));
   return outcome;
 end loop;
 if op<>'preview' then return '{"status":"invalid"}'; end if;
 return jsonb_build_object('status','ok','clubs',cards,'range_start',monday,
   'range_end',(monday+interval '1 month')::date,'links',links,'wording',wording,'clock_active',pine_attendance.active());
end
$$;
create or replace function public.pine_club_week_v1(op text,data jsonb)
returns jsonb language sql security invoker set search_path='' as $$
  select pine_attendance.club_week(op,data)
$$;
revoke all on function pine_attendance.club_rows(date,text),pine_attendance.club_week(text,jsonb),
 public.pine_club_week_v1(text,jsonb) from public,anon,authenticated;
grant execute on function pine_attendance.club_week(text,jsonb),public.pine_club_week_v1(text,jsonb) to service_role;

-- Drop the large image payload as soon as it cannot be used. Keep the
-- version, fingerprint and the existing delivery receipts for history.
create or replace function pine_attendance.release_images() returns trigger
language plpgsql set search_path='' as $$
begin
 new.item:=new.item #- '{clubPack,images}';
 return new;
end
$$;
revoke all on function pine_attendance.release_images() from public,anon,authenticated;
create trigger club_week_release before update of status on pine_attendance.jobs
 for each row when (new.status not in ('queued','sending') and new.item?'clubPack')
 execute function pine_attendance.release_images();

-- Read the preview only, verifying the shape and that the new owner data
-- is not available via the anonymous or ordinary signed-in API roles.
do $guard$
declare sample jsonb;
begin
 sample:=pine_attendance.club_week('preview',jsonb_build_object(
   'week',date_trunc('week',now() at time zone 'Europe/London')::date));
 if jsonb_array_length(sample->'clubs') is distinct from 3
   or has_function_privilege('anon','public.pine_club_week_v1(text,jsonb)','execute')
   or has_function_privilege('authenticated','public.pine_club_week_v1(text,jsonb)','execute')
   or not has_function_privilege('service_role','public.pine_club_week_v1(text,jsonb)','execute')
   then raise exception 'Club preview verification failed'; end if;
end;
$guard$;
