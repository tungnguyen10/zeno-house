-- R-019 (MM-G03, V2 W5b-4): revoke unused client grants in schema public.
--
-- DO NOT APPLY before W5b-4 is approved by the project owner. This file is shipped on
-- feat/mm-02-security-tests as a reviewed file only; nothing in the app depends on it.
--
-- Why: every business read and write goes through server/api -> service -> repository -> db(event), which is
-- the service-role client (server/utils/db.ts). The browser only calls Supabase Auth (GoTrue). The old
-- `anon`/`authenticated` table, sequence and function grants (Supabase defaults plus the explicit grants in
-- earlier migrations) are therefore unused and only widen what a stolen user JWT or the public anon key can
-- reach through PostgREST/GraphQL. RLS stays enabled as the second layer.
--
-- Preconditions (all must hold before applying):
--   1. tests/server/security/client-data-access.test.ts passes on the deployed commit: browser code only uses
--      `useSupabaseClient().auth`, the server user-token client is only used for `.auth`, and every Storage
--      call goes through the service-role client. Storage RLS policies for `authenticated` read public tables,
--      so a user-token Storage call would fail with 42501 after this migration.
--   2. supabase/verification/r019_client_grants_snapshot.sql has been run and its output stored outside the
--      repository (it is the rollback input).
--   3. supabase/tests/r019-client-grants.sql has passed inside a rolled-back transaction on a suitable
--      database, including its negative control.
--
-- Scope: schema public only. Nothing is revoked from service_role; the storage and auth schemas are not
-- touched. service_role keeps EXECUTE on exactly the functions it can call today: that set is granted
-- explicitly first, because some of it comes only through PUBLIC. There is no blanket grant on purpose: earlier
-- migrations closed some functions to service_role (for example the unsanitized clone_building_for_qa). Objects
-- owned by another role (for example extension functions) may only emit a warning; the fixture reports them.
-- `all functions` does not include procedures; schema public has none today (fixture CHECK 3 covers both).
--
-- Future functions: the per-schema default-privilege revoke below removes the per-schema `anon`/`authenticated`
-- EXECUTE defaults, but it does NOT cover PUBLIC. EXECUTE to PUBLIC is a global built-in default, and a
-- per-schema REVOKE cannot remove a global default. Every function created later in public is therefore
-- executable through PUBLIC unless its own migration revokes it. Until the owner decides otherwise, every
-- later migration that creates a public function must `revoke ... from public, anon, authenticated` in the
-- same file; tests/server/security/r019-grants-migration.test.ts enforces this.
--
-- Rollback: re-grant exactly what the snapshot recorded, see docs/changes/zeno-house-v2-optimization/
-- wave-5-rollback.md section "R-019 client grants".
begin;
set local lock_timeout = '5s';

-- Must run before the revokes below: it reads the privileges service_role holds now.
do $$
declare
  routine regprocedure;
begin
  for routine in
    select p.oid::regprocedure
    from pg_catalog.pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.prokind <> 'p'
      and pg_has_role(current_user, p.proowner, 'usage')
      and has_function_privilege('service_role', p.oid, 'execute')
  loop
    execute format('grant execute on function %s to service_role', routine);
  end loop;
end $$;

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on functions from public, anon, authenticated;

-- OWNER DECISION AT APPLY TIME (W5b-4): to also stop PUBLIC EXECUTE on functions postgres creates in the
-- future, in every schema, uncomment the statement below. It is global (no `in schema`), deviates from the
-- reviewed brief and needs its own rollback (`alter default privileges for role postgres grant execute on
-- functions to public;`). Left commented out on purpose.
-- alter default privileges for role postgres revoke execute on functions from public;

commit;
