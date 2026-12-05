-- R-016: least-privilege safety net for the two audit tables.
-- `anon` and `authenticated` hold no table privilege on either table (20260812150000 revoked them) and the app reads
-- audit only through the service-role API, so these policies matter only if a table privilege is ever re-added.
-- Managers: assigned buildings only, never profit-sharing rows, never direct inserts. Admin policies are unchanged.
-- Owners have no audit policy (they read through GET /api/audit). Rollback: wave-5-rollback.md, section R-016.
begin;
set local lock_timeout = '5s';

drop policy if exists audit_events_manager_insert on public.audit_events;
drop policy if exists audit_events_manager_select on public.audit_events;
create policy audit_events_manager_select_assigned
  on public.audit_events
  for select to authenticated
  using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'manager'
    and building_id is not null
    and entity_type not in ('building_profit_share_plan', 'building_profit_allocation', 'building_profit_distribution')
    and exists (
      select 1 from public.user_building_assignments assignment
      where assignment.user_id = (select auth.uid())
        and assignment.building_id = audit_events.building_id
    )
  );

drop policy if exists billing_audit_events_manager_insert on public.billing_audit_events;
drop policy if exists billing_audit_events_manager_select on public.billing_audit_events;
create policy billing_audit_events_manager_select_assigned
  on public.billing_audit_events
  for select to authenticated
  using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'manager'
    and building_id is not null
    and exists (
      select 1 from public.user_building_assignments assignment
      where assignment.user_id = (select auth.uid())
        and assignment.building_id = billing_audit_events.building_id
    )
  );

commit;
