-- Owner-only release sign-off is independent of routing and delivery.
create table pine_bot_hub.release_checks(
 feature text primary key check (feature in ('photo','teaser','paper','games','announcement','quickie','review','polls','attendance','welcome','faq','chat','commands','lobby','events','menus')),
 stage text not null check(stage in ('untested','work','tested','ready')),
 note text not null check(char_length(note)<=240),
 revision integer not null default 1,
 updated timestamptz not null default clock_timestamp()
);
create table pine_bot_hub.release_settings(
 id boolean primary key default true check(id),menus_enabled boolean not null default true,
 owner_id uuid not null
);
-- Bind the daily backup to the same owner's theme collection as the Hub.
insert into pine_bot_hub.release_settings(owner_id)
 select (regexp_match(prosrc,$re$auth[.]uid[(][)] is distinct from '([a-f0-9-]{36})'$re$))[1]::uuid
 from pg_proc where oid='pine_bot_hub.manage(text,text,jsonb,integer)'::regprocedure;
create table pine_bot_hub.site_snapshots(
 id uuid primary key default gen_random_uuid(),
 created timestamptz not null default clock_timestamp(),
 kind text not null check(kind in ('manual','safety','daily')),
 counts jsonb not null, content jsonb not null, version integer not null default 1
);
create index site_snapshots_date on pine_bot_hub.site_snapshots(kind,created desc);
alter table pine_bot_hub.release_checks enable row level security;
alter table pine_bot_hub.release_settings enable row level security;
alter table pine_bot_hub.site_snapshots enable row level security;
revoke all on pine_bot_hub.release_checks,pine_bot_hub.release_settings,pine_bot_hub.site_snapshots from public,anon,authenticated,service_role;

create function pine_bot_hub.release_control(p jsonb) returns jsonb language plpgsql set search_path='' as $f$
declare a text:=p->>'action'; feat text:=p->>'feature'; expected_rev integer; out_data jsonb;
 bad constant jsonb:='{"invalid":true}'; stale constant jsonb:='{"conflict":true}';
begin
 if jsonb_typeof(p) is distinct from 'object' then return bad; end if;
 if a='mark' then
    if jsonb_typeof(p->'note') is distinct from 'string' or coalesce(p->>'revision','')!~'^[0-9]{1,9}$' then return bad; end if;
    expected_rev:=(p->>'revision')::int;
    if expected_rev=0 then
      insert into pine_bot_hub.release_checks(feature,stage,note) values(feat,p->>'stage',btrim(p->>'note')) on conflict do nothing;
    else
      update pine_bot_hub.release_checks set stage=p->>'stage',note=btrim(p->>'note'),updated=clock_timestamp(),revision=revision+1
        where feature=feat and revision=expected_rev;
    end if;
    if not found then return stale; end if;
 elsif a in ('pause','resume') and feat='menus' then
    update pine_bot_hub.release_settings set menus_enabled=(a='resume') where id;
 elsif a='pause' then
    if feat='commands' then
      update pine_bot_hub.custom_commands set enabled=false,revision=revision+1 where enabled;
    elsif feat='chat' then
      update pine_bot_hub.test_chat set enabled=false,revision=revision+1 where enabled;
    elsif feat='welcome' then
      update pine_bot_hub.welcome set cfg=cfg||'{"enabled":false}'::jsonb,rev=rev+1,enabled_at=null where id and cfg->'enabled'='true'::jsonb;
    elsif feat='faq' then
      update pine_bot_hub.welcome set cfg=cfg||'{"faqEnabled":false}'::jsonb,rev=rev+1 where id and cfg->'faqEnabled'='true'::jsonb;
    elsif feat='events' then
      update pine_attendance.prep_control set mode='manual',revision=revision+1 where id and mode='auto';
      if found then delete from pine_attendance.prep_log where outcome='preparing'; end if;
    else return bad; end if;
 elsif a is distinct from 'read' then return bad;
 end if;
 select jsonb_build_object('ok',true,
   'rows',coalesce((select jsonb_agg(to_jsonb(rc) order by rc.feature) from pine_bot_hub.release_checks rc),'[]'::jsonb),
   'commands',(select jsonb_build_object('test',count(*) filter(where environment='test'),'live',count(*) filter(where environment='live')) from pine_bot_hub.custom_commands where enabled),
   'menusEnabled',(select menus_enabled from pine_bot_hub.release_settings where id),
   'clubMode',(select mode from pine_attendance.prep_control where id),
   'lobby',(select case when room is null or expires<=now() then 'closed' else publication end from pine_bot_hub.lobby where singleton),
   'lobbyLocked',(select locked from pine_bot_hub.lobby where singleton),
   'latestBackup',(select max(created) from pine_bot_hub.site_snapshots)
 ) into out_data;
 return out_data;
