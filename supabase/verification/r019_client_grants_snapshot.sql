-- R-019 grant snapshot (read-only). Run BEFORE applying 20261220150000_r019_revoke_client_grants.sql and store
-- the output outside the repository (it is the rollback input; do not commit it). Run it again after applying:
-- the second run should list no table/sequence/function rows for anon, authenticated or PUBLIC, except
-- functions owned by another role (for example extension functions), which the migration cannot change.
--
-- Output: one row per (object_kind, object, grantee, privilege_type, is_grantable). object_kind is 'table',
-- 'sequence', 'function' or 'default acl: <type>'. grantee 'public' is the PUBLIC pseudo-role.
-- A null ACL means the built-in default; acldefault() expands it so implicit PUBLIC EXECUTE is listed too.
begin transaction read only;
set local statement_timeout = '30s';

with relations as (
  select
    case c.relkind when 'S' then 'sequence' else 'table' end as object_kind,
    format('%I.%I', n.nspname, c.relname) as object,
    c.relowner as owner,
    coalesce(c.relacl, acldefault(case c.relkind when 'S' then 's' else 'r' end::"char", c.relowner)) as acl
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
),
functions as (
  select
    'function' as object_kind,
    format('%I.%I(%s)', n.nspname, p.proname, pg_get_function_identity_arguments(p.oid)) as object,
    p.proowner as owner,
    coalesce(p.proacl, acldefault('f', p.proowner)) as acl
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
),
default_acls as (
  select
    'default acl: ' || case d.defaclobjtype when 'r' then 'tables' when 'S' then 'sequences' when 'f' then 'functions'
      when 'T' then 'types' when 'n' then 'schemas' else d.defaclobjtype::text end
      || ' created by ' || pg_get_userbyid(d.defaclrole) as object_kind,
    coalesce(n.nspname, '(all schemas)') as object,
    d.defaclrole as owner,
    d.defaclacl as acl
  from pg_default_acl d
  left join pg_namespace n on n.oid = d.defaclnamespace
  where n.nspname = 'public' or d.defaclnamespace = 0
),
all_objects as (
  select * from relations
  union all select * from functions
  union all select * from default_acls
)
select
  o.object_kind,
  o.object,
  case a.grantee when 0 then 'public' else pg_get_userbyid(a.grantee) end as grantee,
  a.privilege_type,
  a.is_grantable,
  pg_get_userbyid(o.owner) as owner
from all_objects o
cross join lateral aclexplode(o.acl) as a
where a.grantee = 0
   or pg_get_userbyid(a.grantee) in ('anon', 'authenticated', 'service_role')
order by o.object_kind, o.object, grantee, a.privilege_type;

rollback;
