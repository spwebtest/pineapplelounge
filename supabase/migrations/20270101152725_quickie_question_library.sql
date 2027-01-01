-- Apply on the WEBSITE project. Pass the private q01–q32 alternate-answer map
-- in the same transaction as pineapple.quickie_seed_v1. It must match the
-- original server-only Quickie decks. Never check the answer map into Git.
create table pine_bot_hub.quickie_questions (
  id text primary key default ('q-'||pg_catalog.gen_random_uuid()::text),
  revision integer not null default 1 check(revision>0),
  question text not null check(char_length(question) between 1 and 480),
  answer text not null check(char_length(answer) between 1 and 128),
  variants jsonb not null default '[]'::jsonb check(jsonb_typeof(variants)='array' and jsonb_array_length(variants)<=20),
  hint text not null default '' check(char_length(hint)<=1000),
  difficulty text not null default 'medium' check(difficulty in ('easy','medium','hard')),
  category text not null check(char_length(category) between 1 and 60),
  engines jsonb not null default '[]'::jsonb check(jsonb_typeof(engines)='array' and jsonb_array_length(engines)<=12),
  stage text not null default 'draft' check(stage in ('draft','approved','archived')),
  used boolean not null default false,
  last_used timestamptz,
  created timestamptz not null default clock_timestamp()
);
alter table pine_bot_hub.quickie_questions enable row level security;
revoke all on table pine_bot_hub.quickie_questions from public,anon,authenticated,service_role;

create function pine_bot_hub.quickie_question_key(q text)
returns text language sql immutable strict set search_path='' as $f$
  select btrim(regexp_replace(lower(pg_catalog.normalize(q,'NFKC')),'[[:space:]]+',' ','g'))
$f$;
revoke all on function pine_bot_hub.quickie_question_key(text) from public,anon,authenticated,service_role;
create unique index quickie_questions_unique on pine_bot_hub.quickie_questions(pine_bot_hub.quickie_question_key(question));

do $seed$
declare source jsonb; alt jsonb; previous text[];
begin
 select last_cards into strict previous from pine_bot_hub.quickie where id for update;
 select cards into strict source from pine_bot_hub.quickie_bank where id for update;
 alt:=nullif(current_setting('pineapple.quickie_seed_v1',true),'')::jsonb;
 if md5(source::text)<>'e89cbc6e0b7b587f58b286314e4198b3' or jsonb_typeof(alt) is distinct from 'object'
 or (select count(*) from jsonb_object_keys(alt))<>32
 then raise exception 'Review the original Quickie deck and provide the private answer map'; end if;
 insert into pine_bot_hub.quickie_questions(id,category,question,answer,variants,stage,used)
 select k, v->>0, v->>1, v->>2, alt->k, 'approved',coalesce(k=any(previous),false)
 from jsonb_array_elements(source) with ordinality a(v,n)
 cross join lateral (select 'q'||lpad(n::text,2,'0') as k) x;
 if (select count(*) from pine_bot_hub.quickie_questions)<>32 then raise exception 'Quickie seed mismatch';end if;
end $seed$;

-- The cards array is the existing owner-only, manual copy picker. Keep its
-- original three-column shape. New cards are appended and order is stable.
create function pine_bot_hub.quickie_library_result() returns jsonb
language sql stable set search_path='' as $f$
 select jsonb_build_object('ok',true,'rows',coalesce(jsonb_agg(jsonb_build_object(
  'id',b.id,'revision',b.revision,'question',b.question,'answer',b.answer,
  'variants',b.variants,'hint',b.hint,'difficulty',b.difficulty,'category',b.category,
  'engines',b.engines,'stage',b.stage,
  'usage',case when b.id=q.card then 'scheduled' when b.used then 'used' else 'unused' end,
  'day',case when b.id=q.card then (coalesce(to_timestamp(q.starts),q.due) at time zone 'Europe/London')::date
   else (b.last_used at time zone 'Europe/London')::date end
 ) order by b.created,b.id),'[]'::jsonb))
 from pine_bot_hub.quickie_questions b cross join pine_bot_hub.quickie q where q.id
