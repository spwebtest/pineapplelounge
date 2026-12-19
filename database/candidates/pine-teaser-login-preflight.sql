-- READ ONLY. Run before provisioning any login in an existing database.
-- Findings are blockers requiring review, NOT instructions to revoke grants.
-- PUBLIC grants are inherited by every login; a per-role REVOKE cannot negate them.
-- Conservative inventory of non-system schema privileges, not an exhaustive security audit.
with namespaces as (
 select n.oid,n.nspname,
 exists(select 1 from aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) a where a.grantee=0 and a.privilege_type='USAGE') as public_usage,
 exists(select 1 from aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) a where a.grantee=0 and a.privilege_type='CREATE') as public_create
 from pg_namespace n where n.nspname not in ('pg_catalog','information_schema') and n.nspname !~ '^pg_'
), findings as (
 select nspname as schema_name,'schema-create' as kind,nspname as object_name,'CREATE' as privilege
 from namespaces where public_create
 union all
 select n.nspname,'relation',c.relname,a.privilege_type
 from namespaces n join pg_class c on c.relnamespace=n.oid
 cross join lateral aclexplode(coalesce(c.relacl,acldefault(case when c.relkind='S' then 's'::"char" else 'r'::"char" end,c.relowner))) a
 where n.public_usage and c.relkind in ('r','p','v','m','f','S') and a.grantee=0
 union all
 select n.nspname,'column',c.relname||'.'||col.attname,a.privilege_type
 from namespaces n join pg_class c on c.relnamespace=n.oid
 join pg_attribute col on col.attrelid=c.oid
 cross join lateral aclexplode(col.attacl) a
 where n.public_usage and col.attnum>0 and not col.attisdropped and a.grantee=0
 union all
 select n.nspname,case when p.prosecdef then 'definer-function' else 'invoker-function' end,
 p.proname||'('||pg_get_function_identity_arguments(p.oid)||')',a.privilege_type
 from namespaces n join pg_proc p on p.pronamespace=n.oid
 cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
 where n.public_usage and a.grantee=0 and a.privilege_type='EXECUTE'
)
select schema_name,kind,object_name,privilege from findings order by 1,2,3,4;
