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
-- touched. Functions keep EXECUTE for service_role (granted explicitly because PUBLIC loses it). Objects
-- owned by another role (for example extension functions) may only emit a warning; the fixture reports them.
--
-- Rollback: re-grant exactly what the snapshot recorded, see docs/changes/zeno-house-v2-optimization/
-- wave-5-rollback.md section "R-019 client grants".
begin;
set local lock_timeout = '5s';

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;

alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on functions from public, anon, authenticated;

commit;
