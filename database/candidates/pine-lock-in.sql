-- Isolated, six-clue Lock In or Pass. No reservations, jobs or network calls.
-- All write paths serialize on the same round. The worker has no table access.
begin;
create schema pine_lock_in_test;
revoke all on schema pine_lock_in_test from public,anon,authenticated,service_role,pine_teaser_worker;
grant usage on schema pine_lock_in_test to pine_teaser_worker;

create table pine_lock_in_test.rounds(
 round_id text primary key check(round_id ~ '^[a-zA-Z0-9_-]{1,64}$'),
 chat_id bigint not null check(chat_id=-1003721235759),
 topic_id bigint not null check(topic_id=806),
 opens_at bigint not null check(opens_at>=0),
 step_ms integer not null check(step_ms>0),
 closes_at bigint not null check(closes_at>opens_at+5::bigint*step_ms),
 until_at bigint not null check(until_at>closes_at and until_at<=9007199254740991),
 enabled boolean not null default false,
 clues text[] not null check(array_ndims(clues)=1 and array_lower(clues,1)=1
    and cardinality(clues)=6 and array_position(clues,null) is null and ''<>all(clues)),
 answer text not null check(length(btrim(answer)) between 1 and 256),
 variants text[] not null check(array_ndims(variants)=1 and cardinality(variants) between 1 and 100
    and array_position(variants,null) is null and ''<>all(variants) and lower(btrim(answer))=any(variants)),
 phase text not null default 'draft' check(phase in ('draft','open','closed','revealed','held')),
 published integer not null default 0 check(published between 0 and 6),
 published_at bigint,
 check((published=0)=(published_at is null))
);

-- A pass consumes only the current clue. A lock consumes the round.
create table pine_lock_in_test.entries(
 event_id text primary key check(event_id ~ '^telegram:[0-9]{1,16}$'),
 round_id text not null references pine_lock_in_test.rounds on delete cascade,
 player_id bigint not null check(player_id between 1 and 9007199254740991),
 clue integer not null check(clue between 1 and 6),
 passed boolean not null,
 correct boolean not null check(not(passed and correct)),
 accepted_at bigint not null,
 unique(round_id,player_id,clue)
);
create unique index one_lock on pine_lock_in_test.entries(round_id,player_id) where not passed;

create table pine_lock_in_test.outbox(
 seq bigint generated always as identity primary key,
 round_id text not null references pine_lock_in_test.rounds on delete cascade,
 kind text not null,
 clue integer not null,
 check((kind='clue' and clue between 1 and 6) or (kind='reveal' and clue=0)),
 body text not null check(length(btrim(body)) between 1 and 1000),
 state text not null default 'queued' check(state in ('queued','inflight','sent','uncertain')),
 claim uuid,
 lease_until bigint,
 unique(round_id,clue),
 check((state='inflight' and claim is not null and lease_until is not null)
    or (state<>'inflight' and claim is null and lease_until is null))
);
alter table pine_lock_in_test.rounds enable row level security;
alter table pine_lock_in_test.entries enable row level security;
alter table pine_lock_in_test.outbox enable row level security;
revoke all on all tables in schema pine_lock_in_test from public,anon,authenticated,service_role,pine_teaser_worker;
revoke all on all sequences in schema pine_lock_in_test from public,anon,authenticated,service_role,pine_teaser_worker;

-- Time windows are half-open. The final clue remains playable until closes_at.
-- Called only by the schema owner's wrappers below.
create function pine_lock_in_test.in_window(r pine_lock_in_test.rounds,n integer,t bigint)
returns boolean language sql immutable strict set search_path=pg_catalog as $$
 select case
  when n=0 then t>=(r).closes_at and t<(r).until_at
  when n between 1 and 6 then t>=(r).opens_at+(n-1)::bigint*(r).step_ms
    and t<case when n=6 then (r).closes_at else (r).opens_at+n::bigint*(r).step_ms end
  else false end
$$;

create function pine_lock_in_test.tick(p_round text,p_chat bigint,p_topic bigint)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare
 r pine_lock_in_test.rounds%rowtype;
 t bigint; n integer; best integer; correct_count integer; winners integer; result text;
