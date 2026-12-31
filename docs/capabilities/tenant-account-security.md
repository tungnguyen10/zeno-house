---
type: Capability Specification
title: "tenant-account-security"
status: stable
tags: [capability, requirements]
sources:
  - resource: "https://github.com/tungnguyen10/zeno-house/blob/ae95811bbdc1932368b4e6b9ed3e9540399d26e6/openspec/specs/tenant-account-security/spec.md"
generated:
  by: "process:okf-migration"
  at: "2026-11-06T00:00:00Z"
---

# tenant-account-security Specification

## Purpose
Define orphan tenant Auth/link drift detection and reconciliation, historical actor reference deletion safety, denial of direct database access for browser roles, and revoked-session rejection for tenant accounts.

## Requirements

### Requirement: Tenant Auth and link state remains consistent
The system SHALL detect tenant-role Auth identities without `tenant_user_links` as `orphaned` and links without an Auth identity as `missing_auth`. Only admin SHALL list or reconcile orphan identities, and reconciliation SHALL require an explicit request per identity.

#### Scenario: Admin lists orphan identity
- **WHEN** an admin opens tenant account management and a tenant-role Auth identity has no link
- **THEN** the identity is shown as `orphaned` without guessing a tenant assignment

#### Scenario: Owner cannot enumerate orphans
- **WHEN** an owner requests orphan reconciliation data
- **THEN** the request is rejected

#### Scenario: Admin reconciles orphan
- **WHEN** an admin confirms reconciliation for an orphan identity
- **THEN** the Auth identity is hard-deleted or irreversibly soft-deleted and the actual outcome is returned

### Requirement: Historical actor references permit identity deletion
Historical actor foreign keys SHALL use nullable `ON DELETE SET NULL` semantics where the referenced Auth identity does not own the business record. Audit and billing history SHALL remain after identity deletion.

#### Scenario: Auth user has audit history
- **WHEN** an Auth identity referenced by historical audit rows is deleted
- **THEN** the history remains and its actor foreign key becomes null

### Requirement: Browser roles have no direct business table access
The `anon` and `authenticated` roles SHALL hold no table privilege in the `public` schema. Internal users and tenants SHALL read and write business data only through the server API, which enforces role, building and tenant scope. RLS policies MAY remain as defense in depth but SHALL NOT be relied on to grant access.

#### Scenario: Manager reads a table directly
- **WHEN** a manager reads a business table such as `buildings` or `invoices` through the Data API, for an assigned or unassigned building
- **THEN** the database denies the request with a permission error

#### Scenario: Tenant reads a table directly
- **WHEN** a tenant with an active portal account reads `tenants`, `invoices`, `contracts` or `rooms` through the Data API
- **THEN** the database denies the request with a permission error

#### Scenario: Browser role attempts a direct mutation
- **WHEN** a manager or tenant attempts to insert, update or delete a business row through the Data API
- **THEN** the database denies the mutation

### Requirement: Stale tenant JWT cannot resolve portal data
Tenant API access SHALL verify current Auth account state and an active tenant link. A stale JWT whose Auth identity was deleted, soft-deleted, stripped of tenant role, or unlinked SHALL not resolve tenant business data.

#### Scenario: Revoked account reuses old JWT
- **WHEN** a revoked tenant sends a previously issued JWT to a tenant API
- **THEN** the request is denied before tenant business data is returned
