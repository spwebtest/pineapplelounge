-- Owner-only observations. This reads current status without acknowledging
-- alerts, preparing a week, running a clock, signing media or sending a post.
create function pine_bot_hub.health_status()
returns jsonb language plpgsql stable security definer set search_path='' as $body$
declare
  clocks jsonb;
  artwork jsonb;
  delivery jsonb;
begin
  if pine_bot_hub.can_manage_commands() is not true then raise insufficient_privilege; end if;

  begin
    with expected(jobname) as (values
      ('pineapple-daily-theme-post'),('pine-games-test-week-20261221'),
      ('pine-daily-paper-test'),('pine-quickie-test'),
      ('pineapple-poll-dispatch'),('pine-sunday-review-test')
    )
    select jsonb_build_object('total',count(*),
      'missing',count(*) filter(where j.jobid is null),
      'paused',count(*) filter(where not j.active))
    into clocks from expected e left join cron.job j on j.jobname=e.jobname and j.username='postgres';
  exception when others then clocks:=null;
  end;

  begin
    with ready as (
      select id,artwork from public.daily_themes where is_ready
    ), assets(bucket,path) as (
      select 'theme-media',case when ref like 'media:%' then substr(ref,7) end
      from ready d left join lateral jsonb_array_elements_text(d.artwork) refs(ref) on true
      union all
      select 'theme-media',case when schedule_artwork like 'media:%' then substr(schedule_artwork,7) end
      from public.community_events where category='Daily Themes' and approval_status='Approved'
        and event_date between (statement_timestamp() at time zone 'Europe/London')::date
          and (statement_timestamp() at time zone 'Europe/London')::date+6
      union all
      select 'command-media',media from pine_bot_hub.custom_commands where enabled and media<>''
    )
    select jsonb_build_object('ready', (select count(*) from ready),
      'total',count(*),'missing',count(*) filter(where o.id is null or (o.metadata->>'size')::bigint=0))
    into artwork from assets a left join storage.objects o
      on o.bucket_id=a.bucket and o.name=a.path and not coalesce(o.is_delete_marker,false);
  exception when others then artwork:=null;
  end;

  begin
    select to_jsonb(jsonb_array_length(pine_bot_hub.delivery_alerts(statement_timestamp()))) into delivery;
  exception when others then delivery:=null;
  end;

  return jsonb_build_object('ok',true,'checkedAt',statement_timestamp(),
    'clocks',clocks,'artwork',artwork,'alerts',delivery);
end $body$;

create function public.pine_health_status_v1()
returns jsonb language sql stable security invoker set search_path=''
as $wrapper$select pine_bot_hub.health_status()$wrapper$;
revoke all on function pine_bot_hub.health_status(), public.pine_health_status_v1() from public,anon,service_role;
grant execute on function pine_bot_hub.health_status(), public.pine_health_status_v1() to authenticated;
