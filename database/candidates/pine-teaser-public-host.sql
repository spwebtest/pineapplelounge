-- Separate host lifecycle for the bounded public-topic staging test.
begin;
create function pine_public_topic_test.start_round(p_round text,p_chat bigint,p_topic bigint) returns boolean
language plpgsql security definer set search_path=pg_catalog as $$
begin
 update pine_public_topic_test.rounds set phase='open'
 where round_id=p_round and chat_id=p_chat and topic_id=p_topic and phase='draft'
 and opens_at<=floor(extract(epoch from clock_timestamp())*1000)::bigint
 and closes_at>floor(extract(epoch from clock_timestamp())*1000)::bigint;
 return found;
end $$;
create function pine_public_topic_test.abort_start(p_round text,p_chat bigint,p_topic bigint) returns boolean
language plpgsql security definer set search_path=pg_catalog as $$
begin
 update pine_public_topic_test.rounds set phase='closed'
 where round_id=p_round and chat_id=p_chat and topic_id=p_topic and phase='open';
 return found;
end $$;
create function pine_public_topic_test.reveal_round(p_round text,p_chat bigint,p_topic bigint) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare r pine_public_topic_test.rounds%rowtype; winners bigint;
begin
 update pine_public_topic_test.rounds set phase='revealed'
 where round_id=p_round and chat_id=p_chat and topic_id=p_topic and phase='open'
 returning * into r;
 if not found then return null; end if;
 select count(distinct player_id) into winners from pine_public_topic_test.guesses where round_id=p_round and correct;
 return jsonb_build_object('answer',r.answer,'winnerCount',winners);
end $$;
revoke all on function pine_public_topic_test.start_round(text,bigint,bigint),pine_public_topic_test.abort_start(text,bigint,bigint),pine_public_topic_test.reveal_round(text,bigint,bigint) from public,anon,authenticated,service_role;
grant execute on function pine_public_topic_test.start_round(text,bigint,bigint),pine_public_topic_test.abort_start(text,bigint,bigint),pine_public_topic_test.reveal_round(text,bigint,bigint) to pine_teaser_worker;
commit;