exception when check_violation or not_null_violation or data_exception then return bad;
end $f$;
revoke all on function pine_bot_hub.release_control(jsonb) from public,anon,authenticated,service_role;

-- Reuse the service-only worker for the built-in Test menu stop switch.
do $patch$
declare src text:=pg_get_functiondef('pine_bot_hub.commands_worker(text,jsonb)'::regprocedure);
 hook text:=$q$if op='list' then$q$;
begin
 if strpos(src,hook)=0 or strpos(src,'raise insufficient_privilege')=0 then raise exception 'Check command worker'; end if;
 execute replace(src,hook,$q$if op='menu' then
    return jsonb_build_object('enabled',(select menus_enabled from pine_bot_hub.release_settings where id));
  end if;
  $q$||hook);
end $patch$;

-- Only the listed content and settings are included. Do not capture recipients,
-- messages, tokens, chat identifiers, votes, jobs or live enable flags.
create function pine_bot_hub.snapshot_content() returns jsonb language sql stable set search_path='' as $content$
select jsonb_build_object(
 'commands',coalesce((select jsonb_object_agg(c.id::text,to_jsonb(c)-array['revision','enabled']) from pine_bot_hub.custom_commands c),'{}'::jsonb),
 'welcome',(select jsonb_build_object('config',cfg-array['enabled','faqEnabled']) from pine_bot_hub.welcome where id),
 'personality',(select jsonb_build_object('tone',to_jsonb(t)-array['revision','enabled','id','ai_remaining']) from pine_bot_hub.test_chat t where id),
 'replies',coalesce((select jsonb_object_agg(r.voice||'/'||r.kind,jsonb_build_object('voice',r.voice,'kind',r.kind,'lines',r.lines)) from pine_bot_hub.reply_library r),'{}'::jsonb),
 'themes',coalesce((select jsonb_object_agg(d.id::text,to_jsonb(d)-array['owner_id','is_ready']) from public.daily_themes d
    where d.owner_id=(select owner_id from pine_bot_hub.release_settings where id)),'{}'::jsonb),
 'rules',coalesce((select jsonb_object_agg(r.weekday::text,to_jsonb(r)) from public.daily_theme_post_rules r),'{}'::jsonb),
 'catalogue',coalesce((select jsonb_object_agg(c.game_id,jsonb_build_object('game_id',c.game_id,'title',c.title,'description',c.description,'rules',c.rules))
    from public.game_catalogue c),'{}'::jsonb),
 'games',coalesce((select jsonb_object_agg(g.game_id,to_jsonb(g)) from public.game_library g),'{}'::jsonb),
 'timing',jsonb_build_object(
    'quickie',(select to_jsonb(t)-array['id','rev'] from pine_bot_hub.quick_timing t where id),
    'paper',(select jsonb_build_object('delivery',delivery,'hidden',hidden) from pine_bot_hub.paper_settings where id),
    'photo',(select jsonb_build_object('posting_time',posting_time,'pin_today',pin_today,'unpin_previous',unpin_previous) from public.daily_theme_post_settings where id)),
 'preferences',(select jsonb_build_object('settings',data) from pine_bot_hub.preferences where id)
);
$content$;

create function pine_bot_hub.take_snapshot(source text, body jsonb default null) returns uuid
language plpgsql set search_path='' as $f$
declare saved uuid; sizes jsonb;
begin
 perform pg_advisory_xact_lock(172140,81);
 if source='daily' then
   select id into saved from pine_bot_hub.site_snapshots where kind='daily' and created>=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC' limit 1;
   if found then return saved; end if;
 end if;
 body:=coalesce(body,pine_bot_hub.snapshot_content());
 select jsonb_object_agg(k,(select count(*) from jsonb_object_keys(v))) into sizes from jsonb_each(body) t(k,v);
 insert into pine_bot_hub.site_snapshots(kind,counts,content) values(source,sizes,body) returning id into saved;
 delete from pine_bot_hub.site_snapshots where id in (
   select id from pine_bot_hub.site_snapshots where kind=source order by created desc,id
   offset case source when 'manual' then 20 when 'safety' then 10 else 30 end);
 return saved;
