-- After pine-hot-cold.sql. Reserve the last five minutes for delivery.
-- Both the webhook and relay must stop accepting guesses at the earlier cutoff.
begin;
create or replace function pine_hot_cold_test.reveal_if_unsolved(p_round text,p_chat bigint,p_topic bigint)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare
 r pine_hot_cold_test.rounds%rowtype;
 t bigint;
begin
 if p_chat is distinct from -1003721235759::bigint or p_topic is distinct from 806::bigint then
  return false;
 end if;
 -- Serialize against accept_guess and the existing manual reveal.
 select * into r from pine_hot_cold_test.rounds
  where round_id=p_round and chat_id=p_chat and topic_id=p_topic for update;
 if not found or not r.enabled or r.phase<>'open' or r.opens_at<0 or r.closes_at<300000 then
  return false;
 end if;
 t:=floor(extract(epoch from clock_timestamp())*1000)::bigint;
 if r.opens_at>=r.closes_at-300000 or t<r.closes_at-300000 or t>=r.closes_at
    or exists(select 1 from pine_hot_cold_test.guesses g where g.round_id=p_round and g.correct) then
  return false;
 end if;
 return pine_hot_cold_test.reveal_round(p_round,p_chat,p_topic);
end $$;
revoke all on function pine_hot_cold_test.reveal_if_unsolved(text,bigint,bigint)
 from public,anon,authenticated,service_role;
grant execute on function pine_hot_cold_test.reveal_if_unsolved(text,bigint,bigint) to pine_teaser_worker;
commit;
