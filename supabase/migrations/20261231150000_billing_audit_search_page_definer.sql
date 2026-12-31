-- billing_audit_search_page joins auth.users to search by actor name and email. It ran as SECURITY INVOKER, and
-- service_role has no SELECT on auth.users, so every call failed with 42501. The app then used its fallback query,
-- which cannot match a tenant name, invoice code, room number or actor.
--
-- Run it as its owner instead of granting service_role access to auth.users. Only service_role may execute it, and
-- the billing audit service checks permission and building scope before calling.
--
-- Rollback: alter the same function back to `security invoker`; the app returns to its fallback query.
-- Fixture: supabase/tests/billing-audit-search-page.sql
begin;
set local lock_timeout = '5s';

alter function public.billing_audit_search_page(
  uuid, uuid[], text[], timestamptz, timestamptz, uuid, timestamptz, uuid, text, integer
) security definer;
alter function public.billing_audit_search_page(
  uuid, uuid[], text[], timestamptz, timestamptz, uuid, timestamptz, uuid, text, integer
) set search_path = '';

revoke all on function public.billing_audit_search_page(
  uuid, uuid[], text[], timestamptz, timestamptz, uuid, timestamptz, uuid, text, integer
) from public, anon, authenticated;
grant execute on function public.billing_audit_search_page(
  uuid, uuid[], text[], timestamptz, timestamptz, uuid, timestamptz, uuid, text, integer
) to service_role;

commit;