end $f$;

create function pine_bot_hub.backup_list() returns jsonb language sql stable set search_path='' as $f$
 select jsonb_build_object('ok',true,'rows',coalesce(jsonb_agg(jsonb_build_object(
    'id',id,'kind',kind,'created',created,'counts',counts) order by created desc),'[]'::jsonb))
 from pine_bot_hub.site_snapshots;
$f$;
revoke all on function pine_bot_hub.snapshot_content(),pine_bot_hub.take_snapshot(text,jsonb),pine_bot_hub.backup_list() from public,anon,authenticated,service_role;

-- Apply only records that differ from the stored copy. Missing items are
-- inserted without publishing or marking them ready. No delete or truncation.
create function pine_bot_hub.recover_sections(saved jsonb, current_copy jsonb, chosen text[])
returns void language plpgsql set search_path='' as $f$
declare
 section text; k text; v jsonb; owner_key uuid;
 row_command pine_bot_hub.custom_commands;
 row_theme public.daily_themes;
 row_rule public.daily_theme_post_rules;
 row_game public.game_library;
 row_timing pine_bot_hub.quick_timing;
 row_persona pine_bot_hub.test_chat;
begin
 select owner_id into strict owner_key from pine_bot_hub.release_settings where id;
 foreach section in array array['themes','rules','catalogue','games','welcome','personality','replies','commands','timing','preferences'] loop
  if not (section=any(chosen)) then continue; end if;
  for k,v in select key,value from jsonb_each(saved->section) where value is distinct from current_copy->section->key loop
   case section
    when 'themes' then
      select * into row_theme from jsonb_populate_record(null::public.daily_themes,v);
      row_theme.owner_id:=owner_key; row_theme.is_ready:=false;
      insert into public.daily_themes as target select (row_theme).*
      on conflict(id) do update set name=excluded.name,day=excluded.day,register=excluded.register,
       type=excluded.type,effort=excluded.effort,description=excluded.description,telegram_prompt=excluded.telegram_prompt,
       telegram_caption=excluded.telegram_caption,variations=excluded.variations,artwork=excluded.artwork,
       season_start=excluded.season_start,season_end=excluded.season_end,theme_season=excluded.theme_season,
       theme_occasion=excluded.theme_occasion,seasonal_artwork=excluded.seasonal_artwork
       where target.owner_id=owner_key;
      if not found then raise exception 'Theme owner changed' using errcode='23514'; end if;
    when 'rules' then
      select * into row_rule from jsonb_populate_record(null::public.daily_theme_post_rules,v);
      if exists(select 1 from unnest(array_append(row_rule.alternative_theme_ids,row_rule.regular_theme_id)) a
         where a is not null and not exists(select 1 from public.daily_themes d where d.id=a and d.owner_id=owner_key))
       then raise exception 'Missing theme' using errcode='23503'; end if;
      insert into public.daily_theme_post_rules select (row_rule).*
       on conflict(weekday) do update set mode=excluded.mode,regular_theme_id=excluded.regular_theme_id,
       regular_percentage=excluded.regular_percentage,alternative_theme_ids=excluded.alternative_theme_ids,
       random_artwork=excluded.random_artwork,artwork_mode=excluded.artwork_mode,cycle_start=excluded.cycle_start,
       cycle_weeks=excluded.cycle_weeks,cycle_alternative_weeks=excluded.cycle_alternative_weeks,
       cycle_order=excluded.cycle_order,cycle_repeat=excluded.cycle_repeat,cycle_pattern=excluded.cycle_pattern;
    when 'catalogue' then
      insert into public.game_catalogue(game_id,title,description,rules,readiness,published)
        values(k,v->>'title',v->>'description',v->>'rules','Testing',false)
       on conflict(game_id) do update set title=excluded.title,description=excluded.description,rules=excluded.rules;
    when 'games' then
      select * into row_game from jsonb_populate_record(null::public.game_library,v);
      insert into public.game_library select (row_game).*
       on conflict(game_id) do update set caption=excluded.caption,rules=excluded.rules,host_guide=excluded.host_guide,
         media=excluded.media,rounds=excluded.rounds;
    when 'welcome' then
      update pine_bot_hub.welcome set cfg=v||jsonb_build_object('enabled',cfg->'enabled','faqEnabled',cfg->'faqEnabled'),rev=rev+1 where id;
      if not found then raise exception 'No welcome settings' using errcode='23514'; end if;
    when 'personality' then
      select * into row_persona from jsonb_populate_record(null::pine_bot_hub.test_chat,v);
      update pine_bot_hub.test_chat set voice=row_persona.voice,level=row_persona.level,match=row_persona.match,
        jokes=row_persona.jokes,"useLibrary"=row_persona."useLibrary",revision=revision+1 where id;
      if not found then raise exception 'No personality settings' using errcode='23514'; end if;
    when 'replies' then
      insert into pine_bot_hub.reply_library as target(voice,kind,lines,revision,updated_at)
      values(v->>'voice',v->>'kind',v->'lines',1,clock_timestamp())
      on conflict(voice,kind) do update set lines=excluded.lines,revision=target.revision+1,updated_at=clock_timestamp();
    when 'commands' then
      select * into row_command from jsonb_populate_record(null::pine_bot_hub.custom_commands,v);
      if row_command.media<>'' and not exists(select 1 from storage.objects o where o.bucket_id='command-media'
        and o.name=row_command.media and not coalesce(o.is_delete_marker,false))
       then raise exception 'Missing command upload' using errcode='23503'; end if;
      row_command.enabled:=false; row_command.revision:=1;
      insert into pine_bot_hub.custom_commands as target select (row_command).*
       on conflict(id) do update set name=excluded.name,description=excluded.description,"text"=excluded."text",
        url=excluded.url,media=excluded.media,enabled=false,topics=excluded.topics,access=excluded.access,revision=target.revision+1
        where target.environment=excluded.environment;
      if not found or (select count(*) from pine_bot_hub.custom_commands where environment=row_command.environment)>25
        then raise exception 'Review commands' using errcode='23514'; end if;
    when 'timing' then
      case k
       when 'quickie' then
         select * into row_timing from jsonb_populate_record(null::pine_bot_hub.quick_timing,v);
         update pine_bot_hub.quick_timing set earliest=row_timing.earliest,latest=row_timing.latest,frequency=row_timing.frequency,rev=rev+1 where id;
       when 'paper' then
         update pine_bot_hub.paper_settings set delivery=(v->>'delivery')::time,hidden=v->'hidden',rev=rev+1 where id;
       when 'photo' then
         update public.daily_theme_post_settings set posting_time=(v->>'posting_time')::time,pin_today=(v->>'pin_today')::boolean,
           unpin_previous=(v->>'unpin_previous')::boolean where id;
      end case;
    when 'preferences' then
      update pine_bot_hub.preferences set data=v,rev=rev+1 where id;
   end case;
  end loop;
 end loop;
