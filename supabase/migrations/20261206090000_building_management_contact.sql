-- Building management contact for the tenant portal (portal UX refresh D7).
-- Two optional numbers that owners/managers publish so tenants can call or message management
-- from Phòng and from "liên hệ ban quản lý" dead ends. They are building contact numbers, never a
-- system user's personal phone. Stored normalised (0 + 9 digits); the app validates and normalises.
-- Additive and app-compatible: nullable columns, no backfill, no new grants (portal reads run
-- through service_role and expose only these two columns). Do not apply to cloud from local tooling.
-- Rollback: stop reading/writing the columns in the app; drop them only after a release without them.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

alter table public.buildings
  add column if not exists management_contact_phone text null,
  add column if not exists management_contact_zalo text null;

alter table public.buildings
  drop constraint if exists buildings_management_contact_phone_format,
  drop constraint if exists buildings_management_contact_zalo_format;

alter table public.buildings
  add constraint buildings_management_contact_phone_format
    check (management_contact_phone is null or management_contact_phone ~ '^0[0-9]{9}$'),
  add constraint buildings_management_contact_zalo_format
    check (management_contact_zalo is null or management_contact_zalo ~ '^0[0-9]{9}$');

comment on column public.buildings.management_contact_phone is
  'Optional management phone shown to tenants of this building (normalised 0 + 9 digits).';
comment on column public.buildings.management_contact_zalo is
  'Optional management Zalo number shown to tenants of this building (normalised 0 + 9 digits).';

notify pgrst, 'reload schema';
commit;
