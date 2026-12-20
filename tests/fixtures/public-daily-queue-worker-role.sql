-- Real restricted role rehearsal in disposable PostgreSQL only; no credentials/network.
begin;
insert into pine_daily_queue_test.rounds(round_id,revision,chat_id,topic_id,starts,ends,start_body,answer,enabled,approved)
select 'fixture-worker',1,-123,806,t-1000,t+60000,'Synthetic public question','clock',true,true
from (select pine_daily_queue_test.ms() t) n;
set local role pine_teaser_worker;
do $$
declare c uuid:='00000000-0000-4000-8000-000000000001';a jsonb;i text;
begin
 if current_user<>'pine_teaser_worker' then raise exception 'not restricted role';end if;
 begin
  perform answer from pine_daily_queue_test.rounds;raise exception 'direct table access allowed';
 exception when insufficient_privilege then null;end;
 begin
  perform pine_daily_queue_test.request_reveal('fixture-worker',-123,806,1);raise exception 'worker host operation allowed';
 exception when insufficient_privilege then null;end;
 if not pine_daily_queue_test.tick('fixture-worker',-123,806,1) then raise exception 'worker tick failed';end if;
 a:=pine_daily_queue_test.claim('fixture-worker',-123,806,1,c);i:=a->>'id';
 if a->>'kind' is distinct from 'start' or a->>'body' is distinct from 'Synthetic public question' then raise exception 'worker claim failed';end if;
 if not pine_daily_queue_test.ready('fixture-worker',-123,806,1,i,c) then raise exception 'worker ready failed';end if;
 if not pine_daily_queue_test.finish('fixture-worker',-123,806,1,i,c,'sent') then raise exception 'worker finish failed';end if;
 if not pine_daily_queue_test.accept_guess('fixture-worker',-123,806,1,'telegram:9876',101,'clock') then raise exception 'worker accept failed';end if;
 if not pine_daily_queue_test.tick('fixture-worker',-123,806,1) then raise exception 'worker notice tick failed';end if;
 a:=pine_daily_queue_test.claim('fixture-worker',-123,806,1,c);i:=a->>'id';
 if a->>'kind' is distinct from 'notice' or a->>'body' not like '%Someone has got it right%' or a->>'body' like '%clock%' then raise exception 'worker suspense claim failed';end if;
 if not pine_daily_queue_test.finish('fixture-worker',-123,806,1,i,c,'sent') then raise exception 'worker notice finish failed';end if;
end $$;
reset role;
do $$ begin
 if (select count(*) from pine_daily_queue_test.actions where round_id='fixture-worker' and status='sent')<>2 then raise exception 'worker actions not persisted';end if;
 if (select count(*) from pine_daily_queue_test.guesses where round_id='fixture-worker' and correct)<>1 then raise exception 'worker guess not persisted';end if;
end $$;
select 'PASS actual restricted SQL role: no table or host privileges, allowed tick/claim/ready/finish/guess path' as result;
rollback;
