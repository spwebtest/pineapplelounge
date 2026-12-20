-- Candidate only: disposable PostgreSQL rehearsal before any hosted application.
-- No cron, bot credentials, real destinations or existing-schema changes.
begin;
create schema pine_daily_queue_test;
revoke all on schema pine_daily_queue_test from public,anon,authenticated,service_role;
grant usage on schema pine_daily_queue_test to pine_teaser_worker;
create table pine_daily_queue_test.rounds(
 round_id text primary key check(round_id ~ '^[a-z0-9-]{1,64}$'),
 revision integer not null check(revision>0),
 chat_id bigint not null check(chat_id<0),topic_id bigint not null check(topic_id>0),
 enabled boolean not null default false,approved boolean not null default false,
 starts bigint not null,ends bigint not null check(ends>starts and ends-starts<=86400000),
 start_body text not null check(length(start_body) between 1 and 4096),
 answer text not null check(length(answer) between 1 and 256),
 variants text[] not null default '{}' check(cardinality(variants)<=20 and array_position(variants,null) is null),
 hint_times bigint[] not null default '{}',hints text[] not null default '{}',
 check(cardinality(hint_times)=cardinality(hints) and cardinality(hints)<=10 and array_position(hint_times,null) is null and array_position(hints,null) is null),
 check(starts<all(hint_times) and ends>all(hint_times)),
 phase text not null default 'draft' check(phase in ('draft','starting','open','closed','revealed','cancelled')),
 released integer not null default 0 check(released>=0 and released<=cardinality(hints)),
 reveal_mode text not null default 'scheduled' check(reveal_mode in ('scheduled','host')),
 reveal_requested boolean not null default false,
 suspense boolean not null default true,
 held boolean not null default false,
 version bigint not null default 0
);
create table pine_daily_queue_test.actions(
 id text primary key,round_id text not null references pine_daily_queue_test.rounds(round_id),
 kind text not null check(kind ~ '^(start|hint-([1-9]|10)|notice|reveal)$'),
 body text not null check(length(body) between 1 and 4096),
 status text not null default 'queued' check(status in ('queued','inflight','sent','uncertain','expired')),
 claim uuid,lease bigint,
 check((status='inflight' and claim is not null and lease is not null) or (status<>'inflight' and claim is null and lease is null))
);
create unique index daily_one_pending on pine_daily_queue_test.actions(round_id) where status in ('queued','inflight');
create table pine_daily_queue_test.guesses(
 event_id text primary key check(event_id ~ '^telegram:[0-9]{1,16}$'),round_id text not null references pine_daily_queue_test.rounds(round_id),
 player_id bigint not null check(player_id between 1 and 9007199254740991),correct boolean not null
);
create index on pine_daily_queue_test.guesses(round_id,player_id);
alter table pine_daily_queue_test.rounds enable row level security;
alter table pine_daily_queue_test.actions enable row level security;
alter table pine_daily_queue_test.guesses enable row level security;
revoke all on all tables in schema pine_daily_queue_test from public,anon,authenticated,service_role,pine_teaser_worker;
create function pine_daily_queue_test.ms() returns bigint language sql volatile set search_path=pg_catalog as $$ select floor(extract(epoch from clock_timestamp())*1000)::bigint $$;
-- Called only inside the round's row lock.
create function pine_daily_queue_test.expire(p_round text,p_t bigint,p_end bigint) returns boolean
language plpgsql set search_path=pg_catalog as $$
begin
 -- A queued message has never been claimed, so it can safely expire.
 update pine_daily_queue_test.actions set status='expired' where round_id=p_round and status='queued' and ((kind<>'reveal' and p_t>=p_end) or p_t>=p_end+3600000);
 if exists(select 1 from pine_daily_queue_test.actions where round_id=p_round and kind='start' and status='expired') then
  update pine_daily_queue_test.rounds set phase='cancelled',version=version+1 where round_id=p_round and phase='starting';return true;
 end if;
 update pine_daily_queue_test.actions set status='uncertain',claim=null,lease=null where round_id=p_round and status='inflight'
 and ((status='inflight' and lease<=p_t) or (kind<>'reveal' and p_t>=p_end) or p_t>=p_end+3600000);
 if found then update pine_daily_queue_test.rounds set held=true,version=version+1 where round_id=p_round;return true;end if;
 return false;
