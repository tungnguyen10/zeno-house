-- P06-3 (D-08): multi-owner profit sharing, schema only. Additive: six new tables and a wider audit
-- entity-type allowlist. Reads go through scoped service repositories; every write goes through the
-- audited RPCs in 20261212100000_profit_sharing_rpcs.sql. Nothing here moves money.
begin;
set local lock_timeout = '5s';

create table public.building_profit_shareholders (
  id uuid primary key default gen_random_uuid(),
  building_id uuid not null references public.buildings(id),
  display_name text not null check (length(btrim(display_name)) between 1 and 120),
  user_id uuid references auth.users(id),
  note text check (note is null or length(note) <= 500),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  unique (building_id, id)
);
create unique index building_profit_shareholders_active_name
  on public.building_profit_shareholders (building_id, lower(btrim(display_name))) where archived_at is null;

create table public.building_profit_share_plans (
  id uuid primary key default gen_random_uuid(),
  operation_id uuid not null unique,
  building_id uuid not null references public.buildings(id),
  effective_year integer not null check (effective_year between 2000 and 2100),
  effective_month integer not null check (effective_month between 1 and 12),
  note text check (note is null or length(note) <= 500),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by uuid references auth.users(id),
  void_reason text,
  unique (building_id, id),
  check ((voided_at is null and voided_by is null and void_reason is null)
    or (voided_at is not null and voided_by is not null and void_reason is not null and length(btrim(void_reason)) between 1 and 500))
);
create unique index building_profit_share_plans_active_effective
  on public.building_profit_share_plans (building_id, effective_year, effective_month) where voided_at is null;

create table public.building_profit_share_plan_lines (
  plan_id uuid not null,
  building_id uuid not null,
  shareholder_id uuid not null,
  ratio_bp integer not null check (ratio_bp between 1 and 10000),
  is_remainder_recipient boolean not null default false,
  position smallint not null check (position between 1 and 50),
  primary key (plan_id, shareholder_id),
  unique (plan_id, position),
  foreign key (building_id, plan_id) references public.building_profit_share_plans (building_id, id),
  foreign key (building_id, shareholder_id) references public.building_profit_shareholders (building_id, id)
);
create unique index building_profit_share_plan_lines_one_remainder
  on public.building_profit_share_plan_lines (plan_id) where is_remainder_recipient;

create table public.building_profit_allocations (
  id uuid primary key default gen_random_uuid(),
  operation_id uuid not null unique,
  building_id uuid not null references public.buildings(id),
  period_year integer not null check (period_year between 2000 and 2100),
  period_month integer not null check (period_month between 1 and 12),
  plan_id uuid not null,
  profit_basis numeric not null check (profit_basis = trunc(profit_basis) and abs(profit_basis) <= 999999999999),
  reserve_accrual numeric not null check (reserve_accrual >= 0 and reserve_accrual = trunc(reserve_accrual)),
  distributable numeric not null check (distributable = greatest(profit_basis - reserve_accrual, 0)),
  basis jsonb not null default '{}'::jsonb check (jsonb_typeof(basis) = 'object'),
  report_closed_at timestamptz not null,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  superseded_at timestamptz,
  superseded_by uuid references auth.users(id),
  supersede_reason text,
  unique (building_id, id),
  foreign key (building_id, plan_id) references public.building_profit_share_plans (building_id, id),
  check ((superseded_at is null and superseded_by is null and supersede_reason is null)
    or (superseded_at is not null and superseded_by is not null and supersede_reason is not null and length(btrim(supersede_reason)) between 1 and 500))
);
create unique index building_profit_allocations_active_period
  on public.building_profit_allocations (building_id, period_year, period_month) where superseded_at is null;

create table public.building_profit_allocation_lines (
  allocation_id uuid not null,
  building_id uuid not null,
  shareholder_id uuid not null,
  ratio_bp integer not null check (ratio_bp between 1 and 10000),
  amount numeric not null check (amount >= 0 and amount = trunc(amount)),
  is_remainder_recipient boolean not null,
  primary key (allocation_id, shareholder_id),
  foreign key (building_id, allocation_id) references public.building_profit_allocations (building_id, id),
  foreign key (building_id, shareholder_id) references public.building_profit_shareholders (building_id, id)
);

create table public.building_profit_distributions (
  id uuid primary key default gen_random_uuid(),
  operation_id uuid not null unique,
  building_id uuid not null references public.buildings(id),
  period_year integer not null check (period_year between 2000 and 2100),
  period_month integer not null check (period_month between 1 and 12),
  shareholder_id uuid not null,
  amount numeric not null check (amount between 1 and 999999999999 and amount = trunc(amount)),
  paid_date date not null,
  method text check (method is null or length(method) <= 100),
  reference text check (reference is null or length(reference) <= 100),
  note text check (note is null or length(note) <= 500),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by uuid references auth.users(id),
  void_reason text,
  foreign key (building_id, shareholder_id) references public.building_profit_shareholders (building_id, id),
  check ((voided_at is null and voided_by is null and void_reason is null)
    or (voided_at is not null and voided_by is not null and void_reason is not null and length(btrim(void_reason)) between 1 and 500))
);
create index building_profit_distributions_active_period
  on public.building_profit_distributions (building_id, period_year, period_month, shareholder_id) where voided_at is null;

alter table public.building_profit_shareholders enable row level security;
alter table public.building_profit_share_plans enable row level security;
alter table public.building_profit_share_plan_lines enable row level security;
alter table public.building_profit_allocations enable row level security;
alter table public.building_profit_allocation_lines enable row level security;
alter table public.building_profit_distributions enable row level security;

revoke all on table public.building_profit_shareholders from public, anon, authenticated, service_role;
revoke all on table public.building_profit_share_plans from public, anon, authenticated, service_role;
revoke all on table public.building_profit_share_plan_lines from public, anon, authenticated, service_role;
revoke all on table public.building_profit_allocations from public, anon, authenticated, service_role;
revoke all on table public.building_profit_allocation_lines from public, anon, authenticated, service_role;
revoke all on table public.building_profit_distributions from public, anon, authenticated, service_role;

grant select on table public.building_profit_shareholders to service_role;
grant select on table public.building_profit_share_plans to service_role;
grant select on table public.building_profit_share_plan_lines to service_role;
grant select on table public.building_profit_allocations to service_role;
grant select on table public.building_profit_allocation_lines to service_role;
grant select on table public.building_profit_distributions to service_role;

-- Keep whatever entity types the cloud project already allows (some were added via SQL Editor).
do $$
declare old_shape text;
begin
  select pg_get_expr(conbin, conrelid) into strict old_shape from pg_constraint
  where conrelid = 'public.audit_events'::regclass and conname = 'audit_events_entity_type_check';
  alter table public.audit_events drop constraint audit_events_entity_type_check;
  execute format('alter table public.audit_events add constraint audit_events_entity_type_check
    check ((%s) or entity_type in (''building_profit_share_plan'', ''building_profit_allocation'', ''building_profit_distribution'')))', old_shape);
end $$;

commit;
