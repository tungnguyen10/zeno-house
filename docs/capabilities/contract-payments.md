---
type: Capability Specification
title: "contract-payments"
status: stable
tags: [capability, requirements]
sources:
  - resource: "https://github.com/tungnguyen10/zeno-house/blob/ae95811bbdc1932368b4e6b9ed3e9540399d26e6/openspec/specs/contract-payments/spec.md"
generated:
  by: "process:okf-migration"
  at: "2026-11-06T00:00:00Z"
---

## Purpose

Recording and managing contract-level payments (deposit, prepaid rent, rent, other). Payments are nested under a contract and support period coverage for prepaid rent scenarios.
## Requirements
### Requirement: Contract payment recording
The system SHALL allow recording payments against a contract. A payment SHALL include: type (`deposit` | `prepaid_rent` | `rent` | `other`), amount (positive number), paid_at date, optional payment_method, optional note, and optional period coverage (`covered_period_start`, `covered_period_end` in YYYY-MM format) for prepaid rent. Contract-level payments are intended for pre-invoice financial events: `deposit` and `prepaid_rent` are the primary supported types. `rent` and `other` remain for backward compatibility until invoice settlement exists, but they SHALL NOT be treated as the source of truth for monthly invoice settlement. After monthly invoices are introduced, monthly rent/utility/service collection SHALL be recorded through invoice-level payments.

#### Scenario: Deposit recorded
- **WHEN** admin records a deposit payment
- **THEN** payment persisted with type `deposit`, amount, and paid_at date

#### Scenario: Prepaid rent recorded with period coverage
- **WHEN** admin records prepaid rent covering multiple months
- **THEN** payment persisted with type `prepaid_rent`, amount, covered_period_start, covered_period_end

#### Scenario: Payment list retrievable
- **WHEN** admin views a contract
- **THEN** all payments returned in reverse-chronological order (newest first)

#### Scenario: Invalid payment type rejected
- **WHEN** payment submitted with type outside (deposit, prepaid_rent, rent, other)
- **THEN** request rejected with VALIDATION_ERROR

#### Scenario: Non-positive amount rejected
- **WHEN** payment submitted with amount <= 0
- **THEN** request rejected with VALIDATION_ERROR

#### Scenario: Monthly settlement boundary is explicit
- **WHEN** a developer implements monthly invoice collection
- **THEN** the implementation uses invoice-level payment allocation instead of relying on contract-level `rent` payments as the financial source of truth

#### Scenario: Legacy rent payment remains readable
- **WHEN** a contract has an existing payment with type `rent`
- **THEN** it remains retrievable in the contract payment list for compatibility

#### Scenario: Invoice payment is separate
- **WHEN** a user records payment for an issued monthly invoice
- **THEN** the payment is recorded against the invoice, not as a new contract-level `rent` payment

### Requirement: Held funds and protected allocations
Held deposit SHALL equal deposit money actually received and not yet used (decision D-11, 2026-12-04). Received deposit is the sum of `deposit` receipts on the contract and on every predecessor in its renewal chain. The agreed contract deposit (`contracts.deposit`, stored as the deposit source's approved amount) is an upper bound: held = min(agreed, received) − allocations − refunds. Receipts above the agreed deposit SHALL NOT be held and are reported by the reconciliation query. No refund, offset or transfer SHALL exceed held. Historical contracts SHALL NOT be assumed fully paid, and no receipt SHALL be backfilled. A deposit receipt SHALL NOT be inserted, edited or deleted once the contract has a settlement statement, nor edited or deleted when that would push held below what is already used. Explicitly approved other source funds SHALL remain distinguishable. Allocated sources SHALL NOT be edited or deleted directly, and the contract deposit SHALL NOT change after allocation or settlement.

#### Scenario: No deposit receipt
- **WHEN** a contract has agreed deposit 5000000 and no `deposit` receipt
- **THEN** held deposit is 0, the contract shows "Đã nhận 0 / 5000000 theo hợp đồng", and any deposit refund or offset is rejected

#### Scenario: Partial receipt and top-up
- **WHEN** receipts of 2000000 and later 3000000 are recorded against agreed deposit 5000000
- **THEN** held deposit is 2000000 after the first receipt and 5000000 after the top-up; a further receipt does not raise held above 5000000

#### Scenario: Receipt edit after use
- **WHEN** part of the held deposit was refunded or offset, or a settlement statement exists, and a user deletes, lowers or adds a deposit receipt that would change the confirmed result
- **THEN** the change is rejected with `CHECKOUT_DEPOSIT_RECEIPT_ALLOCATED` and nothing changes

#### Scenario: Prepaid rent is not deposit
- **WHEN** a contract has both a deposit amount and prepaid-rent receipts
- **THEN** the displayed held deposit counts only `deposit` receipts (capped by the agreed deposit) less allocations and refunds, and prepaid funds require explicit source approval before settlement use

### Requirement: Bulk deposit reconciliation
The system SHALL let a user with contract update permission and write scope on every affected building confirm actually received deposits for many contracts in one action (`/dashboard/contracts/deposit-reconciliation`, `POST /api/contracts/deposit-reconciliation`). The list SHALL show contracts that are not renewed and have no settlement statement, where agreed (the deposit source amount, or 0 without a source) exceeds received. Each confirmed item SHALL create one `deposit` receipt no larger than the current shortfall. The whole batch SHALL commit atomically, replay by operation id without duplicates, reject a reused operation id with a different payload, and audit each receipt. Nothing SHALL be recorded without the user's explicit confirmation.

#### Scenario: Confirm several historical deposits
- **WHEN** the owner selects contracts on the reconciliation screen and confirms
- **THEN** one receipt per selected contract is created with the chosen amount and date, held deposit updates accordingly, and the contracts leave the list

#### Scenario: Amount above shortfall
- **WHEN** any selected amount exceeds the current shortfall, for example because someone recorded a receipt meanwhile
- **THEN** the whole batch is rejected with `DEPOSIT_RECONCILE_EXCEEDS_SHORTFALL` and nothing is written

#### Scenario: Retried confirmation
- **WHEN** the same confirmation is resent with the same operation id after a lost response
- **THEN** the original result is returned and no receipt is duplicated
