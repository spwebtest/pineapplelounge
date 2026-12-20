-- Isolated staging candidate: no cron, no live destination, disabled by default.
begin;
create schema pine_hot_cold_test;
revoke all on schema pine_hot_cold_test from public,anon,authenticated,service_role;
grant usage on schema pine_hot_cold_test to pine_teaser_worker;
create table pine_hot_cold_test.rounds(
 round_id text primary key check(round_id ~ '^[a-z0-9-]{1,64}$'),
 chat_id bigint not null check(chat_id<0), topic_id bigint not null check(topic_id>0),
 region text not null check(length(region) between 1 and 80),
 target_id text not null check(target_id ~ '^[a-z0-9-]{1,64}$'),
 opens_at bigint not null, closes_at bigint not null check(closes_at>opens_at),
 enabled boolean not null default false,
 phase text not null default 'draft' check(phase in ('draft','starting','open','closed','revealed'))
);
create table pine_hot_cold_test.places(
 round_id text not null references pine_hot_cold_test.rounds on delete cascade,
 place_id text not null check(place_id ~ '^[a-z0-9-]{1,64}$'),
 label text not null check(length(label) between 1 and 120),
 lat double precision not null check(lat between -90 and 90),
 lon double precision not null check(lon between -180 and 180),
 primary key(round_id,place_id)
);
alter table pine_hot_cold_test.rounds add constraint target_exists foreign key(round_id,target_id) references pine_hot_cold_test.places(round_id,place_id) deferrable initially deferred;
create table pine_hot_cold_test.aliases(
 round_id text not null, alias text not null check(length(alias) between 1 and 120),place_id text not null,
 primary key(round_id,alias),
 foreign key(round_id,place_id) references pine_hot_cold_test.places on delete cascade
);
create table pine_hot_cold_test.guesses(
 event_id text primary key check(event_id ~ '^telegram:[0-9]{1,16}$'),
 round_id text not null,place_id text not null,player_id bigint not null check(player_id between 1 and 9007199254740991),
 correct boolean not null,km integer not null check(km between 0 and 20020),accepted_at bigint not null,
 unique(round_id,place_id),
 foreign key(round_id,place_id) references pine_hot_cold_test.places on delete cascade
);
create index on pine_hot_cold_test.guesses(round_id,player_id);
create table pine_hot_cold_test.outbox(
 seq bigint generated always as identity primary key,round_id text not null references pine_hot_cold_test.rounds on delete cascade,
 kind text not null check(kind in ('start','feedback','reveal')),
 event_key text not null,body text not null check(length(body) between 1 and 1000),
 state text not null default 'queued' check(state in ('queued','inflight','sent','uncertain')),
 claim uuid,lease_until bigint,unique(round_id,event_key),
 check((state='inflight' and claim is not null and lease_until is not null) or (state<>'inflight' and claim is null and lease_until is null))
);
create index on pine_hot_cold_test.outbox(round_id,seq);
alter table pine_hot_cold_test.rounds enable row level security;
alter table pine_hot_cold_test.places enable row level security;
alter table pine_hot_cold_test.aliases enable row level security;
alter table pine_hot_cold_test.guesses enable row level security;
alter table pine_hot_cold_test.outbox enable row level security;
revoke all on all tables in schema pine_hot_cold_test from public,pine_teaser_worker,anon,authenticated,service_role;
revoke all on all sequences in schema pine_hot_cold_test from public,pine_teaser_worker,anon,authenticated,service_role;

create function pine_hot_cold_test.start_round(p_round text,p_chat bigint,p_topic bigint) returns boolean
language plpgsql security definer set search_path=pg_catalog as $$
declare r pine_hot_cold_test.rounds%rowtype;t bigint;
begin
 select * into r from pine_hot_cold_test.rounds where round_id=p_round and chat_id=p_chat and topic_id=p_topic for update;
 if not found then return false;end if;
 t:=floor(extract(epoch from clock_timestamp())*1000)::bigint;
 if not r.enabled or r.phase<>'draft' or t<r.opens_at or t>=r.closes_at or (select count(*) from pine_hot_cold_test.places where round_id=p_round) not between 2 and 200 then return false;end if;
 update pine_hot_cold_test.rounds set phase='starting' where round_id=p_round;
 insert into pine_hot_cold_test.outbox(round_id,kind,event_key,body) values(p_round,'start','start','🍍 WHERE’S SCOTTY? — HOT OR COLD'||chr(10)||chr(10)||'Search area: '||r.region||chr(10)||'Guess a place here. The closer you get, the hotter it gets!');
 return true;
