-- Hot & Cold can finish with a confirmed winning feedback message instead of a separate reveal.
-- Only the dashboard projection changes. History and the game state remain untouched.
begin;
create or replace function pine_host_test.dashboard() returns jsonb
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
   'phase',case when r.phase='closed' and exists(
      select from pine_hot_cold_test.guesses win join pine_hot_cold_test.outbox o
        on o.round_id=win.round_id and o.event_key=win.event_id
      where win.round_id=r.round_id and win.correct and o.kind='feedback' and o.state='sent'
     ) then 'revealed'
     when r.phase<>'revealed' and t>=r.closes_at then 'held'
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
commit;
