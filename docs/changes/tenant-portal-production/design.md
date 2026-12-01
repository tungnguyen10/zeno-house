---
type: Design
title: "Tenant portal mobile and production design"
status: draft
tags: [tenant, portal, architecture, pwa]
---

# Design

## Navigation and hierarchy

Preserve the five portal destinations and the existing portal tokens/Inter typography. Use a compact
room identity, then a complete outstanding balance and one prioritized invoice action. Invoice
history and spending charts are secondary. Controls use comfortable touch targets, readable fields,
safe-area spacing, visible focus and reduced motion. Refresh keeps valid content on screen.

## Finance

Invoice pagination returns true metadata. The server computes financialSummary over the entire
authorized scope, independently of the first page. Voided/nonpayable invoices never enter debt totals.
Payable invoices are prioritized by overdue obligations and the earliest due date. Monthly chart
math excludes void invoices and groups active invoices by billing month before averaging.
Invoice details expose only safe payment fields and whitelisted utility snapshot evidence.

## Support

Requests open a full-detail bottom sheet. Attachment-signing failure degrades the attachment only.
Staff update status and a deliberately public response using an atomic database function with an
expected update timestamp. Reply text is never treated as a payment record or canonical identity edit.
Drafts stay in memory and navigation/update controls guard against accidental loss.

## Privacy

All business reads continue through server-scoped APIs. Direct authenticated reads on contracts,
occupants and invoices are revoked together with unused direct support-request mutation grants.
Service-role access remains intact. Portal async-data keys include the Auth identity and are cleared
on account change/sign-out. Signed links remain ephemeral. Official contract files are limited to
the current primary tenant; roommates cannot obtain files containing another person's legal dossier.

## PWA

Keep one role-aware PWA with start URL `/`. Static assets and a generic offline page may be cached;
authenticated HTML, tenant APIs and signed storage URLs must not be cached. A new worker waits for
an explicit update action and does not reload an active form automatically. Reconnection refreshes
read data; failed writes require explicit user retry.

## Implemented follow-up decisions — 2026-11-30

The review at `820c7b81366380bf8a8f3f19c8ca68ffb55582a2` found remaining work tracked in the
[single implementation plan](./implementation-plan.md). These decisions are now implemented in
source with focused regression coverage. Cloud SQL, deployed journeys, fresh visual inspection and
installed-device evidence remain open gates in the [verification record](./verification.md).

### Invoice-linked reconciliation

Give payment-check requests a nullable, persisted invoice association. Authorize the selected invoice
using the existing tenant invoice scope and derive its contract/building server-side. This permits
authorized historical reports without requiring a current housing assignment. Generic requests keep
their active-housing requirement and old requests are not backfilled from untrusted free text.

For invoice-linked requests only, authorize scoped operator handling against the validated invoice
and building, with the existing action capabilities. This is a narrow exception to the
generic support rule requiring full tenant access: the old-building operator may handle this
request and its evidence without gaining full canonical tenant-profile access. Generic requests keep
their existing full-access rule. Apply the existing privacy migration first and preserve its denial
of direct browser writes; a foreign key alone is not authorization.

### Asset availability

Personal document opening reauthorizes ownership and signs a fresh URL on demand. Persisted-file
success and optional preview availability are distinct states. Per-file signing failure does not
reject a complete list or hide a successful upload/audit. Optional invoice QR/logo failures leave
immutable textual bank instructions and otherwise authorized invoice data available.

### Lifecycle and update safety

Refresh work follows the current account generation. Disposed view operations cannot trigger late
navigation, notifications or dirty-state changes. Local abort does not imply reversal of a mutation
already accepted by the server.

Use lifecycle-owned dirty/busy registrations for the release surfaces and existing shared guard
consumers. Track pending mutations independently until they settle. Editors whose state has not
been audited defer in-place updates and guide the user to a verified safe route after saving or
closing work; they never discard or navigate automatically. Private draft values remain in memory.