end $$;
create function pine_hot_cold_test.accept_guess(p_round text,p_chat bigint,p_topic bigint,p_event text,p_player bigint,p_guess text) returns boolean
language plpgsql security definer set search_path=pg_catalog as $$
declare r pine_hot_cold_test.rounds%rowtype;place pine_hot_cold_test.places%rowtype;target pine_hot_cold_test.places%rowtype;t bigint;d double precision;good boolean;heat text;
begin
 if p_event is null or p_event !~ '^telegram:[0-9]{1,16}$' or p_player is null or p_player not between 1 and 9007199254740991 or p_guess is null or length(p_guess) not between 1 and 120 then return false;end if;
 select * into r from pine_hot_cold_test.rounds where round_id=p_round and chat_id=p_chat and topic_id=p_topic for update;
 if not found then return false;end if;
 t:=floor(extract(epoch from clock_timestamp())*1000)::bigint;
 if not r.enabled or r.phase<>'open' or t<r.opens_at or t>=r.closes_at then return false;end if;
 select p.* into place from pine_hot_cold_test.aliases a join pine_hot_cold_test.places p using(round_id,place_id) where a.round_id=p_round and a.alias=p_guess;
 if not found then return false;end if;
 if (select count(*) from pine_hot_cold_test.guesses where round_id=p_round and player_id=p_player)>=30 or (not exists(select 1 from pine_hot_cold_test.guesses where round_id=p_round and player_id=p_player) and (select count(distinct player_id) from pine_hot_cold_test.guesses where round_id=p_round)>=100) then return false;end if;
 select * into target from pine_hot_cold_test.places where round_id=p_round and place_id=r.target_id;
 d:=12742*asin(least(1::double precision,sqrt(greatest(0::double precision,power(sin(radians(place.lat-target.lat)/2),2)+cos(radians(place.lat))*cos(radians(target.lat))*power(sin(radians(place.lon-target.lon)/2),2)))));
 good:=place.place_id=r.target_id or d<0.1;
 heat:=case when d<100 then '🔥🔥🔥 BOILING' when d<250 then '🔥🔥 VERY HOT' when d<500 then '🔥 HOT' when d<1000 then '🌡️ WARM' when d<=2000 then '❄️ COLD' else '🥶 FREEZING' end;
 insert into pine_hot_cold_test.guesses(event_id,round_id,place_id,player_id,correct,km,accepted_at) values(p_event,p_round,place.place_id,p_player,good,round(d)::integer,t) on conflict do nothing;
 if not found then return false;end if;
 insert into pine_hot_cold_test.outbox(round_id,kind,event_key,body) values(p_round,'feedback',p_event,case when good then '🎉 FOUND! Someone has found Scotty in '||place.label||'!' else place.label||': '||heat||' — '||round(d)::integer||' km away.' end);
 if good then update pine_hot_cold_test.rounds set phase='closed' where round_id=p_round;end if;
 return true;
end $$;

create function pine_hot_cold_test.reveal_round(p_round text,p_chat bigint,p_topic bigint) returns boolean
language plpgsql security definer set search_path=pg_catalog as $$
declare r pine_hot_cold_test.rounds%rowtype;label text;t bigint;
begin
 select * into r from pine_hot_cold_test.rounds where round_id=p_round and chat_id=p_chat and topic_id=p_topic for update;
 if not found then return false;end if;
 t:=floor(extract(epoch from clock_timestamp())*1000)::bigint;
 if not r.enabled or r.phase not in ('open','closed') or t>=r.closes_at then return false;end if;
 select p.label into label from pine_hot_cold_test.places p where p.round_id=p_round and p.place_id=r.target_id;
 update pine_hot_cold_test.rounds set phase='revealed' where round_id=p_round;
 insert into pine_hot_cold_test.outbox(round_id,kind,event_key,body) values(p_round,'reveal','reveal','🍍 SCOTTY WAS IN: '||label);
 return true;