end $f$;
revoke all on function pine_bot_hub.recover_sections(jsonb,jsonb,text[]) from public,anon,authenticated,service_role;

create function pine_bot_hub.backup_control(p jsonb) returns jsonb language plpgsql set search_path='' as $f$
declare
 action_name text:=p->>'action'; snap pine_bot_hub.site_snapshots;
 body jsonb; token text; preview jsonb; chosen text[]; safety_id uuid;
 bad constant jsonb:='{"invalid":true,"reason":"Choose a saved backup and preview it again."}';
 labels constant jsonb:='{"welcome":"Welcome messages and FAQ","commands":"Custom commands","personality":"Chat personality","replies":"Reply library","themes":"Daily theme library","rules":"Weekday rules","games":"Game library","catalogue":"Game catalogue","timing":"Posting times and pin preferences","preferences":"Bot preferences"}';
begin
 if jsonb_typeof(p) is distinct from 'object' then return bad; end if;
 if action_name='list' then return pine_bot_hub.backup_list(); end if;
 if action_name='create' then
   perform pine_bot_hub.take_snapshot('manual');
   return pine_bot_hub.backup_list();
 end if;
 if action_name is null or action_name not in ('download','preview','restore') then return bad; end if;
 if action_name='restore' then
    perform pg_advisory_xact_lock(172140,81);
    if p->'confirm' is distinct from 'true'::jsonb or jsonb_typeof(p->'sections') is distinct from 'array' then return bad; end if;
    select array_agg(distinct val) into chosen from jsonb_array_elements_text(p->'sections') s(val);
    if coalesce(cardinality(chosen),0)=0 or array_position(chosen,null) is not null or not (labels ?& chosen) then return bad; end if;
 end if;
 select * into snap from pine_bot_hub.site_snapshots where id::text=p->>'id' and version=1;
 if not found then return bad; end if;
 if action_name='download' then
   return jsonb_build_object('ok',true,'archive',jsonb_build_object('format','pineapple-site-v1','created',snap.created,'sections',snap.content));
 end if;
 if action_name='restore' then
   -- Prevent another editor saving after the preview check and before recovery.
   -- An active write means the owner can retry without interrupting delivery.
   lock table pine_bot_hub.preferences,pine_bot_hub.quick_timing,pine_bot_hub.paper_settings,pine_bot_hub.welcome,
     pine_bot_hub.test_chat,pine_bot_hub.reply_library,pine_bot_hub.custom_commands,public.daily_theme_post_settings,
     public.daily_themes,public.daily_theme_post_rules,public.game_catalogue,public.game_library in share row exclusive mode nowait;
 end if;
 body:=pine_bot_hub.snapshot_content();
 token:=encode(extensions.digest(snap.id::text||body::text,'sha256'),'hex');
 if action_name='preview' then
   with parts as (
     select t.key as section,t.value as before_state,body->t.key as latest from jsonb_each(snap.content) t
   ), diffs as (
     select section, (select count(*) from jsonb_object_keys(before_state)) as saved_count,
      (select count(*) from jsonb_object_keys(latest)) as current_count,
      (select count(*) from jsonb_each(before_state) a where latest?a.key and latest->a.key is distinct from a.value) as changed_count,
      (select count(*) from jsonb_object_keys(before_state) b(key) where not(latest?b.key)) as missing_count,
      (select count(*) from jsonb_object_keys(latest) b(key) where not(before_state?b.key)) as extra_count
     from parts)
   select jsonb_agg(jsonb_build_object('key',section,'label',labels->section,'saved',saved_count,'current',current_count,
      'changed',changed_count,'missing',missing_count,'extra',extra_count) order by section) into preview from diffs;
   return jsonb_build_object('ok',true,'token',token,'sections',preview);
 end if;
 if token is distinct from p->>'token' then return '{"conflict":true}'; end if;
 if not exists(select from unnest(chosen) as a(k) cross join lateral jsonb_each(snap.content->a.k) j
               where body->a.k->j.key is distinct from j.value) then return bad; end if;
 safety_id:=pine_bot_hub.take_snapshot('safety',body);
 perform pine_bot_hub.recover_sections(snap.content,body,chosen);
 return pine_bot_hub.backup_list()||jsonb_build_object('safetyId',safety_id);
