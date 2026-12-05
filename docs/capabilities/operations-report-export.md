---
type: Capability Specification
title: "operations-report-export"
status: stable
tags: [capability, requirements]
sources:
  - resource: "https://github.com/tungnguyen10/zeno-house/blob/ae95811bbdc1932368b4e6b9ed3e9540399d26e6/openspec/specs/operations-report-export/spec.md"
generated:
  by: "process:okf-migration"
  at: "2026-11-06T00:00:00Z"
---

## Purpose

Define Excel export behavior for monthly operations reports.

## Requirements

### Requirement: Operations report Excel export
The system SHALL export the monthly operations report for a selected building/month as an Excel workbook.

#### Scenario: Export returns a workbook
- **WHEN** an authorized user requests `GET /api/operations-report/export` with `building_id`, `period_year`, and `period_month`
- **THEN** the API returns an `.xlsx` response with `Content-Type` set to the spreadsheet MIME type and a `Content-Disposition` attachment filename containing the building slug and period

#### Scenario: Export content mirrors the report
- **WHEN** the export workbook is generated
- **THEN** it includes issued revenue, collected amount, debt, fixed-cost total, monthly expense total, total expense, profit by revenue, profit by cash, revenue-by-type rows, expense rows, and electricity/water margins for that building/month

#### Scenario: Report sections use shared workbook styling
- **WHEN** the export workbook is generated
- **THEN** the title, building, export date, section headings, and data rows use the shared Excel styling while preserving the report sections and numeric formats

#### Scenario: Export excludes voided and soft-deleted data
- **WHEN** the selected period contains void invoices or soft-deleted payments
- **THEN** the export excludes them consistently with the on-screen report

### Requirement: Export permission and scope
The system SHALL restrict operations report export to authorized, in-scope users.

#### Scenario: Export capability required
- **WHEN** a user without `operations-report.export` requests the export
- **THEN** the API responds with a forbidden error and no workbook is returned

#### Scenario: Manager cannot export
- **WHEN** a manager who lacks `operations-report.export` opens the operations report page
- **THEN** the export action is not available to them

#### Scenario: Export limited to assigned buildings
- **WHEN** a non-admin user requests an export for a building outside their assignment scope
- **THEN** the API responds with a forbidden error

### Requirement: Shared export utilities
The system SHALL share Excel-building and download helpers between billing, operations, and tenant exports while preserving each workbook's content and layout.

#### Scenario: Billing export uses shared helpers
- **WHEN** billing export produces its workbook
- **THEN** it uses the shared server Excel helpers and the shared `slugifyName` helper while preserving its existing filename, headers, and sheet layout

#### Scenario: Client download reused
- **WHEN** either billing or operations report triggers a download
- **THEN** it uses the shared client download composable that parses the response filename and initiates the browser download

### Requirement: Independent building receipts

Excel shows the same period collections, allocations, profit metrics and reserve credits as the report. The detailed section lists each active building receipt once with its date, amount and allocation.

### Requirement: Export data scope and finance section
Export SHALL honor the report data-scope gate. A real building keeps the title and the filename `bao-cao-van-hanh-<building>-<period>.xlsx`. A QA building exports only under `qa` or `all` and is marked: the title gains the suffix " — DỮ LIỆU QA" and the filename is `bao-cao-van-hanh-qa-<building>-<period>.xlsx`. The workbook includes a section "Thu tiền, dòng tiền và tiền cọc" with the finance metrics, each carrying its time-basis note. When the finance block is unavailable the section shows "Chưa có số liệu dòng tiền (cơ sở dữ liệu chưa cập nhật)".

#### Scenario: Real export unchanged
- **WHEN** a real building is exported under the default scope
- **THEN** the filename and title are as before and the finance section is added

#### Scenario: QA export is marked
- **WHEN** an admin exports a QA building with scope `qa` or `all`
- **THEN** the title and filename carry the QA marking

#### Scenario: QA building under real scope
- **WHEN** a QA building is exported under the default `real` scope
- **THEN** the response is 409 `REPORT_DATA_SCOPE_MISMATCH` and no snapshot is read