end $$;
-- Derive each action from approved DB content and DB time; caller cannot inject body.
create function pine_daily_queue_test.tick(p_round text,p_chat bigint,p_topic bigint,p_revision integer) returns boolean
language plpgsql security definer set search_path=pg_catalog as $$
declare r pine_daily_queue_test.rounds%rowtype;t bigint;k text;b text;w bigint;
begin
 select * into r from pine_daily_queue_test.rounds where round_id=p_round and chat_id=p_chat and topic_id=p_topic and revision=p_revision for update;
 if not found or not r.enabled or not r.approved or r.held then return false;end if;
 t:=pine_daily_queue_test.ms();
 if pine_daily_queue_test.expire(p_round,t,r.ends) or exists(select 1 from pine_daily_queue_test.actions where round_id=p_round and status in ('queued','inflight')) then return false;end if;
 if r.phase='draft' and t>=r.starts and t<r.ends then k:='start';b:=r.start_body;
 elsif r.phase='open' and t>=r.ends then update pine_daily_queue_test.rounds set phase='closed',version=version+1 where round_id=p_round;return true;
 elsif r.phase='open' and r.suspense and exists(select 1 from pine_daily_queue_test.guesses where round_id=p_round and correct)
 and not exists(select 1 from pine_daily_queue_test.actions where round_id=p_round and kind='notice') then
  k:='notice';b:='👀 Someone has got it right! Keep guessing — the answer will be revealed when the round closes.';
 elsif r.phase='open' and r.released<cardinality(r.hints) and t>=r.hint_times[r.released+1] then k:='hint-'||(r.released+1);b:=r.hints[r.released+1];
 elsif r.phase='closed' and t>=r.ends and t<r.ends+3600000 and (r.reveal_mode='scheduled' or r.reveal_requested) then
  select count(distinct player_id) into w from pine_daily_queue_test.guesses where round_id=p_round and correct;
  k:='reveal';b:='🍍 Answer: '||r.answer||E'\nCorrect players: '||w;
 else return false;end if;
 insert into pine_daily_queue_test.actions(id,round_id,kind,body) values('public-teaser:'||p_round||':'||p_revision||':'||k,p_round,k,b) on conflict do nothing;
 if not found then return false;end if;
 update pine_daily_queue_test.rounds set phase=case when k='start' then 'starting' else phase end,version=version+1 where round_id=p_round;return true;
