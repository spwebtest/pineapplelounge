-- Isolated staging candidate only. Separate public gameplay from private lock-in/outbox.
-- No production schema, API exposure or scheduled jobs.
begin;
create schema pine_public_topic_test;
revoke all on schema pine_public_topic_test from public,anon,authenticated,service_role;
grant usage on schema pine_public_topic_test to pine_teaser_worker;
create table pine_public_topic_test.rounds(
 round_id text primary key check(round_id ~ '^[a-z0-9-]{1,64}$'),
 chat_id bigint not null check(chat_id<0), topic_id bigint not null check(topic_id>0),
 question text not null check(length(question) between 1 and 1000),
 answer text not null check(length(answer) between 1 and 256),
 variants text[] not null default '{}' check(cardinality(variants)<=20 and array_position(variants,null) is null),
 roster bigint[] not null check(cardinality(roster) between 1 and 100 and array_position(roster,null) is null and 0<all(roster)),
 opens_at bigint not null, closes_at bigint not null check(closes_at>opens_at),
 phase text not null default 'draft' check(phase in ('draft','open','closed','revealed')),
 notice text not null default 'none' check(notice in ('none','queued','inflight','sent','uncertain')),
 claim uuid, lease_until bigint,
 check((notice='inflight' and claim is not null and lease_until is not null) or (notice<>'inflight' and claim is null and lease_until is null))
);
create table pine_public_topic_test.guesses(
 event_id text primary key check(event_id ~ '^telegram:[0-9]{1,16}$'),
 round_id text not null references pine_public_topic_test.rounds(round_id),
 player_id bigint not null check(player_id between 1 and 9007199254740991),
 correct boolean not null, accepted_at bigint not null
);
create index on pine_public_topic_test.guesses(round_id,player_id);
alter table pine_public_topic_test.rounds enable row level security;
alter table pine_public_topic_test.guesses enable row level security;
revoke all on all tables in schema pine_public_topic_test from public,pine_teaser_worker,anon,authenticated,service_role;
create function pine_public_topic_test.accept_guess(p_round text,p_chat bigint,p_topic bigint,p_event text,p_player bigint,p_guess text) returns boolean
language plpgsql security definer set search_path=pg_catalog as $$
declare r pine_public_topic_test.rounds%rowtype; t bigint; good boolean;
begin
 if p_guess is null or length(p_guess) not between 1 and 256 or p_event is null or p_event !~ '^telegram:[0-9]{1,16}$' or p_player is null then return false; end if;
 select * into r from pine_public_topic_test.rounds where round_id=p_round and chat_id=p_chat and topic_id=p_topic for update;
 if not found then return false; end if;
 t:=floor(extract(epoch from clock_timestamp())*1000)::bigint;
 if r.phase<>'open' or t<r.opens_at or t>=r.closes_at or not(p_player=any(r.roster)) then return false; end if;
 if (select count(*) from pine_public_topic_test.guesses where round_id=p_round and player_id=p_player)>=30 then return false; end if;
 good:=p_guess=r.answer or p_guess=any(r.variants);
 insert into pine_public_topic_test.guesses(event_id,round_id,player_id,correct,accepted_at)
 values(p_event,p_round,p_player,good,t) on conflict(event_id) do nothing;
 if not found then return false; end if;
 if good and r.notice='none' then update pine_public_topic_test.rounds set notice='queued' where round_id=p_round;end if;
 return true;
end $$;
create function pine_public_topic_test.claim_notice(p_round text,p_chat bigint,p_topic bigint,p_claim uuid) returns boolean
language plpgsql security definer set search_path=pg_catalog as $$
declare t bigint;
begin
 t:=floor(extract(epoch from clock_timestamp())*1000)::bigint;
 if p_claim is null then return false; end if;
 update pine_public_topic_test.rounds set notice='uncertain',claim=null,lease_until=null where round_id=p_round and chat_id=p_chat and topic_id=p_topic and notice='inflight' and lease_until<=t;
 update pine_public_topic_test.rounds set notice='inflight',claim=p_claim,lease_until=t+30000 where round_id=p_round and chat_id=p_chat and topic_id=p_topic and phase='open' and notice='queued' and opens_at<=t and closes_at>t;
 return found;
end $$;
create function pine_public_topic_test.ready_notice(p_round text,p_chat bigint,p_topic bigint,p_claim uuid) returns boolean
language sql security definer set search_path=pg_catalog as $$
 select exists(select 1 from pine_public_topic_test.rounds where round_id=p_round and chat_id=p_chat and topic_id=p_topic and phase='open' and notice='inflight' and claim=p_claim and lease_until>floor(extract(epoch from clock_timestamp())*1000)::bigint and closes_at>floor(extract(epoch from clock_timestamp())*1000)::bigint)
$$;
create function pine_public_topic_test.finish_notice(p_round text,p_chat bigint,p_topic bigint,p_claim uuid,p_state text) returns boolean
language plpgsql security definer set search_path=pg_catalog as $$
declare t bigint;
begin
 if p_state is null or p_state not in ('sent','uncertain') then return false; end if;
 t:=floor(extract(epoch from clock_timestamp())*1000)::bigint;
 update pine_public_topic_test.rounds set notice=case when lease_until>t then p_state else 'uncertain' end,claim=null,lease_until=null
 where round_id=p_round and chat_id=p_chat and topic_id=p_topic and notice='inflight' and claim=p_claim;
 return found;
end $$;
revoke all on all functions in schema pine_public_topic_test from public,anon,authenticated,service_role;
grant execute on function pine_public_topic_test.accept_guess(text,bigint,bigint,text,bigint,text),pine_public_topic_test.claim_notice(text,bigint,bigint,uuid),pine_public_topic_test.ready_notice(text,bigint,bigint,uuid),pine_public_topic_test.finish_notice(text,bigint,bigint,uuid,text) to pine_teaser_worker;
commit;
