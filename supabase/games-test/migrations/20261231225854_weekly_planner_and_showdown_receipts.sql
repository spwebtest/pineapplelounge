-- Separate Games Test database. Track one confirmed opening and one final
-- Telegram update for a weekly Showdown. No voter data or poll content.
create table pine_week_test.showdown_receipts (
 round_id text primary key references pine_lock_in_test.rounds(round_id) on delete cascade,
 poll_id text unique not null check(poll_id ~ '^[A-Za-z0-9_-]{1,128}$'),
 opened timestamptz not null default clock_timestamp(),
 closed timestamptz
);
alter table pine_week_test.showdown_receipts enable row level security;
revoke all on pine_week_test.showdown_receipts from public, anon, authenticated, service_role, pine_teaser_worker;

create function pine_lock_in_test.finish_showdown(
 p_round text,p_chat bigint,p_topic bigint,p_seq bigint,p_claim uuid,p_outcome text,p_message bigint,p_poll text
) returns boolean language plpgsql security definer set search_path='' as $body$
begin
 if p_poll is null or p_poll !~ '^[A-Za-z0-9_-]{1,128}$' or not exists(
   select from pine_week_test.style s join pine_lock_in_test.outbox o using(round_id)
   where s.round_id=p_round and s.kind='showdown' and o.seq=p_seq and o.kind='clue' and o.clue=1
 ) then return false; end if;
 if pine_lock_in_test.finish_with_receipt(p_round,p_chat,p_topic,p_seq,p_claim,p_outcome,p_message)
    is not true then return false; end if;
 insert into pine_week_test.showdown_receipts(round_id,poll_id) values(p_round,p_poll)
 on conflict do nothing;
 return found;
end $body$;

create function pine_lock_in_test.closed_showdown(p_poll text)
 returns boolean language plpgsql security definer set search_path='' as $body$
begin
 if p_poll is null or p_poll !~ '^[A-Za-z0-9_-]{1,128}$' then return false; end if;
 update pine_week_test.showdown_receipts set closed=clock_timestamp()
 where poll_id=p_poll and closed is null and opened>clock_timestamp()-interval '24 hours';
 return found;
end $body$;
revoke all on function pine_lock_in_test.finish_showdown(text,bigint,bigint,bigint,uuid,text,bigint,text),
 pine_lock_in_test.closed_showdown(text) from public, anon, authenticated, service_role;
grant execute on function pine_lock_in_test.finish_showdown(text,bigint,bigint,bigint,uuid,text,bigint,text),
 pine_lock_in_test.closed_showdown(text) to pine_teaser_worker;

-- Preserve the original format-specific verification and fixed Test routes.
do $install$
declare
 old_check text;
begin
 select prosrc into strict old_check from pg_catalog.pg_proc
 where oid='pine_sunday.weekly_bot_ready(text)'::regprocedure;
 if position('count(*)=7' in old_check)=0 or position('showdown_receipts' in old_check)>0
 then raise exception 'Unexpected Test readiness rule'; end if;
 old_check:=replace(old_check,'-- The weekly single poll currently records its opening, not a confirmed finish.','');
 execute format($sql$
  create or replace function pine_sunday.weekly_bot_ready(candidate text)
   returns boolean language sql stable set search_path='pg_catalog' as $query$
    select case when candidate='showdown' then exists (
      select from pine_week_test.showdown_receipts p
      join pine_week_test.style s using(round_id)
      join pine_lock_in_test.rounds r using(round_id)
      join pine_lock_in_test.outbox o using(round_id)
      where p.closed is not null and p.closed>=p.opened
        and r.enabled and r.phase='revealed' and r.published=1 and r.game='lock-in-custom'
        and s.kind='showdown' and o.kind='clue' and o.clue=1 and o.state='sent'
    ) else (
%s
    ) end
   $query$;
 $sql$,old_check);
end $install$;
-- Games Test only. Preserve the deployed function's owner, grants and test filters.
-- Both week and approveWeek read this overview. Readiness affects suggestions only.
do $update$
declare
  definition text;
  source_checksum text;
  anchor constant text := $old$select jsonb_build_object('preferences',bank.data->'preferences'$old$;
  replacement constant text := $new$select jsonb_build_object(
   'botReady',(
    with formats as materialized (
     select distinct item->>'game' as game
     from jsonb_array_elements((bank.data->'items') || weekend.items) as cards(item)
    )
    select coalesce(jsonb_agg(game order by game),'[]'::jsonb)
    from formats where pine_sunday.weekly_bot_ready(game) is true
   ),
   'preferences',bank.data->'preferences'$new$;
begin
  select pg_catalog.pg_get_functiondef(p.oid), pg_catalog.md5(p.prosrc)
    into strict definition, source_checksum
    from pg_catalog.pg_proc p
    where p.oid='pine_week_test.overview()'::regprocedure;
  if source_checksum <> 'ab355eed7ab00fe9c894167f481a1615'
     or (length(definition)-length(replace(definition,anchor,''))) <> length(anchor) then
    raise exception 'The current planner overview differs from the reviewed version';
  end if;
  execute replace(definition,anchor,replacement);
  if jsonb_typeof(pine_week_test.overview()->'botReady') is distinct from 'array' then
    raise exception 'Missing format readiness in planner overview';
  end if;
end;
$update$;
