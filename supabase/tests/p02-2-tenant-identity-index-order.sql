-- P02-2: a same-code + same-phone insert is reported by tenants_code_uq (checked first), and a
-- fresh code then hits tenants_phone_uq / tenants_id_number_uq after normalization.
-- Rollback only. Every row is fictional (codes zz-2099-*, phones 0999…). Run in ONE transaction.
-- Negative control: drop `tenants_code_uq` from the expected name in CHECK 1 and the run must fail.
begin;
set local statement_timeout = '30s';
set local lock_timeout = '5s';
do $$
declare
  v_constraint text;
begin
  insert into public.tenants (code, full_name, phone, id_number)
  values ('zz-2099-0001', 'Khách Giả Lập', '0999000001', 'ZZTEST0001');

  begin
    insert into public.tenants (code, full_name, phone) values ('zz-2099-0001', 'Khách Giả Lập', '0999000001');
    raise exception 'CHECK 1 FAILED: duplicate code and phone were accepted';
  exception when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint <> 'tenants_code_uq' then raise exception 'CHECK 1 FAILED: reported by %', v_constraint; end if;
    raise notice 'CHECK 1 ok: % reports first', v_constraint;
  end;

  begin
    insert into public.tenants (code, full_name, phone) values ('zz-2099-0002', 'Khách Giả Lập', '+84 999 000 001');
    raise exception 'CHECK 2 FAILED: normalized duplicate phone was accepted';
  exception when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint <> 'tenants_phone_uq' then raise exception 'CHECK 2 FAILED: reported by %', v_constraint; end if;
    raise notice 'CHECK 2 ok';
  end;

  begin
    insert into public.tenants (code, full_name, phone, id_number) values ('zz-2099-0003', 'Khách Giả Lập', '0999000002', 'zz test 0001');
    raise exception 'CHECK 3 FAILED: normalized duplicate id number was accepted';
  exception when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint <> 'tenants_id_number_uq' then raise exception 'CHECK 3 FAILED: reported by %', v_constraint; end if;
    raise notice 'CHECK 3 ok';
  end;
end $$;
rollback;
