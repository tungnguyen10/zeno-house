-- R4 (owner ruling 2026-12-05): accent-insensitive list `q` filters, consistent with the header search.
-- Additive: one read-only function returning matching ids; list queries keep their own scope, sort and paging.
-- Same columns as the existing list filters. A null or empty building array returns nothing.
begin;
set local lock_timeout = '5s';

create function public.search_match_ids(
  p_type text,
  p_term text,
  p_building_ids uuid[],
  p_sensitive_tenant_ids uuid[],
  p_sensitive_all boolean
) returns uuid[]
language sql stable security invoker set search_path = ''
as $$
  with ok as (
    select public.search_fold(btrim(p_term)) as term
    where length(public.search_fold(btrim(p_term))) >= 1 and cardinality(p_building_ids) > 0
  )
  select coalesce(array_agg(m.id), '{}'::uuid[]) from (
    select b.id from public.buildings b, ok
     where p_type = 'building' and b.id = any(p_building_ids)
       and (position(ok.term in public.search_fold(b.name)) > 0
         or position(ok.term in public.search_fold(b.address)) > 0
         or position(ok.term in public.search_fold(b.code)) > 0)
    union all
    select r.id from public.rooms r, ok
     where p_type = 'room' and r.building_id = any(p_building_ids)
       and (position(ok.term in public.search_fold(r.room_number)) > 0
         or position(ok.term in public.search_fold(r.code)) > 0
         or position(ok.term in public.search_fold(r.description)) > 0)
    union all
    -- Tenants are global; the tenant list intersects these ids with its own scope (assignments, unassigned, created-by).
    select t.id from public.tenants t, ok
     where p_type = 'tenant'
       and (position(ok.term in public.search_fold(t.full_name)) > 0
         or position(ok.term in public.search_fold(t.phone)) > 0
         or position(ok.term in public.search_fold(t.code)) > 0
         or ((coalesce(p_sensitive_all, false) or t.id = any(p_sensitive_tenant_ids))
           and (position(ok.term in public.search_fold(t.email)) > 0
             or position(ok.term in public.search_fold(t.id_number)) > 0)))
    union all
    select t.id from public.tenants t, ok
     where p_type = 'contract_tenant'
       and exists (select 1 from public.contracts c where c.tenant_id = t.id and c.building_id = any(p_building_ids))
       and position(ok.term in public.search_fold(t.full_name)) > 0
    union all
    select r.id from public.rooms r, ok
     where p_type = 'contract_room' and r.building_id = any(p_building_ids)
       and position(ok.term in public.search_fold(r.room_number)) > 0
    union all
    select t.id from public.tenants t, ok
     where p_type = 'invoice_tenant'
       and exists (select 1 from public.contracts c where c.tenant_id = t.id and c.building_id = any(p_building_ids))
       and (position(ok.term in public.search_fold(t.full_name)) > 0
         or position(ok.term in public.search_fold(t.phone)) > 0)
    limit 401
  ) m
$$;

revoke all on function public.search_match_ids(text, text, uuid[], uuid[], boolean) from public, anon, authenticated;
grant execute on function public.search_match_ids(text, text, uuid[], uuid[], boolean) to service_role;

commit;
