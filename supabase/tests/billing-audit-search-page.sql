-- Fixture for 20261231150000_billing_audit_search_page_definer.sql.
-- Run in ONE transaction after the migration body (without its begin/commit); ends with ROLLBACK, so nothing
-- persists. All rows are fictional and created here; no existing row is read or modified.
-- Negative control: run it WITHOUT the migration body. It must fail with `permission denied for table users`.
begin;
set local statement_timeout = '30s';
set local lock_timeout = '5s';

create temp table audit_fixture(k text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant select on audit_fixture to service_role;
insert into audit_fixture(k) values ('b'), ('r'), ('r2'), ('t'), ('t2'), ('c'), ('c2'), ('p'), ('p2'), ('i'), ('i2'),
  ('u'), ('u2'), ('e1'), ('e2'), ('e3'), ('other');

do $$
declare f jsonb := (select jsonb_object_agg(k, id) from audit_fixture);
begin
  insert into auth.users(id, aud, role, email, raw_app_meta_data, raw_user_meta_data) values
    ((f->>'u')::uuid, 'authenticated', 'authenticated', 'audit-fixture-one@zenohouse.invalid', '{"role":"manager"}', '{"full_name":"Người Thao Tác Một"}'),
    ((f->>'u2')::uuid, 'authenticated', 'authenticated', 'audit-fixture-two@zenohouse.invalid', '{"role":"manager"}', '{"full_name":"Người Thao Tác Hai"}');
  insert into public.buildings(id, name, address, code, slug) values
    ((f->>'b')::uuid, 'Tòa Nhật Ký', 'Số 1 Đường Giả Lập', 'aud-' || (f->>'b'), 'aud-' || (f->>'b'));
  insert into public.rooms(id, building_id, room_number, code, slug) values
    ((f->>'r')::uuid, (f->>'b')::uuid, 'AUDR-101', 'aud-' || (f->>'r'), 'aud-' || (f->>'r')),
    ((f->>'r2')::uuid, (f->>'b')::uuid, 'AUDR-202', 'aud-' || (f->>'r2'), 'aud-' || (f->>'r2'));
  insert into public.tenants(id, full_name, phone, code) values
    ((f->>'t')::uuid, 'Khách Nhật Ký Một', '+999' || lpad((floor(random() * 100000000000))::bigint::text, 11, '0'), 'aud-' || (f->>'t')),
    ((f->>'t2')::uuid, 'Khách Nhật Ký Hai', '+999' || lpad((floor(random() * 100000000000))::bigint::text, 11, '0'), 'aud-' || (f->>'t2'));
  insert into public.contracts(id, contract_code, building_id, room_id, tenant_id,
    start_date, end_date, monthly_rent, deposit, payment_due_day, occupant_count) values
    ((f->>'c')::uuid, 'aud-' || (f->>'c'), (f->>'b')::uuid, (f->>'r')::uuid, (f->>'t')::uuid, '2098-01-01', '2099-12-31', 3000000, 0, 5, 1),
    ((f->>'c2')::uuid, 'aud-' || (f->>'c2'), (f->>'b')::uuid, (f->>'r2')::uuid, (f->>'t2')::uuid, '2098-01-01', '2099-12-31', 3000000, 0, 5, 1);
  insert into public.billing_periods(id, building_id, period_year, period_month, status) values
    ((f->>'p')::uuid, (f->>'b')::uuid, 2098, 10, 'issued'), ((f->>'p2')::uuid, (f->>'b')::uuid, 2098, 11, 'issued');
  insert into public.invoices(id, invoice_code, billing_period_id, contract_id, room_id, tenant_id, status,
    due_date, subtotal_amount, total_amount, paid_amount, balance_amount) values
    ((f->>'i')::uuid, 'AUDINV-ONE', (f->>'p')::uuid, (f->>'c')::uuid, (f->>'r')::uuid, (f->>'t')::uuid, 'issued', '2098-10-05', 3000000, 3000000, 0, 3000000),
    ((f->>'i2')::uuid, 'AUDINV-TWO', (f->>'p')::uuid, (f->>'c2')::uuid, (f->>'r2')::uuid, (f->>'t2')::uuid, 'issued', '2098-10-05', 3000000, 3000000, 0, 3000000);
  insert into public.billing_audit_events(id, billing_period_id, actor_id, action, entity_type, entity_id, metadata, created_at) values
    ((f->>'e1')::uuid, (f->>'p')::uuid, (f->>'u')::uuid, 'invoice.issued', 'invoice', (f->>'i')::uuid, '{"note":"audit-meta"}', '2098-10-01T01:00:00Z'),
    ((f->>'e2')::uuid, (f->>'p')::uuid, (f->>'u2')::uuid, 'invoice.issued', 'invoice', (f->>'i2')::uuid, '{}', '2098-10-01T02:00:00Z'),
    -- Same instant as e2: pagination must use the id tie-breaker.
    ((f->>'e3')::uuid, (f->>'p')::uuid, null, 'period.opened', 'billing_period', (f->>'p')::uuid, '{}', '2098-10-01T02:00:00Z'),
    ((f->>'other')::uuid, (f->>'p2')::uuid, (f->>'u')::uuid, 'invoice.issued', 'invoice', (f->>'i')::uuid, '{"note":"audit-meta"}', '2098-10-01T01:00:00Z');
end $$;

-- The app calls the function as service_role.
set local role service_role;
do $$
declare
  f jsonb := (select jsonb_object_agg(k, id) from audit_fixture);
  term text;
  found uuid[];
  first_page public.billing_audit_events[];
begin
  -- CHECK 1: each documented term finds the first invoice event, and only that one (other period excluded).
  foreach term in array array['khách nhật ký một', 'audinv-one', 'audr-101', 'thao tác một', 'audit-fixture-one', 'audit-meta'] loop
    select array_agg(id) into found
      from public.billing_audit_search_page((f->>'p')::uuid, null, null, null, null, null, null, null, term, 50);
    if found is distinct from array[(f->>'e1')::uuid] then raise exception 'CHECK 1 FAILED for %: %', term, found; end if;
  end loop;
  raise notice 'CHECK 1 ok';

  -- CHECK 2: no term returns the whole period, including an event without an actor; no match returns nothing.
  if (select count(*) from public.billing_audit_search_page((f->>'p')::uuid, null, null, null, null, null, null, null, null, 50)) <> 3
    or exists (select 1 from public.billing_audit_search_page((f->>'p')::uuid, null, null, null, null, null, null, null, 'không có gì khớp', 50)) then
    raise exception 'CHECK 2 FAILED';
  end if;
  raise notice 'CHECK 2 ok';

  -- CHECK 3: the cursor continues without duplicate or missing rows when timestamps are equal.
  select array_agg(a order by a.created_at desc, a.id desc) into first_page
    from public.billing_audit_search_page((f->>'p')::uuid, null, null, null, null, null, null, null, null, 1) a;
  if cardinality(first_page) <> 2 then raise exception 'CHECK 3 FAILED: expected limit + 1 rows'; end if;
  select array_agg(id order by created_at desc, id desc) into found
    from public.billing_audit_search_page((f->>'p')::uuid, null, null, null, null, null, first_page[1].created_at, first_page[1].id, null, 50);
  if found is distinct from array[first_page[2].id, (f->>'e1')::uuid] then raise exception 'CHECK 3 FAILED: %', found; end if;
  raise notice 'CHECK 3 ok';
end $$;
reset role;

-- CHECK 4: nobody but service_role gained access.
do $$
declare fn regprocedure := 'public.billing_audit_search_page(uuid,uuid[],text[],timestamptz,timestamptz,uuid,timestamptz,uuid,text,integer)';
begin
  if has_function_privilege('anon', fn, 'execute') or has_function_privilege('authenticated', fn, 'execute')
    or has_table_privilege('service_role', 'auth.users', 'select') then
    raise exception 'CHECK 4 FAILED';
  end if;
  raise notice 'CHECK 4 ok';
end $$;
select 'ALL CHECKS OK' as result;
rollback;
