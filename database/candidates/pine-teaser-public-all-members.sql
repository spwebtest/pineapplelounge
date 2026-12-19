-- Opt-in per-round membership mode, only for authenticated isolated-test relay.
-- The existing webhook verifies current membership before forwarding.
begin;
alter table pine_public_topic_test.rounds add column all_members boolean not null default false;
create or replace function pine_public_topic_test.accept_guess(p_round text,p_chat bigint,p_topic bigint,p_event text,p_player bigint,p_guess text) returns boolean
language plpgsql security definer set search_path=pg_catalog as $$
declare r pine_public_topic_test.rounds%rowtype; t bigint; good boolean;
begin
 if p_guess is null or length(p_guess) not between 1 and 256 or p_event is null or p_event !~ '^telegram:[0-9]{1,16}$' or p_player is null then return false; end if;
 select * into r from pine_public_topic_test.rounds where round_id=p_round and chat_id=p_chat and topic_id=p_topic for update;
 if not found then return false; end if;
 t:=floor(extract(epoch from clock_timestamp())*1000)::bigint;
 if r.phase<>'open' or t<r.opens_at or t>=r.closes_at or (not r.all_members and not(p_player=any(r.roster))) then return false; end if;
 if r.all_members and not exists(select 1 from pine_public_topic_test.guesses where round_id=p_round and player_id=p_player) and (select count(distinct player_id) from pine_public_topic_test.guesses where round_id=p_round)>=100 then return false; end if;
 if (select count(*) from pine_public_topic_test.guesses where round_id=p_round and player_id=p_player)>=30 then return false; end if;
 good:=p_guess=r.answer or p_guess=any(r.variants);
 insert into pine_public_topic_test.guesses(event_id,round_id,player_id,correct,accepted_at)
 values(p_event,p_round,p_player,good,t) on conflict(event_id) do nothing;
 if not found then return false; end if;
 if good and r.notice='none' then update pine_public_topic_test.rounds set notice='queued' where round_id=p_round;end if;
 return true;
end $$;
commit;
