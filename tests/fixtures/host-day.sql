-- London all-day bookings and rejection of unsafe substitutions. No persistent data.
begin;
insert into pine_week_test.extra (id,game,answer,clues)
values ('fixture-day-box','box','Day test object',array['F1','F2','F3','F4','F5','F6']);
set local role pine_lock_owner_login;
do $$
declare
 sunday date:=date_trunc('week',current_timestamp at time zone 'Europe/London')::date + 76;
 start_ms bigint:=extract(epoch from ((sunday+time '08:00') at time zone 'Europe/London'))::bigint*1000;
 payload jsonb:=jsonb_build_array(jsonb_build_object('id','fixture-day-box','game','box','minutes',120,
              'opensAt',start_ms,'clues','[]'::jsonb));
 reply jsonb; rid text;
begin
 begin
  perform pine_week_test.approve('friendly',jsonb_set(payload,'{0,opensAt}',to_jsonb(start_ms+60000)));
  raise exception 'Day edition accepted a non-08:00 start';
 exception when invalid_parameter_value then null; end;
 reply:=pine_week_test.approve('friendly',payload);
 select x->>'roundId' into strict rid from jsonb_array_elements(reply->'rounds') x
 where x->>'kind'='box' and x->>'tone'='friendly' and (x->>'opensAt')::bigint=start_ms and
   (x->>'closesAt')::bigint=start_ms+43200000 and x->>'minutes'='120';
 begin
  perform pine_lock_in_test.owner_schedule('lock-in-movie',start_ms+43140000,1,
    array['C1','C2','C3','C4','C5','C6'],'Fixture','{}');
  raise exception 'Late game collision missed';
 exception when exclusion_violation then null; end;
 if not pine_lock_in_test.owner_cancel(rid) then raise exception 'Cancellation failed'; end if;
end $$;
reset role;
select 'PASS all-day time, Sunday box, collision and cancellation' as result;
rollback;