begin
 select * into r from pine_lock_in_test.rounds
 where round_id=p_round and chat_id=p_chat and topic_id=p_topic for update;
 if not found or not r.enabled or r.phase in ('held','revealed') then return false; end if;
 t:=floor(extract(epoch from clock_timestamp())*1000)::bigint;
 if t<r.opens_at or t>=r.until_at then return false; end if;
 update pine_lock_in_test.outbox set state='uncertain',claim=null,lease_until=null
 where round_id=p_round and state='inflight' and lease_until<=t;
 if exists(select from pine_lock_in_test.outbox where round_id=p_round and state='uncertain') then
  update pine_lock_in_test.rounds set phase='held' where round_id=p_round;
  return false;
 end if;
 if exists(select from pine_lock_in_test.outbox where round_id=p_round and state in ('queued','inflight')) then
  return false;
 end if;
 if r.published<6 then
  n:=r.published+1;
  if t<r.opens_at+(n-1)::bigint*r.step_ms then return false; end if;
  if not pine_lock_in_test.in_window(r,n,t) then
   -- Missing a whole slot needs review. Do not send obsolete clues in a burst.
   update pine_lock_in_test.rounds set phase='held' where round_id=p_round;
   return false;
  end if;
  insert into pine_lock_in_test.outbox(round_id,kind,clue,body)
   values(p_round,'clue',n,r.clues[n]) on conflict do nothing;
  return found;
 end if;
 if r.phase<>'open' or not pine_lock_in_test.in_window(r,0,t) then return false; end if;
 select count(*),min(clue) into correct_count,best
 from pine_lock_in_test.entries where round_id=p_round and correct;
 select count(*) into winners from pine_lock_in_test.entries
 where round_id=p_round and correct and clue=best;
 result:='🍍 LOCK IN OR PASS'||chr(10)||'The answer was '||r.answer||'.'||chr(10)
   ||case when not exists(select from pine_lock_in_test.entries where round_id=p_round and not passed)
           then 'No answers were locked in.'
          when best is null then 'No correct locks this time.'
          when winners=1 then '🏆 1 winner on clue '||best||'!'
          else '🏆 '||winners||' joint winners on clue '||best||'!' end
   ||case when correct_count>0 then chr(10)||'Correct answers · '||correct_count else '' end;
 insert into pine_lock_in_test.outbox(round_id,kind,clue,body)
  values(p_round,'reveal',0,result) on conflict do nothing;
 if not found then return false; end if;
 update pine_lock_in_test.rounds set phase='closed' where round_id=p_round;
 return true;
end $$;