end $$;

create function pine_hot_cold_test.claim_next(p_round text,p_chat bigint,p_topic bigint,p_claim uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare r pine_hot_cold_test.rounds%rowtype; o pine_hot_cold_test.outbox%rowtype;t bigint;
begin
 if p_claim is null then return null;end if;
 select * into r from pine_hot_cold_test.rounds where round_id=p_round and chat_id=p_chat and topic_id=p_topic for update;
 if not found then return null;end if;
 t:=floor(extract(epoch from clock_timestamp())*1000)::bigint;
 if not r.enabled or t>=r.closes_at then return null;end if;
 update pine_hot_cold_test.outbox set state='uncertain',claim=null,lease_until=null where round_id=p_round and state='inflight' and lease_until<=t;
 if exists(select 1 from pine_hot_cold_test.outbox where round_id=p_round and kind='start' and state='uncertain') then
  update pine_hot_cold_test.rounds set phase='closed' where round_id=p_round and phase='starting';
  return null;
 end if;
 if exists(select 1 from pine_hot_cold_test.outbox where round_id=p_round and state='inflight') then return null;end if;
 select * into o from pine_hot_cold_test.outbox where round_id=p_round and state='queued' order by seq limit 1;
 if not found then return null;end if;
 update pine_hot_cold_test.outbox set state='inflight',claim=p_claim,lease_until=t+30000 where seq=o.seq;
 return jsonb_build_object('seq',o.seq,'kind',o.kind,'body',o.body);
end $$;
create function pine_hot_cold_test.ready_send(p_round text,p_chat bigint,p_topic bigint,p_seq bigint,p_claim uuid) returns boolean
language sql security definer set search_path=pg_catalog as $$
 select exists(select 1 from pine_hot_cold_test.outbox o join pine_hot_cold_test.rounds r using(round_id)
 where r.round_id=p_round and r.chat_id=p_chat and r.topic_id=p_topic and r.enabled and r.closes_at>floor(extract(epoch from clock_timestamp())*1000)::bigint
 and o.seq=p_seq and o.state='inflight' and o.claim=p_claim and o.lease_until>floor(extract(epoch from clock_timestamp())*1000)::bigint)
$$;
create function pine_hot_cold_test.finish_send(p_round text,p_chat bigint,p_topic bigint,p_seq bigint,p_claim uuid,p_outcome text) returns boolean
language plpgsql security definer set search_path=pg_catalog as $$
declare r pine_hot_cold_test.rounds%rowtype;o pine_hot_cold_test.outbox%rowtype;t bigint;outcome text;
begin
 if p_outcome is null or p_outcome not in ('sent','uncertain') then return false;end if;
 select * into r from pine_hot_cold_test.rounds where round_id=p_round and chat_id=p_chat and topic_id=p_topic for update;
 if not found then return false;end if;
 t:=floor(extract(epoch from clock_timestamp())*1000)::bigint;
 select * into o from pine_hot_cold_test.outbox where round_id=p_round and seq=p_seq and state='inflight' and claim=p_claim;
 if not found then return false;end if;
 outcome:=case when o.lease_until>t and r.enabled and r.closes_at>t then p_outcome else 'uncertain' end;
 update pine_hot_cold_test.outbox set state=outcome,claim=null,lease_until=null where seq=p_seq;
 if o.kind='start' then update pine_hot_cold_test.rounds set phase=case when outcome='sent' then 'open' else 'closed' end where round_id=p_round and phase='starting';end if;
 return true;
end $$;
revoke all on all functions in schema pine_hot_cold_test from public,anon,authenticated,service_role;
grant execute on function pine_hot_cold_test.start_round(text,bigint,bigint),pine_hot_cold_test.accept_guess(text,bigint,bigint,text,bigint,text),pine_hot_cold_test.reveal_round(text,bigint,bigint),pine_hot_cold_test.claim_next(text,bigint,bigint,uuid),pine_hot_cold_test.ready_send(text,bigint,bigint,bigint,uuid),pine_hot_cold_test.finish_send(text,bigint,bigint,bigint,uuid,text) to pine_teaser_worker;
commit;
