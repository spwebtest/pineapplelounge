-- SITE project, after the private mixed_games store. No job, timer or
-- Telegram post is started on deployment. A validated owner launch is required.
create table pine_bot_hub.mixed_run (
 singleton boolean primary key default true check(singleton),
 run uuid,
 game_id uuid,
 title text not null default '',
 rounds jsonb not null default '[]' check(jsonb_typeof(rounds)='array'),
 total integer not null default 0 check(total between 0 and 100),
 position integer not null default 0 check(position between 0 and total),
 phase text not null default 'idle' check(phase in
  ('idle','waiting','opening','open','revealing','stopping','stopped','finished','failed','blocked')),
 cancelled boolean not null default false,
 due timestamptz, ticket uuid, woke timestamptz, claim uuid, opening bigint,
 poll_id text,
 check((phase in ('waiting','opening','open','revealing','stopping'))=(due is not null))
);
insert into pine_bot_hub.mixed_run(singleton) values(true);
alter table pine_bot_hub.mixed_run enable row level security;
revoke all on table pine_bot_hub.mixed_run from public,anon,authenticated,service_role;

create function pine_bot_hub.mixed_status() returns jsonb
language sql stable set search_path='' as $f$
 select jsonb_build_object('ok',true,'active',due is not null,'id',game_id,'run',run,'title',title,
  'round',position,'count',total,'due',due,'phase',case when cancelled then 'stopping' else phase end)
 from pine_bot_hub.mixed_run where singleton
$f$;

create function pine_bot_hub.mixed_horizon(items jsonb, first_round integer) returns integer
language sql immutable strict set search_path='' as $f$
 select coalesce(sum((v->>'seconds')::integer+20),0)::integer+45
 from jsonb_array_elements(items) with ordinality as r(v,i) where i>=first_round
$f$;

-- Also check before every opening. Never change the automatic Quickie
-- schedule, attendance polls or any other games to make room for this run.
create function pine_bot_hub.mixed_local_ready(items jsonb, first_round integer) returns boolean
language sql stable set search_path='' as $f$
 select not exists(select from pine_bot_hub.quickie q where q.id and q.mode<>'off' and
  (q.phase in ('opening','open','revealing') or
   q.due<=now()+make_interval(secs=>pine_bot_hub.mixed_horizon(items,first_round))))
 and (not exists(select from jsonb_array_elements(items) with ordinality as r(v,i) where i>=first_round and v->>'type'<>'open')
  or (exists(select from public.telegram_poll_settings where enabled)
      and exists(select from cron.job where jobname='pineapple-poll-dispatch' and active)))
$f$;

create function pine_bot_hub.mixed_timer(enabled boolean) returns void
language plpgsql set search_path='' as $f$
declare j bigint;
begin
 select jobid into j from cron.job where jobname='pine-mixed-game-test' and username='postgres';
 if enabled then
  if j is not null then raise exception 'Unexpected prior mixed game clock';end if;
  perform cron.schedule('pine-mixed-game-test','2 seconds','select pine_bot_hub.mixed_tick()');
 elsif j is not null then
  perform cron.unschedule(j);
 end if;
end $f$;

create function pine_bot_hub.mixed_end(outcome text) returns void
language plpgsql set search_path='' as $f$
begin
 if outcome not in ('finished','blocked','stopped','failed') then raise exception 'Invalid outcome';end if;
 update pine_bot_hub.mixed_run set phase=outcome,due=null,rounds='[]',cancelled=false,ticket=null,woke=null,
   claim=null,opening=null,poll_id=null where singleton;
 perform pine_bot_hub.mixed_timer(false);
end $f$;

create function pine_bot_hub.mixed_control(p jsonb) returns jsonb
language plpgsql set search_path='' as $f$
declare
 r pine_bot_hub.mixed_run; g pine_bot_hub.mixed_games;
 bad constant jsonb:='{"ok":false,"error":"invalid"}';
 conflict constant jsonb:='{"ok":false,"error":"conflict"}';
