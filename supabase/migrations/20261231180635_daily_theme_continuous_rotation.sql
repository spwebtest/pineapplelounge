-- Preserve all existing weekday rules. The new pattern is opt-in.
alter table public.daily_theme_post_rules
 add column cycle_pattern text not null default 'return',
 add constraint daily_theme_post_rules_cycle_pattern_check
 check (cycle_pattern in ('return','continuous'));

-- Patch the pre-existing private review function without publishing its routing settings.
do $migration$
declare original text; updated text;
begin
 select pg_get_functiondef('pine_sunday.themes_booked(date)'::regprocedure) into original;
 updated:=replace(original,$before$   select sum(r.cycle_weeks+x) into span from unnest(r.cycle_alternative_weeks) x;
   if span is null or span<1 or pos is null or cardinality(r.alternative_theme_ids)<>cardinality(r.cycle_alternative_weeks) then
    reason:='Check the Repeat & Rotate settings.';
   elsif pos<r.cycle_weeks or (not r.cycle_repeat and pos>=span) then target:=r.regular_theme_id;
   elsif r.cycle_order='random' and cardinality(r.alternative_theme_ids)>1 then title:='Repeat & Rotate';caption:='The existing weekday rule chooses the theme.';
$before$,$after$   if r.cycle_pattern='continuous' then
    select r.cycle_weeks+sum(x) into span from unnest(r.cycle_alternative_weeks) x;
   else
    select sum(r.cycle_weeks+x) into span from unnest(r.cycle_alternative_weeks) x;
   end if;
   if span is null or span<1 or pos is null or cardinality(r.alternative_theme_ids)<>cardinality(r.cycle_alternative_weeks) then
    reason:='Check the Repeat & Rotate settings.';
   elsif pos<r.cycle_weeks or (not r.cycle_repeat and pos>=span) then target:=r.regular_theme_id;
   elsif r.cycle_pattern='continuous' then
    pos:=pos%span;
    if pos<r.cycle_weeks then target:=r.regular_theme_id;
    elsif r.cycle_order='random' and cardinality(r.alternative_theme_ids)>1 then
      title:='Repeat & Rotate';caption:='The existing weekday rule chooses the theme.';
    else
      pos:=pos-r.cycle_weeks;
      for i in 1..cardinality(r.alternative_theme_ids) loop
        duration:=r.cycle_alternative_weeks[i];
        if pos<duration then target:=r.alternative_theme_ids[i];exit;end if;
        pos:=pos-duration;
      end loop;
    end if;
   elsif r.cycle_order='random' and cardinality(r.alternative_theme_ids)>1 then title:='Repeat & Rotate';caption:='The existing weekday rule chooses the theme.';
$after$);
 if updated=original then raise exception 'Expected photo theme review logic not found';end if;
 execute updated;
end
$migration$;
