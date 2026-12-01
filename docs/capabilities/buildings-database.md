---
type: Capability Specification
title: "buildings-database"
status: stable
tags: [capability, requirements]
sources:
  - resource: "https://github.com/tungnguyen10/zeno-house/blob/ae95811bbdc1932368b4e6b9ed3e9540399d26e6/openspec/specs/buildings-database/spec.md"
generated:
  by: "process:okf-migration"
  at: "2026-11-06T00:00:00Z"
---

## Purpose
Defines database schema, security, generated types, and persisted identifiers for building records.
## Requirements
### Requirement: Bảng buildings tồn tại trong Supabase
`supabase/migrations/` SHALL chứa SQL file tạo bảng `buildings` với các cột: `id` (uuid, PK), `name` (text, not null), `address` (text, not null), `description` (text, nullable), `status` (text, default 'active'), `total_rooms` (integer, default 0), `created_at`, `updated_at` (timestamptz).

#### Scenario: Migration tạo bảng thành công
- **WHEN** SQL migration được apply lên Supabase
- **THEN** bảng `buildings` tồn tại với đúng columns và constraints

#### Scenario: Default values đúng
- **WHEN** insert row mới không cung cấp `id`, `status`, `total_rooms`, `created_at`, `updated_at`
- **THEN** các fields này có giá trị mặc định: uuid, 'active', 0, now(), now()

---

### Requirement: RLS bảo vệ bảng buildings
Bảng `buildings` SHALL có Row Level Security enabled. Admin SHALL có full access (SELECT, INSERT, UPDATE, DELETE). Manager SHALL chỉ có SELECT. Anonymous SHALL không có quyền gì.

#### Scenario: Admin có full access
- **WHEN** request được thực hiện với JWT có `app_metadata.role = 'admin'`
- **THEN** tất cả CRUD operations đều được phép bởi RLS

#### Scenario: Manager chỉ đọc được
- **WHEN** request được thực hiện với JWT có `app_metadata.role = 'manager'`
- **THEN** SELECT được phép, INSERT/UPDATE/DELETE bị block bởi RLS

#### Scenario: Anonymous bị chặn
- **WHEN** request không có JWT hoặc JWT không có role
- **THEN** mọi operation đều bị RLS block

---

### Requirement: database.types.ts phản ánh schema sau migration
Sau khi apply migration và regenerate types, `database.types.ts` SHALL có `Tables<'buildings'>` với đúng Row, Insert, Update shapes.

#### Scenario: Tables<'buildings'> type available
- **WHEN** developer dùng `Tables<'buildings'>`
- **THEN** TypeScript infer đúng shape với tất cả columns

### Requirement: Buildings have unique slugs
The `buildings` table SHALL include a non-null `slug` column. Existing rows SHALL be backfilled from `name`, and slugs SHALL be unique across buildings.

#### Scenario: Existing buildings receive slugs
- **WHEN** the slug migration is applied
- **THEN** every existing building row has a non-empty slug derived from its name

#### Scenario: Slug uniqueness enforced
- **WHEN** two building names normalize to the same slug
- **THEN** the stored slugs remain unique

#### Scenario: New building receives slug
- **WHEN** a new building is created without an explicit slug
- **THEN** the system stores a unique slug derived from the building name

---

### Requirement: buildings table has unique code column
The `buildings` table SHALL include a non-null `code` column of type `text`. A unique index SHALL be enforced on `buildings(code)`. The migration SHALL backfill codes for all existing buildings before applying the NOT NULL constraint.

#### Scenario: Migration adds code column
- **WHEN** the `add_building_codes` migration is applied
- **THEN** `buildings` table has a non-null `code` column with a unique index

#### Scenario: Tables<'buildings'> type includes code
- **WHEN** developer uses `Tables<'buildings'>`
- **THEN** TypeScript type includes `code: string` in the Row shape

---

### Requirement: Building code edit is validated server-side
`PATCH /api/buildings/:id` SHALL accept an optional `code` field. If provided and the building has at least one room, the request SHALL be rejected with 409 CONFLICT. If provided and the building has no rooms, the new code SHALL be validated as non-empty, lowercase alphanumeric, and unique before being stored.

#### Scenario: Code update accepted when no rooms
- **WHEN** admin PATCHes `code` on a building with zero rooms
- **THEN** the building code is updated and 200 is returned

#### Scenario: Code update rejected when rooms exist
- **WHEN** admin PATCHes `code` on a building that has rooms
- **THEN** returns 409 CONFLICT

#### Scenario: Duplicate code rejected
- **WHEN** admin PATCHes `code` to a value already used by another building
- **THEN** returns 409 CONFLICT

---

### Requirement: Buildings store operational start period
The `buildings` table SHALL include nullable columns `operational_start_year` and `operational_start_month` to represent the first operating month of each building.

#### Scenario: Migration adds operational start columns
- **WHEN** migration `20260708010000_add_building_operational_start_period.sql` is applied
- **THEN** `buildings` has nullable `operational_start_year` and `operational_start_month` columns

#### Scenario: Operational month range is constrained
- **WHEN** `operational_start_month` is provided
- **THEN** the value must be between 1 and 12

#### Scenario: Operational year range is constrained
- **WHEN** `operational_start_year` is provided
- **THEN** the value must be between 2000 and 2100

#### Scenario: Year and month are stored as a pair
- **WHEN** one of `operational_start_year` or `operational_start_month` is provided without the other
- **THEN** the row is rejected by the table CHECK constraint

#### Scenario: Types include operational start columns
- **WHEN** `database.types.ts` is regenerated after migration
- **THEN** `Tables<'buildings'>` Row/Insert/Update shapes include operational start columns

### Requirement: Buildings store an optional tenant-facing management contact
`buildings` SHALL have nullable `management_contact_phone` and `management_contact_zalo` text columns holding Vietnamese numbers normalised to `0` followed by nine digits, enforced by CHECK constraints. They are the building management's numbers published to tenants, never a system user's personal phone. Migration `20261206090000_building_management_contact.sql` adds them without backfill or new browser-role grants; `supabase/verification/building_management_contact.sql` checks the columns, constraints and RLS after cloud rollout.

#### Scenario: Contact numbers are normalised
- **WHEN** a contact value is stored
- **THEN** it is null or matches `^0[0-9]{9}$`, otherwise the row is rejected