begin
 if p='{"action":"status"}'::jsonb then return pine_bot_hub.mixed_status();end if;
 if jsonb_typeof(p) is distinct from 'object' then return bad;end if;
 select * into strict r from pine_bot_hub.mixed_run where singleton for update;
 if p->>'action'='start' then
  if p-array['id','revision','confirm','action']<>'{}'::jsonb or p->>'confirm' is distinct from 'games-test'
   or jsonb_typeof(p->'revision') is distinct from 'number' or p->>'revision' !~ '^[1-9][0-9]{0,8}$'
   or jsonb_typeof(p->'id') is distinct from 'string' then return bad;end if;
  if r.due is not null then return '{"ok":false,"error":"busy"}'::jsonb;end if;
  select * into g from pine_bot_hub.mixed_games where id::text=p->>'id' and revision::text=p->>'revision'
   and kind='game' and mode='bot' and not archived for share;
  if not found then return conflict;end if;
  if pine_bot_hub.mixed_invalid_round(g.rounds,g.kind,g.mode) is not null then return bad;end if;
  if pine_bot_hub.mixed_local_ready(g.rounds,1) is not true then return '{"ok":false,"error":"blocked"}'::jsonb;end if;
  update pine_bot_hub.mixed_run set run=gen_random_uuid(), game_id=g.id,title=g.title,rounds=g.rounds,
    total=jsonb_array_length(g.rounds),position=1,phase='waiting',cancelled=false,
    due=clock_timestamp()+interval '5 seconds',ticket=null,woke=null,claim=null,opening=null,poll_id=null
   where singleton;
  perform pine_bot_hub.mixed_timer(true);
 elsif p->>'action'='stop' then
  if p-array['action','run']<>'{}'::jsonb or r.run is null or p->>'run' is distinct from r.run::text then return conflict;end if;
  if r.due is null or r.cancelled then return pine_bot_hub.mixed_status();end if;
  if r.claim is not null then
   -- If a Telegram request is already in flight, its receipt determines
   -- whether there is a poll that needs to be closed.
   update pine_bot_hub.mixed_run set cancelled=true where singleton;
  elsif r.phase='open' and r.poll_id is not null and r.due>clock_timestamp() then
   update pine_bot_hub.mixed_run set phase='stopping',cancelled=true,ticket=null,woke=null,due=clock_timestamp() where singleton;
  else
   perform pine_bot_hub.mixed_end('stopped');
  end if;
 else return bad;end if;
 return pine_bot_hub.mixed_status();