exception
 when lock_not_available then return '{"invalid":true,"reason":"A save is in progress. Wait a moment and preview again."}';
 when unique_violation then return '{"invalid":true,"reason":"A newer entry already uses that name. Check for duplicates before restoring."}';
 when foreign_key_violation then return '{"invalid":true,"reason":"A linked theme or file is missing. Check the media and restore the theme library with its rules."}';
 when check_violation or data_exception or not_null_violation then return '{"invalid":true,"reason":"The backup no longer matches the current settings or limits. No changes were made."}';
end $f$;
revoke all on function pine_bot_hub.backup_control(jsonb) from public,anon,authenticated,service_role;

create function pine_bot_hub.release_owner(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $f$
begin
 if pine_bot_hub.can_manage_commands() is not true then raise insufficient_privilege; end if;
 return pine_bot_hub.release_control(p);
end $f$;
create function pine_bot_hub.backups_owner(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $f$
begin
 if pine_bot_hub.can_manage_commands() is not true then raise insufficient_privilege; end if;
 return pine_bot_hub.backup_control(p);
end $f$;
create function public.pine_release_owner_v1(p jsonb) returns jsonb language sql set search_path=''
as $f$select pine_bot_hub.release_owner(p)$f$;
create function public.pine_backups_owner_v1(p jsonb) returns jsonb language sql set search_path=''
as $f$select pine_bot_hub.backups_owner(p)$f$;
revoke all on function pine_bot_hub.release_owner(jsonb),pine_bot_hub.backups_owner(jsonb),public.pine_release_owner_v1(jsonb),public.pine_backups_owner_v1(jsonb) from public,anon,service_role;
grant execute on function pine_bot_hub.release_owner(jsonb),pine_bot_hub.backups_owner(jsonb),public.pine_release_owner_v1(jsonb),public.pine_backups_owner_v1(jsonb) to authenticated;

-- Only configuration and authored material. No new Telegram work is scheduled.
select pine_bot_hub.take_snapshot('manual');
select cron.schedule('pine-settings-snapshot','0 3 * * *',$job$select pine_bot_hub.take_snapshot('daily')$job$);
