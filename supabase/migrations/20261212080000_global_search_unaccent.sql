-- P08-3 (D-10, owner ruling R5): accent-insensitive scoped search for the header search box.
-- Additive: two new read-only functions; no table, index, policy, extension or data change.
-- The service resolves capability, visible building scope and tenant access level first and passes
-- explicit id arrays. A null or empty array returns nothing for that entity, so scope can only narrow.
begin;
set local lock_timeout = '5s';

create function public.search_fold(p_value text) returns text
language sql stable security invoker set search_path = ''
as $$
  -- Two-argument form: the one-argument form resolves the dictionary through search_path (empty here).
  select lower(public.unaccent('public.unaccent'::regdictionary, coalesce(p_value, '')))
$$;

create function public.search_core_entities(
  p_term text,
  p_types text[],
  p_building_ids uuid[],
  p_tenant_ids uuid[],
  p_full_tenant_ids uuid[],
  p_limit integer
) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  with q as (
    select public.search_fold(btrim(p_term)) as term, least(greatest(coalesce(p_limit, 6), 1), 11) as lim
  ),
  ok as (select term, lim from q where length(term) >= 2)
  select jsonb_build_object(
    'building', (select coalesce(jsonb_agg(to_jsonb(r) order by r.name), '[]'::jsonb) from (
      select b.id, b.slug, b.name, b.address, b.is_qa
      from public.buildings b, ok
      where 'building' = any(p_types) and b.id = any(p_building_ids)
        and (position(ok.term in public.search_fold(b.name)) > 0
          or position(ok.term in public.search_fold(b.address)) > 0
          or position(ok.term in public.search_fold(b.code)) > 0)
      order by b.name
      limit (select lim from ok)) r),
    'room', (select coalesce(jsonb_agg(to_jsonb(r) order by r.building_name, r.room_number), '[]'::jsonb) from (
      select rm.id, rm.code, rm.room_number, rm.floor, rm.building_id, b.name as building_name
      from public.rooms rm
      join public.buildings b on b.id = rm.building_id, ok
      where 'room' = any(p_types) and rm.building_id = any(p_building_ids) and rm.status <> 'archived'
        and (position(ok.term in public.search_fold(rm.room_number)) > 0
          or position(ok.term in public.search_fold(rm.code)) > 0)
      order by b.name, rm.room_number
      limit (select lim from ok)) r),
    'tenant', (select coalesce(jsonb_agg(to_jsonb(r) order by r.full_name), '[]'::jsonb) from (
      select t.id, t.code, t.full_name
      from public.tenants t, ok
      where 'tenant' = any(p_types) and t.id = any(p_tenant_ids) and t.status <> 'archived'
        and (position(ok.term in public.search_fold(t.full_name)) > 0
          or position(ok.term in public.search_fold(t.code)) > 0
          or position(ok.term in public.search_fold(t.phone)) > 0
          or (t.id = any(p_full_tenant_ids)
            and (position(ok.term in public.search_fold(t.email)) > 0
              or position(ok.term in public.search_fold(t.id_number)) > 0)))
      order by t.full_name
      limit (select lim from ok)) r),
    'contract', (select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc), '[]'::jsonb) from (
      select c.id, c.contract_code, c.tenant_name, c.room_number, c.building_name, c.created_at
      from public.contract_browse_rows c, ok
      where 'contract' = any(p_types) and c.building_id = any(p_building_ids)
        and (position(ok.term in public.search_fold(c.contract_code)) > 0
          or position(ok.term in public.search_fold(c.tenant_name)) > 0
          or position(ok.term in public.search_fold(c.room_number)) > 0)
      order by c.created_at desc
      limit (select lim from ok)) r),
    'invoice', (select coalesce(jsonb_agg(to_jsonb(r) order by r.period_year desc, r.period_month desc, r.invoice_code), '[]'::jsonb) from (
      select i.id, i.invoice_code, i.period_year, i.period_month, i.room_number, i.tenant_name
      from public.invoice_browse_rows i, ok
      where 'invoice' = any(p_types) and i.building_id = any(p_building_ids)
        and position(ok.term in public.search_fold(i.invoice_code)) > 0
      order by i.period_year desc, i.period_month desc, i.invoice_code
      limit (select lim from ok)) r)
  )
$$;

revoke all on function public.search_fold(text) from public, anon, authenticated;
grant execute on function public.search_fold(text) to service_role;
revoke all on function public.search_core_entities(text, text[], uuid[], uuid[], uuid[], integer) from public, anon, authenticated;
grant execute on function public.search_core_entities(text, text[], uuid[], uuid[], uuid[], integer) to service_role;

commit;
