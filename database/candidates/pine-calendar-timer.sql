-- Isolated queue only. A durable deadline for a separate authenticated dispatcher.
-- This migration creates no scheduler, external calls, credentials or deliveries.
begin;
create table pine_daily_queue_test.calendar_timer (
 singleton boolean primary key default true check(singleton),
 version bigint not null check(version between 0 and 9007199254740990),
 status text not null check(status in ('idle','armed','running','pending','retry','review')),
 due_at bigint check(due_at between 0 and 9007199254740991),
 retries integer not null check(retries between 0 and 3),
 check((status in ('idle','review'))=(due_at is null)),
 check(status not in ('idle','armed','review') or retries=0),
 check(status<>'retry' or retries>0)
);
alter table pine_daily_queue_test.calendar_timer enable row level security;
revoke all on pine_daily_queue_test.calendar_timer
 from public,anon,authenticated,service_role,pine_teaser_worker,pine_calendar_test_writer;
insert into pine_daily_queue_test.calendar_timer(version,status,retries) values (0,'idle',0);

create function pine_daily_queue_test.timer_read()
returns jsonb language sql security definer set search_path=pg_catalog as $$
 select jsonb_build_object('version',version,'status',status,'dueAt',due_at,'retries',retries)
 from pine_daily_queue_test.calendar_timer where singleton
$$;

create function pine_daily_queue_test.timer_replace(expected bigint, proposed jsonb)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare
 v bigint; s text; d bigint; n integer;
begin
 if expected is null or expected not between 0 and 9007199254740989
  or jsonb_typeof(proposed) is distinct from 'object' then return false; end if;
 begin
  v:=(proposed->>'version')::bigint;
  s:=proposed->>'status';
  d:=(proposed->>'dueAt')::bigint;
  n:=(proposed->>'retries')::integer;
 exception when invalid_text_representation or numeric_value_out_of_range then return false;
 end;
 -- The round trip rejects extra/missing fields and numbers encoded as JSON strings.
 if v is distinct from expected+1 or n is null or n not between 0 and 3
  or s is null or s not in ('idle','armed','running','pending','retry','review')
  or (s in ('idle','review'))<>(d is null) or d not between 0 and 9007199254740991
  or (s in ('idle','armed','review') and n<>0) or (s='retry' and n=0)
  or proposed is distinct from jsonb_build_object('version',v,'status',s,'dueAt',d,'retries',n)
  then return false; end if;
 -- A review is operator-only. A signal may mark a live lease pending exactly once.
 update pine_daily_queue_test.calendar_timer t
 set version=v,status=s,due_at=d,retries=n
 where t.singleton and t.version=expected and t.status<>'review' and
  case s
   when 'pending' then t.status='running' and d=t.due_at and n=t.retries
   when 'running' then t.status in ('armed','retry','running','pending')
      and n=t.retries+case when t.status in ('running','pending') then 1 else 0 end
   when 'retry' then t.status in ('running','pending') and n=t.retries+1
   when 'armed' then t.status in ('idle','armed','running','pending')
   else t.status in ('running','pending')
  end;
 return found;
end $$;

-- Called in the same transaction as a committed change. Never runs for a tick,
-- claim or receipt. Repeated guesses cannot extend the lease or erase a review.
create function pine_daily_queue_test.timer_signal()
returns trigger language plpgsql security invoker set search_path=pg_catalog as $$
declare t bigint;
begin
 if new.round_id !~ '^daily-[0-9]{4}-[0-9]{2}-[0-9]{2}$' then return null; end if;
 if tg_table_name='rounds' then
  if new.chat_id<>-1003721235759 or new.topic_id<>806 then return null; end if;
  if not (new.enabled and new.approved) then
   if tg_op='INSERT' then return null; end if;
   if not (old.enabled and old.approved) then return null; end if;
  end if;
 elsif not exists(select from pine_daily_queue_test.rounds r where r.round_id=new.round_id
   and r.chat_id=-1003721235759 and r.topic_id=806 and r.enabled and r.approved
   and r.phase='open' and not r.held) then return null;
 end if;
 t:=pine_daily_queue_test.ms();
 update pine_daily_queue_test.calendar_timer
 set version=version+1,
  status=case when status='running' then 'pending' else 'armed' end,
  due_at=case when status='running' then due_at else t end,
  retries=case when status='running' then retries else 0 end
 where singleton and (status in ('idle','running') or (status='armed' and due_at>t));
 return null;
end $$;
revoke all on function pine_daily_queue_test.timer_read(),
 pine_daily_queue_test.timer_replace(bigint,jsonb),pine_daily_queue_test.timer_signal()
 from public,anon,authenticated,service_role,pine_teaser_worker,pine_calendar_test_writer;
grant execute on function pine_daily_queue_test.timer_read(),
 pine_daily_queue_test.timer_replace(bigint,jsonb) to pine_teaser_worker;
create trigger signal_calendar_change after insert or update of revision,enabled,approved,reveal_requested
 on pine_daily_queue_test.rounds for each row execute function pine_daily_queue_test.timer_signal();
create trigger signal_calendar_guess after insert on pine_daily_queue_test.guesses
 for each row execute function pine_daily_queue_test.timer_signal();
-- Also pick up a pre-existing calendar on first installation.
update pine_daily_queue_test.calendar_timer
 set version=1,status='armed',due_at=pine_daily_queue_test.ms()
 where pine_daily_queue_test.next_calendar_wake(-1003721235759,806) is not null;
commit;