end $f$;
create function pine_bot_hub.mixed_owner(p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $auth$
begin
 if pine_bot_hub.can_manage_commands() is not true then raise insufficient_privilege;end if;
 return pine_bot_hub.mixed_control(p);
end $auth$;
create function public.pine_mixed_game_v1(p jsonb) returns jsonb
language sql security invoker set search_path='' as $f$ select pine_bot_hub.mixed_owner(p) $f$;
revoke all on function pine_bot_hub.mixed_status(),pine_bot_hub.mixed_horizon(jsonb,integer),
 pine_bot_hub.mixed_local_ready(jsonb,integer),pine_bot_hub.mixed_timer(boolean),pine_bot_hub.mixed_end(text),
 pine_bot_hub.mixed_control(jsonb),pine_bot_hub.mixed_owner(jsonb),public.pine_mixed_game_v1(jsonb) from public,anon,authenticated,service_role;
grant execute on function pine_bot_hub.mixed_owner(jsonb),public.pine_mixed_game_v1(jsonb) to authenticated;

-- A single-use wake ticket and a separate service-only claim prevent
-- repeated posts across retries, slow requests, duplicate wakes and old runs.
create function pine_bot_hub.mixed_tick() returns void
language plpgsql set search_path='' as $f$
declare r pine_bot_hub.mixed_run; token uuid:=gen_random_uuid();
begin
 select * into r from pine_bot_hub.mixed_run where singleton and due<=clock_timestamp() for update skip locked;
 if not found then return;end if;
 if r.woke is not null then
  if r.woke<clock_timestamp()-interval '50 seconds' then perform pine_bot_hub.mixed_end('failed');end if;
  return;
 end if;
 if r.phase not in ('waiting','open','stopping') or r.due<clock_timestamp()-interval '35 seconds' then
  perform pine_bot_hub.mixed_end('failed');return;
 end if;
 update pine_bot_hub.mixed_run set ticket=token,woke=clock_timestamp() where singleton;
 perform net.http_post(url:='https://gbmsovbnvokdqxvihyek.supabase.co/functions/v1/pineapple-mixed-clock-test',
  headers:=jsonb_build_object('Content-Type','application/json','x-mixed-ticket',token),
  body:='{}'::jsonb,timeout_milliseconds:=40000);
end $f$;
revoke all on function pine_bot_hub.mixed_tick() from public,anon,authenticated,service_role;

create function pine_bot_hub.mixed_worker(op text,p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $f$
declare
 r pine_bot_hub.mixed_run; item jsonb; token uuid; kind text; opened_at timestamptz; poll text; mid bigint;
 no constant jsonb:='{}'::jsonb; yes constant jsonb:='{"ok":true}'::jsonb;
begin
 select * into r from pine_bot_hub.mixed_run where singleton and due is not null for update;
 if not found or r.woke is null or jsonb_typeof(p) is distinct from 'object' then return no;end if;
 item:=r.rounds->(r.position-1);
 if op='claim' then
  if r.ticket is null or r.ticket::text is distinct from p->>'ticket' or r.claim is not null
    or r.due>clock_timestamp() or r.woke<clock_timestamp()-interval '15 seconds'
    or r.phase not in ('waiting','open','stopping') then return no;end if;
  kind:=case r.phase when 'waiting' then 'open' when 'open' then 'reveal' else 'close' end;
  token:=gen_random_uuid();
  update pine_bot_hub.mixed_run set ticket=null,claim=token,phase=case kind
    when 'open' then 'opening' when 'reveal' then 'revealing' else 'stopping' end where singleton;
  return jsonb_build_object('claim',token,'op',kind,'title',r.title,'item',item,'round',r.position,
   'count',r.total,'message',r.opening,'poll',r.poll_id,
   'horizon',case kind when 'open' then pine_bot_hub.mixed_horizon(r.rounds,r.position) else 1 end);
 end if;
 if r.claim is null or r.claim::text is distinct from p->>'claim' then return no;end if;
 if op='failed' then perform pine_bot_hub.mixed_end('failed');return yes;
 elsif op='blocked' then perform pine_bot_hub.mixed_end('blocked');return yes;
 elsif op='ready' then
  if r.woke<clock_timestamp()-interval '28 seconds' then perform pine_bot_hub.mixed_end('failed');return no;end if;
  if r.cancelled and r.phase<>'stopping' then perform pine_bot_hub.mixed_end('stopped');return no;end if;
  if r.phase='opening' and pine_bot_hub.mixed_local_ready(r.rounds,r.position) is not true then
   perform pine_bot_hub.mixed_end('blocked');return no;end if;
  return yes;
 elsif op='closed' and r.phase='stopping' and r.poll_id is not null and r.poll_id=p->>'poll' then
  perform pine_bot_hub.mixed_end('stopped');return yes;
 elsif op='opened' and r.phase='opening' then
  mid:=(p->>'message')::bigint; opened_at:=to_timestamp((p->>'date')::bigint); poll:=p->>'poll';
  if mid is null or mid<=0 or opened_at is null or
    opened_at not between clock_timestamp()-interval '35 seconds' and clock_timestamp()+interval '3 seconds'
    or (item->>'type'='open')<>(poll is null) or (poll is not null and poll!~'^[A-Za-z0-9_-]{1,128}$') then
   perform pine_bot_hub.mixed_end('failed');return no;end if;
  if r.cancelled and poll is null then perform pine_bot_hub.mixed_end('stopped');return yes;end if;
  update pine_bot_hub.mixed_run set claim=null,woke=null,opening=mid,poll_id=poll,
    phase=case when r.cancelled then 'stopping' else 'open' end,
    due=case when r.cancelled then clock_timestamp() else
      opened_at+make_interval(secs=>(item->>'seconds')::integer)+interval '1 second' end
   where singleton;
  return yes;
 elsif op='revealed' and r.phase='revealing' and (p->>'message')::bigint>r.opening then
  if r.cancelled then perform pine_bot_hub.mixed_end('stopped');
  elsif r.position>=r.total then perform pine_bot_hub.mixed_end('finished');
  else
   update pine_bot_hub.mixed_run set phase='waiting',position=r.position+1,claim=null,woke=null,
    opening=null,poll_id=null,due=clock_timestamp()+interval '10 seconds' where singleton;
  end if;
  return yes;
 end if;
 return no;
end $f$;
create function public.pine_mixed_worker_v1(op text,p jsonb) returns jsonb
language sql security invoker set search_path='' as $api$
 select pine_bot_hub.mixed_worker(op,p)
$api$;
revoke all on function pine_bot_hub.mixed_worker(text,jsonb),public.pine_mixed_worker_v1(text,jsonb)
 from public,anon,authenticated,service_role;
grant execute on function pine_bot_hub.mixed_worker(text,jsonb),public.pine_mixed_worker_v1(text,jsonb) to service_role;