end $$;
create function pine_daily_queue_test.claim(p_round text,p_chat bigint,p_topic bigint,p_revision integer,p_claim uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare r pine_daily_queue_test.rounds%rowtype;a pine_daily_queue_test.actions%rowtype;t bigint;
begin
 select * into r from pine_daily_queue_test.rounds where round_id=p_round and chat_id=p_chat and topic_id=p_topic and revision=p_revision for update;
 if not found or not r.enabled or not r.approved or r.held or p_claim is null then return null;end if;
 t:=pine_daily_queue_test.ms();if pine_daily_queue_test.expire(p_round,t,r.ends) then return null;end if;
 update pine_daily_queue_test.actions set status='inflight',claim=p_claim,lease=t+30000 where round_id=p_round and status='queued' returning * into a;
 if not found then return null;end if;
 return jsonb_build_object('id',a.id,'kind',a.kind,'body',a.body);
end $$;
create function pine_daily_queue_test.ready(p_round text,p_chat bigint,p_topic bigint,p_revision integer,p_id text,p_claim uuid) returns boolean
language sql security definer set search_path=pg_catalog as $$
 select exists(select 1 from pine_daily_queue_test.rounds r join pine_daily_queue_test.actions a using(round_id)
 where r.round_id=p_round and r.chat_id=p_chat and r.topic_id=p_topic and r.revision=p_revision and r.enabled and r.approved and not r.held
 and a.id=p_id and a.status='inflight' and a.claim=p_claim and a.lease>pine_daily_queue_test.ms()
 and ((a.kind='reveal' and r.phase='closed' and pine_daily_queue_test.ms()<r.ends+3600000) or (a.kind<>'reveal' and pine_daily_queue_test.ms()<r.ends)))
$$;
create function pine_daily_queue_test.finish(p_round text,p_chat bigint,p_topic bigint,p_revision integer,p_id text,p_claim uuid,p_outcome text) returns boolean
language plpgsql security definer set search_path=pg_catalog as $$
declare r pine_daily_queue_test.rounds%rowtype;a pine_daily_queue_test.actions%rowtype;t bigint;
begin
 select * into r from pine_daily_queue_test.rounds where round_id=p_round and chat_id=p_chat and topic_id=p_topic and revision=p_revision for update;
 if not found or not r.enabled or not r.approved or r.held or p_outcome is null or p_outcome not in ('sent','uncertain') then return false;end if;
 t:=pine_daily_queue_test.ms();if pine_daily_queue_test.expire(p_round,t,r.ends) then return false;end if;
 update pine_daily_queue_test.actions set status=p_outcome,claim=null,lease=null where round_id=p_round and id=p_id and status='inflight' and claim=p_claim returning * into a;
 if not found then return false;end if;
 update pine_daily_queue_test.rounds set held=p_outcome='uncertain',
 phase=case when p_outcome='sent' and a.kind='start' then 'open' when p_outcome='sent' and a.kind='reveal' then 'revealed' else phase end,
 released=released+case when p_outcome='sent' and a.kind like 'hint-%' then 1 else 0 end,version=version+1 where round_id=p_round;return true;
end $$;
-- Caller MUST independently verify webhook and current test-topic membership.
create function pine_daily_queue_test.accept_guess(p_round text,p_chat bigint,p_topic bigint,p_revision integer,p_event text,p_player bigint,p_guess text) returns boolean
language plpgsql security definer set search_path=pg_catalog as $$
declare r pine_daily_queue_test.rounds%rowtype;t bigint;
begin
 if p_event is null or p_event !~ '^telegram:[0-9]{1,16}$' or p_player is null or p_player not between 1 and 9007199254740991 or p_guess is null or length(p_guess) not between 1 and 256 then return false;end if;
 select * into r from pine_daily_queue_test.rounds where round_id=p_round and chat_id=p_chat and topic_id=p_topic and revision=p_revision for update;
 if not found or not r.enabled or not r.approved or r.held or r.phase<>'open' then return false;end if;
 t:=pine_daily_queue_test.ms();if t<r.starts or t>=r.ends then return false;end if;
 if (select count(*) from pine_daily_queue_test.guesses where round_id=p_round and player_id=p_player)>=30 then return false;end if;
 if not exists(select 1 from pine_daily_queue_test.guesses where round_id=p_round and player_id=p_player) and (select count(distinct player_id) from pine_daily_queue_test.guesses where round_id=p_round)>=500 then return false;end if;
 insert into pine_daily_queue_test.guesses values(p_event,p_round,p_player,p_guess=r.answer or p_guess=any(r.variants)) on conflict do nothing;return found;
end $$;
-- Owner/operator only rehearsal hook. Future host service must independently authenticate
-- the host and confirm exact topic; this is deliberately not executable by the worker.
create function pine_daily_queue_test.request_reveal(p_round text,p_chat bigint,p_topic bigint,p_revision integer) returns boolean
language plpgsql security definer set search_path=pg_catalog as $$
begin
 update pine_daily_queue_test.rounds set reveal_requested=true,version=version+1
 where round_id=p_round and chat_id=p_chat and topic_id=p_topic and revision=p_revision
 and enabled and approved and not held and phase='closed' and reveal_mode='host' and not reveal_requested
 and pine_daily_queue_test.ms()>=ends and pine_daily_queue_test.ms()<ends+3600000;
 return found;
end $$;
revoke all on all functions in schema pine_daily_queue_test from public,anon,authenticated,service_role,pine_teaser_worker;
grant execute on function pine_daily_queue_test.tick(text,bigint,bigint,integer),pine_daily_queue_test.claim(text,bigint,bigint,integer,uuid),pine_daily_queue_test.ready(text,bigint,bigint,integer,text,uuid),pine_daily_queue_test.finish(text,bigint,bigint,integer,text,uuid,text),pine_daily_queue_test.accept_guess(text,bigint,bigint,integer,text,bigint,text) to pine_teaser_worker;
commit;
