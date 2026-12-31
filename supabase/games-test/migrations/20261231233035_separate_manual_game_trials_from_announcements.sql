-- A one-off Test game booked outside Sunday Review does not need a
-- morning advert. The opening, clues and reveal keep their delivery checks.
alter table pine_week_test.style add column manual_trial boolean not null default false;
do $update$
declare
 item record; definition text;
begin
 for item in select * from (values
   ('pine_week_test.notice_due()',
    'where s.play_date=uk::date and s.card_id is not null',
    'where s.play_date=uk::date and s.card_id is not null and not s.manual_trial'),
   ('pine_bot_hub.automation_overview()',
    'case when s.card_id is not null and pine_sunday.hm(r.opens_at)',
    'case when s.card_id is not null and not s.manual_trial and pine_sunday.hm(r.opens_at)'),
   ('pine_bot_hub.delivery_alerts(timestamp with time zone)',
    's.kind,s.play_date,s.card_id,',
    's.kind,s.play_date,s.card_id,s.manual_trial,'),
   ('pine_bot_hub.delivery_alerts(timestamp with time zone)',
    'where g.card_id is not null and g.play_date in(select d from days)',
    'where g.card_id is not null and (not g.manual_trial or n.round_id is not null) and g.play_date in(select d from days)')
 ) edit(signature,anchor,replacement)
 loop
  select pg_catalog.pg_get_functiondef(item.signature::regprocedure) into strict definition;
  if length(definition)-length(replace(definition,item.anchor,''))<>length(item.anchor)
    then raise exception 'Review announcement source %',item.signature;end if;
  execute replace(definition,item.anchor,item.replacement);
 end loop;
end $update$;
