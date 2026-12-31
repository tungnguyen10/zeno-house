-- R-019 fixture. Run in ONE transaction after the body of 20261220150000_r019_revoke_client_grants.sql
-- (paste the statements between its `begin;` and `commit;` where marked below); this file ends with ROLLBACK,
-- so nothing persists. It creates no rows. Run only on a database approved for fixtures, never on the shared
-- production database without the owner's approval. Requires `postgres` to be a member of `authenticated` and
-- `service_role` (standard on Supabase) for `set local role`.
--
-- Order: CHECK 2 runs first and raises on its own. CHECK 1 and CHECK 3 then collect every failure into one
-- list and raise once, after both have run, so a single run reports all remaining client grants. CHECK 5
-- compares the functions service_role can execute with the set captured before the migration body.
--
-- Negative control: run this file WITHOUT the migration body. The first and only error must be
-- `CHECK 2 FAILED` (Supabase's default grants let `authenticated` select public.buildings; RLS then only
-- filters rows). If CHECK 2 passes without the migration body, the fixture is not testing anything. To see
-- the CHECK 1/3 collection fail as well, run the negative control again with the CHECK 2 block removed.
begin;
set local statement_timeout = '30s';
set local lock_timeout = '5s';

-- Input for CHECK 5; keep it above the migration body.
select set_config('r019.service_functions_before', (
  select coalesce(string_agg(p.oid::regprocedure::text, ', ' order by p.oid::regprocedure::text), '')
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace and has_function_privilege('service_role', p.oid, 'execute')
), true);

-- >>> migration body goes here (omit for the negative control) <<<

-- CHECK 2: a manager JWT (role authenticated) cannot read public.buildings at all: 42501, not an empty result.
select set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated',
  'app_metadata', json_build_object('role', 'manager'))::text, true);
set local role authenticated;
do $$
begin
  begin
    perform 1 from public.buildings limit 1;
  exception when insufficient_privilege then
    raise notice 'CHECK 2 ok';
    return;
  end;
  raise exception 'CHECK 2 FAILED: authenticated can still select public.buildings';
end $$;
reset role;

-- CHECK 1 and CHECK 3 share one failure list; it is raised once at the end of this block.
do $$
declare
  failures text[] := '{}';
  offenders text;
  foreign_owned text;
begin
  -- CHECK 1: anon and authenticated have no table privilege of any kind (incl. via PUBLIC and column-level
  -- grants) on any relation in public, and no privilege on any public sequence.
  select string_agg(format('%s on %I.%I', r.role_name, n.nspname, c.relname), ', ')
    into offenders
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  cross join (values ('anon'), ('authenticated')) as r(role_name)
  where n.nspname = 'public'
    and c.relkind in ('r', 'p', 'v', 'm', 'f')
    and (has_table_privilege(r.role_name, c.oid, 'select, insert, update, delete, truncate, references, trigger')
      or has_any_column_privilege(r.role_name, c.oid, 'select, insert, update, references'));
  if offenders is not null then
    failures := failures || ('CHECK 1 FAILED: client table privilege remains: ' || offenders);
  end if;

  select string_agg(format('%s on %I.%I', r.role_name, n.nspname, c.relname), ', ')
    into offenders
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  cross join (values ('anon'), ('authenticated')) as r(role_name)
  where n.nspname = 'public'
    and c.relkind = 'S'
    and has_sequence_privilege(r.role_name, c.oid, 'usage, select, update');
  if offenders is not null then
    failures := failures || ('CHECK 1 FAILED: client sequence privilege remains: ' || offenders);
  end if;
  if cardinality(failures) = 0 then
    raise notice 'CHECK 1 ok';
  end if;

  -- CHECK 3: authenticated and anon cannot execute any public function or procedure, including through
  -- PUBLIC. Routines owned by a role the runner cannot use (extension members such as unaccent) cannot be
  -- changed by the migration's role; they are reported, not failed, and must be reviewed by hand.
  select string_agg(format('%s: %s', r.role_name, p.oid::regprocedure), ', ')
    into offenders
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  cross join (values ('anon'), ('authenticated')) as r(role_name)
  where n.nspname = 'public'
    and pg_has_role(current_user, p.proowner, 'usage')
    and has_function_privilege(r.role_name, p.oid, 'execute');
  if offenders is not null then
    failures := failures || ('CHECK 3 FAILED: client execute privilege remains: ' || offenders);
  else
    raise notice 'CHECK 3 ok';
  end if;

  select string_agg(format('%s (owner %s)', p.oid::regprocedure, pg_get_userbyid(p.proowner)), ', ')
    into foreign_owned
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and not pg_has_role(current_user, p.proowner, 'usage')
    and has_function_privilege('authenticated', p.oid, 'execute');
  if foreign_owned is not null then
    raise notice 'CHECK 3 review: routines owned by another role still executable by authenticated: %', foreign_owned;
  end if;

  if cardinality(failures) > 0 then
    raise exception '%', array_to_string(failures, E'\n');
  end if;
end $$;

-- CHECK 4: service_role keeps table access and can execute an RPC the server uses (search_match_ids calls
-- search_fold, so both functions are exercised).
select set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
set local role service_role;
do $$
begin
  begin
    perform count(*) from public.buildings;
    perform public.search_match_ids('building', 'r019', '{}'::uuid[], '{}'::uuid[], false);
  exception when insufficient_privilege then
    raise exception 'CHECK 4 FAILED: service_role lost access: %', sqlerrm;
  end;
  if not has_function_privilege('service_role', 'public.search_match_ids(text, text, uuid[], uuid[], boolean)', 'execute') then
    raise exception 'CHECK 4 FAILED: service_role cannot execute search_match_ids';
  end if;
  raise notice 'CHECK 4 ok';
end $$;
reset role;

-- CHECK 5: the migration neither removes nor adds EXECUTE for service_role.
do $$
declare
  before_set text := current_setting('r019.service_functions_before');
  after_set text;
begin
  select coalesce(string_agg(p.oid::regprocedure::text, ', ' order by p.oid::regprocedure::text), '')
    into after_set
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace and has_function_privilege('service_role', p.oid, 'execute');
  if after_set is distinct from before_set then
    raise exception 'CHECK 5 FAILED: service_role functions changed. Gained: %. Lost: %.',
      (select string_agg(f, ', ') from (select unnest(string_to_array(after_set, ', ')) except select unnest(string_to_array(before_set, ', '))) g(f)),
      (select string_agg(f, ', ') from (select unnest(string_to_array(before_set, ', ')) except select unnest(string_to_array(after_set, ', '))) l(f));
  end if;
  raise notice 'CHECK 5 ok';
end $$;

rollback;