create function pine_lock_in_test.claim_next(p_round text,p_chat bigint,p_topic bigint,p_claim uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare r pine_lock_in_test.rounds%rowtype; o pine_lock_in_test.outbox%rowtype; t bigint;
begin
 if p_claim is null then return null; end if;
 select * into r from pine_lock_in_test.rounds
 where round_id=p_round and chat_id=p_chat and topic_id=p_topic for update;
 if not found or not r.enabled or r.phase in ('held','revealed') then return null; end if;
 t:=floor(extract(epoch from clock_timestamp())*1000)::bigint;
 if t<r.opens_at or t>=r.until_at then return null; end if;
 update pine_lock_in_test.outbox set state='uncertain',claim=null,lease_until=null
 where round_id=p_round and state='inflight' and lease_until<=t;
 if exists(select from pine_lock_in_test.outbox where round_id=p_round and state='uncertain') then
  update pine_lock_in_test.rounds set phase='held' where round_id=p_round;
  return null;
 end if;
 if exists(select from pine_lock_in_test.outbox where round_id=p_round and state='inflight') then return null; end if;
 select * into o from pine_lock_in_test.outbox
 where round_id=p_round and state='queued' order by seq limit 1 for update;
 if not found then return null; end if;
 if not pine_lock_in_test.in_window(r,o.clue,t)
    or (o.kind='clue' and (r.phase not in ('draft','open') or o.clue<>r.published+1))
    or (o.kind='reveal' and (r.phase<>'closed' or r.published<>6)) then
  update pine_lock_in_test.rounds set phase='held' where round_id=p_round;
  return null;
 end if;
 update pine_lock_in_test.outbox set state='inflight',claim=p_claim,lease_until=t+45000 where seq=o.seq;
 return jsonb_build_object('seq',o.seq,'kind',o.kind,'clue',o.clue,'body',o.body);
end $$;

create function pine_lock_in_test.ready_send(p_round text,p_chat bigint,p_topic bigint,p_seq bigint,p_claim uuid)
returns boolean language sql security definer set search_path=pg_catalog as $$
 with wall as materialized (select floor(extract(epoch from clock_timestamp())*1000)::bigint as t)
 select exists(select from pine_lock_in_test.rounds r join pine_lock_in_test.outbox o using(round_id)
  cross join wall
  where r.round_id=p_round and r.chat_id=p_chat and r.topic_id=p_topic and r.enabled
    and o.seq=p_seq and o.state='inflight' and o.claim=p_claim and o.lease_until>wall.t
    and pine_lock_in_test.in_window(r,o.clue,wall.t)
    and ((o.kind='clue' and r.phase in ('draft','open') and o.clue=r.published+1)
      or (o.kind='reveal' and r.phase='closed' and r.published=6)))
$$;

create function pine_lock_in_test.finish_send(p_round text,p_chat bigint,p_topic bigint,p_seq bigint,p_claim uuid,p_outcome text)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare r pine_lock_in_test.rounds%rowtype; o pine_lock_in_test.outbox%rowtype; t bigint; delivered boolean;
begin
 if p_outcome is null or p_outcome not in ('sent','uncertain') then return false; end if;
 select * into r from pine_lock_in_test.rounds
 where round_id=p_round and chat_id=p_chat and topic_id=p_topic for update;
 if not found then return false; end if;
 select * into o from pine_lock_in_test.outbox
 where round_id=p_round and seq=p_seq and state='inflight' and claim=p_claim for update;
 if not found then return false; end if;
 t:=floor(extract(epoch from clock_timestamp())*1000)::bigint;
 delivered:=p_outcome='sent' and r.enabled and o.lease_until>t and pine_lock_in_test.in_window(r,o.clue,t)
   and ((o.kind='clue' and r.phase in ('draft','open') and o.clue=r.published+1)
     or (o.kind='reveal' and r.phase='closed' and r.published=6));
 update pine_lock_in_test.outbox set state=case when delivered then 'sent' else 'uncertain' end,
  claim=null,lease_until=null where seq=o.seq;
 if not delivered then
  update pine_lock_in_test.rounds set phase='held' where round_id=p_round;
 elsif o.kind='clue' then
  update pine_lock_in_test.rounds set phase='open',published=o.clue,published_at=t where round_id=p_round;
 else
  update pine_lock_in_test.rounds set phase='revealed' where round_id=p_round;
 end if;
 return delivered or p_outcome='uncertain';
end $$;

create function pine_lock_in_test.submit(p_round text,p_chat bigint,p_topic bigint,p_event text,p_player bigint,
 p_clue integer,p_sent_at bigint,p_guess text)
returns text language plpgsql security definer set search_path=pg_catalog as $$
declare r pine_lock_in_test.rounds%rowtype; t bigint; normalized text;
begin
 if p_event is null or p_event !~ '^telegram:[0-9]{1,16}$'
    or p_player is null or p_player not between 1 and 9007199254740991
    or p_clue is null or p_clue not between 1 and 6
    or p_sent_at is null or p_sent_at<0
    or (p_guess is not null and (length(p_guess) not between 1 and 256 or btrim(p_guess)='')) then
  return 'ignored';
 end if;
 select * into r from pine_lock_in_test.rounds
 where round_id=p_round and chat_id=p_chat and topic_id=p_topic for update;
 if not found or not r.enabled then return 'ignored'; end if;
 t:=floor(extract(epoch from clock_timestamp())*1000)::bigint;
 if exists(select from pine_lock_in_test.entries where event_id=p_event) then return 'ignored'; end if;
 if r.phase<>'open' or p_clue<>r.published or p_sent_at>t
    or p_sent_at<r.published_at-1000 or not pine_lock_in_test.in_window(r,p_clue,t)
    or not pine_lock_in_test.in_window(r,p_clue,p_sent_at) then return 'stale'; end if;
 if exists(select from pine_lock_in_test.entries where round_id=p_round and player_id=p_player
    and (not passed or clue=p_clue)) then return 'already'; end if;
 if not exists(select from pine_lock_in_test.entries where round_id=p_round and player_id=p_player)
    and (select count(distinct player_id) from pine_lock_in_test.entries where round_id=p_round)>=100 then
  return 'ignored';
 end if;
 normalized:=lower(btrim(regexp_replace(p_guess,'[[:space:]]+',' ','g')));
 if normalized='' then return 'ignored'; end if;
 insert into pine_lock_in_test.entries(event_id,round_id,player_id,clue,passed,correct,accepted_at)
 values(p_event,p_round,p_player,p_clue,p_guess is null,
        coalesce(normalized=any(r.variants),false),t) on conflict do nothing;
 return case when found then case when p_guess is null then 'passed' else 'locked' end else 'ignored' end;
end $$;

revoke all on all functions in schema pine_lock_in_test from public,anon,authenticated,service_role,pine_teaser_worker;
grant execute on function pine_lock_in_test.tick(text,bigint,bigint),
 pine_lock_in_test.claim_next(text,bigint,bigint,uuid),
 pine_lock_in_test.ready_send(text,bigint,bigint,bigint,uuid),
 pine_lock_in_test.finish_send(text,bigint,bigint,bigint,uuid,text),
 pine_lock_in_test.submit(text,bigint,bigint,text,bigint,integer,bigint,text)
 to pine_teaser_worker;
commit;
