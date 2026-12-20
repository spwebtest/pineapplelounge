-- Apply after pine-lock-bank.sql, only in Pineapple Games Test.
-- A one-use ticket moves a private draft between the owner's two screens.
-- The temporary content can be lost safely on a database restart.
begin;
create unlogged table pine_lock_bank_test.manual_transfers (
 ticket uuid primary key default gen_random_uuid(),
 card_id text not null references pine_lock_bank_test.cards(id) on delete cascade,
 game text not null,
 difficulty text not null check(difficulty in ('easy','medium','hard','expert','nightmare')),
 clues text[] not null check(cardinality(clues)=6),
 answer text not null check(length(answer) between 1 and 120),
 expires_at timestamptz not null default (clock_timestamp()+interval '10 minutes')
);
create index manual_transfers_expiry on pine_lock_bank_test.manual_transfers(expires_at);
create index manual_transfers_card on pine_lock_bank_test.manual_transfers(card_id);

-- A play stores only the card reference and date, never a clue or answer.
create table pine_lock_bank_test.manual_history (
 card_id text primary key references pine_lock_bank_test.cards(id) on delete cascade,
 first_played_at timestamptz not null default clock_timestamp()
);
alter table pine_lock_bank_test.manual_transfers enable row level security;
alter table pine_lock_bank_test.manual_history enable row level security;
revoke all on table pine_lock_bank_test.manual_transfers, pine_lock_bank_test.manual_history
 from public, anon, authenticated, service_role, pine_teaser_worker, pine_lock_owner_login;

create function pine_lock_bank_test.manual_prepare(
 p_id text, p_game text, p_difficulty text, p_clues text[], p_answer text
) returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare result uuid;
begin
 if not exists(select from pine_lock_bank_test.cards where id=p_id and game=p_game)
  or p_difficulty is null or p_difficulty not in ('easy','medium','hard','expert','nightmare')
  or p_answer is null or length(p_answer) not between 1 and 120 or p_answer !~ '[^[:space:]]'
  or p_clues is null or cardinality(p_clues)<>6 or array_ndims(p_clues)<>1 or array_lower(p_clues,1)<>1
  or exists(select from unnest(p_clues) x where x is null or length(x)>300 or x !~ '[^[:space:]]')
  or (select count(distinct lower(btrim(regexp_replace(x,'[[:space:]]+',' ','g')))) from unnest(p_clues) x)<>6
  then raise exception 'Invalid manual round' using errcode='22023'; end if;
 delete from pine_lock_bank_test.manual_transfers where expires_at<=clock_timestamp();
 insert into pine_lock_bank_test.manual_transfers(card_id,game,difficulty,clues,answer)
  values (p_id,p_game,p_difficulty,p_clues,p_answer) returning ticket into result;
 return result;
end $$;

-- DELETE RETURNING makes redemption atomic, including competing requests.
create function pine_lock_bank_test.manual_take(p_ticket uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare result jsonb;
begin
 delete from pine_lock_bank_test.manual_transfers where expires_at<=clock_timestamp();
 delete from pine_lock_bank_test.manual_transfers t using pine_lock_bank_test.cards c
  where t.ticket=p_ticket and t.expires_at>clock_timestamp() and t.card_id=c.id and t.game=c.game
  returning jsonb_build_object('id',t.card_id,'game',t.game,'difficulty',t.difficulty,
    'clues',t.clues,'answer',t.answer) into result;
 return result;
end $$;

-- The host calls this on first reveal. Loading a draft never marks it used.
create function pine_lock_bank_test.manual_played(p_id text,p_game text) returns boolean
language plpgsql security definer set search_path=pg_catalog as $$
begin
 if not exists(select from pine_lock_bank_test.cards where id=p_id and game=p_game)
  then return false; end if;
 insert into pine_lock_bank_test.manual_history(card_id) values(p_id) on conflict(card_id) do nothing;
 return true;
end $$;

-- Keep the existing booking and accepted-spelling rules, including cancellation.
create or replace function pine_lock_bank_test.catalogue() returns jsonb
language sql stable security definer set search_path=pg_catalog as $$
 select jsonb_build_object(
  'preferences',jsonb_build_object('revision',d.revision,'difficulty',d.difficulty,'indirect',d.indirect,'byGame',d.by_game),
  'items', coalesce((
   select jsonb_agg(jsonb_build_object('id',c.id,'game',c.game,'answer',c.answer,
    'used',exists(select from pine_lock_bank_test.manual_history h where h.card_id=c.id)
      or exists(select from pine_lock_in_test.rounds r
      where r.enabled and r.game=c.game and r.chat_id=-1003721235759 and r.topic_id=806
       and (lower(c.answer)=any(r.variants) or lower(r.answer)=any(array(select lower(s) from unnest(c.aliases) s)))))
     order by lower(c.answer),c.id)
   from pine_lock_bank_test.cards c),'[]'::jsonb))
 from pine_lock_bank_test.defaults d where d.owner_slot
$$;
revoke all on function pine_lock_bank_test.manual_prepare(text,text,text,text[],text),
 pine_lock_bank_test.manual_take(uuid),pine_lock_bank_test.manual_played(text,text)
 from public, anon, authenticated, service_role, pine_teaser_worker;
grant execute on function pine_lock_bank_test.manual_prepare(text,text,text,text[],text),
 pine_lock_bank_test.manual_take(uuid),pine_lock_bank_test.manual_played(text,text) to pine_lock_owner_login;
commit;
