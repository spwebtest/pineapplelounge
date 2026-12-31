-- Isolated Test worker only. A final update is preferred. If it has not
-- arrived, request the state of just the overdue poll with a confirmed post.
alter table pine_week_test.showdown_receipts
 add column attempts integer not null default 0 check (attempts between 0 and 3),
 add column checked timestamptz,
 add column close_source text check(close_source in ('stopped','already_closed'));
create function pine_week_test.overdue_showdown()
returns text language sql stable set search_path='' as $f$
 select p.round_id from pine_week_test.showdown_receipts p
 join pine_lock_in_test.rounds r using(round_id)
 join pine_week_test.style s using(round_id)
 join pine_lock_in_test.outbox o using(round_id)
 join pine_bot_hub.game_test_receipts g on g.round_key=r.round_id and g.source='lock' and g.step_key=o.seq::text
 where s.kind='showdown' and r.game='lock-in-custom' and r.phase='revealed'
  and r.enabled and r.published=1 and o.state='sent' and o.kind='clue' and o.clue=1 and g.message_id>0
  and r.closes_at between extract(epoch from now()-interval '2 hours')*1000 and extract(epoch from now()-interval '45 seconds')*1000
  and p.closed is null and p.attempts<3 and (p.checked is null or p.checked<now()-interval '100 seconds')
  and exists(select from cron.job where jobname='pine-lock-in-scheduled-test' and active)
 order by r.closes_at limit 1
$f$;
revoke all on function pine_week_test.overdue_showdown() from public,anon,authenticated,service_role;
create function pine_lock_in_test.check_showdown(p_poll text,p_result text) returns jsonb
language plpgsql security definer set search_path='' as $f$
declare k text; pid text; mid bigint;
begin
 if p_poll is null and p_result is null then
  k:=pine_week_test.overdue_showdown();
  if k is null then return 'null'::jsonb;end if;
  update pine_week_test.showdown_receipts set attempts=attempts+1,checked=clock_timestamp()
    where round_id=k and closed is null and attempts<3 and (checked is null or checked<now()-interval '100 seconds')
    returning poll_id into pid;
  if not found then return 'null'::jsonb;end if;
  select g.message_id into strict mid from pine_bot_hub.game_test_receipts g join pine_lock_in_test.outbox o on o.round_id=g.round_key and o.seq::text=g.step_key
    where g.source='lock' and g.round_key=k and o.kind='clue' and o.clue=1 and o.state='sent' and g.message_id>0;
  return jsonb_build_object('pollId',pid,'messageId',mid);
 end if;
 if p_result in ('stopped','already_closed') and p_poll ~ '^[A-Za-z0-9_-]{1,128}$' then
   update pine_week_test.showdown_receipts set closed=clock_timestamp(),close_source=p_result
     where poll_id=p_poll and closed is null and attempts>0 and checked>=clock_timestamp()-interval '90 seconds';
   return to_jsonb(found);
 end if;
 return 'false'::jsonb;
end $f$;
revoke all on function pine_lock_in_test.check_showdown(text,text) from public, anon, authenticated, service_role;
grant execute on function pine_lock_in_test.check_showdown(text,text) to pine_teaser_worker;

-- Reuse the existing server-side clock transport. The trigger has no
-- arguments and only a confirmed overdue Showdown can cause a request.
do $install$
declare transport text;
begin
 select prosrc into strict transport from pg_catalog.pg_proc where oid='pine_week_test.wake_notices()'::regprocedure and pg_catalog.pg_get_userbyid(proowner)='postgres';
 if position('select net.http_post(' in transport)=0
    or position('if rid is null' in transport)=0
    or position('/functions/v1/pineapple-lock-in-clock-test' in transport)=0
    or position('''x-pine-game-notice'',''v1''' in transport)=0
    or position('''x-pine-lock-clock''' in transport)=0 then
   raise exception 'Review the private clock transport';
 end if;
 transport:=split_part(split_part(transport,'select net.http_post(',2),'if rid is null',1);
 transport:=replace(transport,'''x-pine-game-notice''','''x-pine-showdown-check''');
 execute format($sql$
  create function pine_week_test.wake_showdown() returns void
  language plpgsql security invoker set search_path='' as $body$
  declare rid bigint;
  begin
    if pine_week_test.overdue_showdown() is null then return;end if;
    select net.http_post(%s
    if rid is null then raise exception 'Showdown checking service unavailable';end if;
  end $body$;
 $sql$,transport);
end $install$;
revoke all on function pine_week_test.wake_showdown() from public,anon,authenticated,service_role;
select cron.schedule('pine-showdown-close-check-test','* * * * *','select pine_week_test.wake_showdown();');
