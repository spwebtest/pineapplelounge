-- Keep the private delivery-check implementation and routing settings private.
do $migration$
declare original text; updated text;
begin
 select pg_get_functiondef('pine_bot_hub.delivery_alerts(timestamptz)'::regprocedure) into original;
 updated:=replace(replace(original,$before$), all_flags as (
 select * from review_flags union all select * from photo_flags union all select * from paper_flags
 union all select * from quick_flags union all select * from poll_flags union all select * from result_flags
)$before$,$after$), club_flags as (
 select 'attendance' area,
  (case j.topic when 'cjs' then 'CJs' when 'afterdark' then 'Afterdark'
     when 'ecclesia' then 'Ecclesia' else 'Socials' end)||' attendance poll' label,
  j.due,case
   when j.status='uncertain' then 'Poll delivery unconfirmed. Check the test topic and any posted artwork before retrying.'
   when j.status='failed' then 'The attendance poll failed. Check the batch.'
   when j.status='held' then 'The attendance poll is held. Review the batch before rescheduling.'
   when j.status='sending' and j.changed<=checked_at-interval '5 minutes' then 'Waiting for an attendance poll receipt.'
   when j.status='queued' and j.due<=checked_at-interval '5 minutes'
    and 'pineapple-poll-dispatch' in(select jobname from active_jobs) then 'The scheduled attendance poll is overdue.'
  end reason
 from pine_attendance.jobs j where j.due between checked_at-interval '7 days' and checked_at
), club_art_flags as (
 select 'attendance' area,
  (case c.topic when 'cjs' then 'CJs' when 'afterdark' then 'Afterdark'
     when 'ecclesia' then 'Ecclesia' else 'Socials' end)||' announcement' label,
  c.created_at due,
  case when c.status='uncertain' then 'Artwork or information link delivery unconfirmed. Check the test topic before retrying.'
    when c.status='sending' and c.updated_at<=checked_at-interval '5 minutes' then 'Waiting for the announcement receipt.'
  end reason
 from public.calendar_test_deliveries c
 where c.created_at between checked_at-interval '7 days' and checked_at
 and not exists(select 1 from pine_attendance.jobs j
   where j.item->'clubPack'->>'fingerprint'=c.fingerprint
    and j.status in ('uncertain','failed','held','sending','queued'))
), all_flags as (
 select * from review_flags union all select * from photo_flags union all select * from paper_flags
 union all select * from quick_flags union all select * from poll_flags union all select * from result_flags
 union all select * from club_flags union all select * from club_art_flags
)$after$),$filter$where reason is not null and due between cutoff and checked_at$filter$,$newfilter$where reason is not null and due between (case when area='attendance' then greatest(timestamptz '2026-12-26 11:08:00+00',checked_at-interval '7 days') else cutoff end) and checked_at$newfilter$);
 if updated=original or position('club_art_flags' in updated)=0 then raise exception 'Expected delivery alert logic not found';end if;
 execute updated;
 select pg_get_functiondef('pine_bot_hub.new_delivery_alerts()'::regprocedure) into original;
 updated:=replace(original,$retention$delete from pine_bot_hub.alert_receipts where seen<statement_timestamp()-interval '3 days';$retention$,$newretention$delete from pine_bot_hub.alert_receipts where seen<statement_timestamp()-(case when area='attendance' then interval '8 days' else interval '3 days' end);$newretention$);
 if updated=original then raise exception 'Expected alert receipt retention not found';end if;
 execute updated;
end
$migration$;