$f$;
revoke all on function pine_bot_hub.quickie_library_result() from public,anon,authenticated,service_role;

-- Serialize with the real clock, protect the open card, and roll back the
-- full batch on the first conflict. No schedule edits or sends occur here.
create function pine_bot_hub.quickie_library_control(p jsonb) returns jsonb
language plpgsql set search_path='' as $f$
declare
 bad constant jsonb:='{"ok":false,"error":"invalid"}';
 x jsonb; k text; b pine_bot_hub.quickie_questions%rowtype; input_id text;
 pos integer:=0; encountered text[]:='{}'; active_id text; failure text:='invalid';
 saved_category text; saved_question text; saved_answer text; saved_hint text;
begin
 if p='{"action":"list"}'::jsonb then return pine_bot_hub.quickie_library_result();end if;
 if jsonb_typeof(p) is distinct from 'object' or p->>'action' is distinct from 'save'
    or p-array['action','rows']<>'{}'::jsonb or jsonb_typeof(p->'rows') is distinct from 'array'
 then return bad;end if;
 if jsonb_array_length(p->'rows') not between 1 and 100 then
  return '{"ok":false,"error":"limit"}'::jsonb;
 end if;
 select card into strict active_id from pine_bot_hub.quickie where id for update;
 for x in select value from jsonb_array_elements(p->'rows') loop
  pos:=pos+1;
  if jsonb_typeof(x) is distinct from 'object' or
   x-array['id','revision','question','answer','variants','hint','difficulty','category','engines','stage']<>'{}'::jsonb
  then raise exception 'invalid row';end if;
  foreach k in array array['id','question','answer','hint','difficulty','category','stage'] loop
    if jsonb_typeof(x->k) is distinct from 'string' then raise exception 'invalid field';end if;
  end loop;
  input_id:=x->>'id';
  if jsonb_typeof(x->'revision') is distinct from 'number' or (x->>'revision')!~'^[0-9]{1,9}$'
     or jsonb_typeof(x->'variants') is distinct from 'array' or jsonb_typeof(x->'engines') is distinct from 'array'
     or (input_id='')<>((x->>'revision')::int=0)
     or (input_id<>'' and input_id=any(encountered))
  then raise exception 'invalid row';end if;
  saved_question:=btrim(x->>'question');saved_answer:=btrim(x->>'answer');
  saved_category:=btrim(x->>'category');saved_hint:=btrim(x->>'hint');
  if saved_question!~'[^[:space:]]' or saved_answer!~'[^[:space:]]' or saved_category!~'[^[:space:]]'
     or saved_category~'[[:cntrl:]]' or saved_answer~'[[:cntrl:]]' or saved_answer~'^/'
     or saved_answer!~'[^[:space:]"''“”‘’!?,.…]' or length(saved_answer)>128
     or length(saved_question)>480 or length(saved_hint)>1000 or length(saved_category)>60
     or x->>'difficulty' not in ('easy','medium','hard') or x->>'stage' not in ('draft','approved','archived')
     or jsonb_array_length(x->'variants')>20 or jsonb_array_length(x->'engines')>12
     or exists(select from jsonb_array_elements(x->'variants') a(v) where jsonb_typeof(v)<>'string'
      or char_length(v#>>'{}') not between 1 and 128 or (v#>>'{}')~'[[:cntrl:]]'
      or (v#>>'{}')!~'[^[:space:]"''“”‘’!?,.…]' or btrim(v#>>'{}')~'^/')
     or exists(select from jsonb_array_elements(x->'engines') a(v) where jsonb_typeof(v)<>'string'
      or (v#>>'{}')!~'^[a-zA-Z0-9_.:-]{1,96}$')
     or (select count(distinct v) from jsonb_array_elements_text(x->'engines') a(v))<>jsonb_array_length(x->'engines')
  then raise exception 'invalid content';end if;
  if input_id='' then
   insert into pine_bot_hub.quickie_questions(question,answer,variants,hint,difficulty,category,engines,stage)
   values(saved_question,saved_answer,x->'variants',saved_hint,x->>'difficulty',saved_category,x->'engines',x->>'stage');
  else
   encountered:=array_append(encountered,input_id);
   select * into b from pine_bot_hub.quickie_questions where id=input_id for update;
   if not found or b.revision<>(x->>'revision')::integer then
     failure:='conflict';raise exception 'stale';
   end if;
   if ((b.used or b.id=active_id) and (b.question<>saved_question or b.answer<>saved_answer or b.variants<>x->'variants'))
      or (b.id=active_id and (b.category<>saved_category or b.stage<>x->>'stage')) then
     failure:='locked';raise exception 'in use';
   end if;
   update pine_bot_hub.quickie_questions set
      question=saved_question, answer=saved_answer, variants=x->'variants',hint=saved_hint,
      difficulty=x->>'difficulty', category=saved_category,engines=x->'engines',stage=x->>'stage',revision=revision+1
   where id=input_id;
  end if;
 end loop;
 if (select count(*) from pine_bot_hub.quickie_questions where stage='approved')<2 then
  failure:='limit';raise exception 'Keep at least two approved Quickies';end if;
 update pine_bot_hub.quickie_bank set cards=(
  select jsonb_agg(jsonb_build_array(category,question,answer) order by created,id)
  from pine_bot_hub.quickie_questions where stage='approved'
 ) where id;
 if not found then raise exception 'Quickie deck unavailable'; end if;
 return pine_bot_hub.quickie_library_result();
exception
 when unique_violation then return jsonb_build_object('ok',false,'error','duplicate','row',pos);
 when raise_exception or data_exception or check_violation or not_null_violation then
  return jsonb_build_object('ok',false,'error',failure,'row',pos);
end $f$;
revoke all on function pine_bot_hub.quickie_library_control(jsonb) from public,anon,authenticated,service_role;
create function pine_bot_hub.question_bank_owner(p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $f$
begin
 if pine_bot_hub.can_manage_commands() is not true then raise insufficient_privilege;end if;
 return pine_bot_hub.quickie_library_control(p);
end $f$;
create function public.pine_question_bank_v1(p jsonb) returns jsonb
language sql security invoker set search_path='' as $f$ select pine_bot_hub.question_bank_owner(p) $f$;
revoke all on function pine_bot_hub.question_bank_owner(jsonb),public.pine_question_bank_v1(jsonb) from public,anon,authenticated,service_role;
grant execute on function pine_bot_hub.question_bank_owner(jsonb),public.pine_question_bank_v1(jsonb) to authenticated;

-- Service-only answer lookup. Do not expose answers in public game history,
-- or send aliases or hints to the Telegram topic.
create function pine_bot_hub.quickie_content(k text) returns jsonb
language sql stable set search_path='' as $f$
 select jsonb_build_object('id',id,'type',category,'prompt',question,'answer',answer,'aliases',variants)
 from pine_bot_hub.quickie_questions where id=k and stage='approved'
$f$;
revoke all on function pine_bot_hub.quickie_content(text) from public,anon,authenticated,service_role;

do $guard$
begin
 if (select md5(prosrc) from pg_proc where oid='pine_bot_hub.quick_worker(text,jsonb)'::regprocedure)
   is distinct from 'be25551de81538c32b512fb7587a0689' then
    raise exception 'Review current Quickie worker before changing the draw';
 end if;
end $guard$;
CREATE OR REPLACE FUNCTION pine_bot_hub.quick_worker(op text, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare q pine_bot_hub.quickie; prefs jsonb; selected text; mid bigint; stamp bigint; current_s bigint:=floor(extract(epoch from clock_timestamp())); key uuid;
begin
 if auth.role() is distinct from 'service_role' then raise insufficient_privilege; end if;
 if op='active' then
   if exists(select from pine_bot_hub.quickie where id and phase='opening' and mode<>'off') then
     return (select jsonb_build_object('pending',true,'card',card,'content',pine_bot_hub.quickie_content(card)) from pine_bot_hub.quickie where id);
   end if;
   select * into q from pine_bot_hub.quickie where id and phase='open' and mode<>'off';
   if not found or current_s>=q.starts+65 then return '{}'::jsonb; end if;
   return jsonb_build_object('replyOnly',q.reply_only,'start',q.starts,'opening',q.opening,'card',q.card,'content',pine_bot_hub.quickie_content(q.card));
 end if;
 select * into q from pine_bot_hub.quickie where id for update;
 if q.mode='off' then return '{}'::jsonb; end if;
 if op='correct' then
   mid:=(p->>'message')::bigint; stamp:=(p->>'date')::bigint;
   if q.phase='open' and q.opening=(p->>'opening')::bigint and q.card=p->>'card' and mid>q.opening and (not q.reply_only or (p->>'replyTo')::bigint=q.opening)
     and stamp>=q.starts and stamp<q.starts+60 and stamp<=current_s+1 and current_s<q.starts+65 then
     update pine_bot_hub.quickie set winner=least(winner,mid) where id;
   end if;
   return '{}'::jsonb;
 end if;
 if op='claim' then
   if q.nonce is null or q.nonce::text is distinct from p->>'ticket' or q.woke<now()-interval '25 seconds'
     or q.phase not in ('scheduled','open') or q.due>now() then return '{}'::jsonb; end if;
   key:=gen_random_uuid();
   if q.phase='scheduled' then
     -- Prefer fresh cards. If all remaining approved cards are among the
     -- last sixteen, draw the least recently used one instead of failing.
     select b.id into selected from pine_bot_hub.quickie_questions b where b.stage='approved'
       order by b.used, coalesce(array_position(q.last_cards,b.id),17) desc, random() limit 1;
     if selected is null then raise exception 'No available card'; end if;
     select data into prefs from pine_bot_hub.preferences where id;
     update pine_bot_hub.quickie set phase='opening',claim=key,card=selected,nonce=null where id;
     return jsonb_build_object('op','open','mode',q.mode,'claim',key,'card',selected,'content',pine_bot_hub.quickie_content(selected),'intro',left(prefs->'lines'->>'quick',400),'art',prefs->>'art');
   end if;
   update pine_bot_hub.quickie set phase='revealing',claim=key,nonce=null where id;
   return jsonb_build_object('op','reveal','claim',key,'card',q.card,'content',pine_bot_hub.quickie_content(q.card),'winner',q.winner,'opening',q.opening);
 end if;
 if q.claim is null or q.claim::text is distinct from p->>'claim' or q.phase not in ('opening','revealing') then return '{}'::jsonb; end if;
 if op='ready' then
   return jsonb_build_object('ok',q.woke>now()-interval '38 seconds');
 elsif op='failed' then perform pine_bot_hub.quick_finish('Check delivery',true);
 elsif op='blocked' and q.phase='opening' then perform pine_bot_hub.quick_finish('Game clash · skipped',false);
 elsif op='opened' and q.phase='opening' then
   mid:=(p->>'message')::bigint; stamp:=(p->>'date')::bigint;
   if mid>0 and stamp between current_s-30 and current_s+2 then
     update pine_bot_hub.quickie set phase='open',reply_only=(q.mode='once' and coalesce((p->>'replyOnly')::boolean,false)),starts=stamp,opening=mid,due=to_timestamp(stamp+65),
       last_cards=array_prepend(q.card,q.last_cards[1:15]),woke=null,claim=null where id;
     update pine_bot_hub.quickie_questions set used=true,last_used=to_timestamp(stamp),revision=revision+1 where id=q.card;
   else perform pine_bot_hub.quick_finish('Check opening',true); end if;
 elsif op='revealed' and q.phase='revealing' then
   perform pine_bot_hub.quick_finish(case when q.winner is null then 'Revealed · no winner' else 'Winner announced' end,false);
 else raise exception 'Unexpected operation'; end if;
 return '{"ok":true}'::jsonb;
end $function$;
