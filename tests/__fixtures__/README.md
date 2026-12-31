# Test Fixtures

Billing fixtures live in `tests/__fixtures__/billing/` and expose deterministic builder functions.

Use builders with small overrides near the assertion:

```ts
const invoice = buildInvoice({ paidAmount: 500_000 })
```

Defaults should be valid business records. Tests should override only the fields relevant to the rule being exercised.

## Fixture BI

`tests/__fixtures__/property/finance.ts` is the deterministic finance fixture for Building Intelligence. Its
source is brief §5.3 (`docs/changes/modular-monolith-ai-foundation/brief.md`) and design §13.3.

- Reference date is `BI_AS_OF = '2026-12-19'` (Vietnam date); `BI_AS_OF_INSTANT` is 10:00 Vietnam time.
- Canonical numbers live in `BI_CANONICAL` and `BI_02_TARGET`. Do not change them without changing the brief first.
- The fixture is fictional: tenant names are `Người thuê mẫu NN`, no real personal data.
- `toDashboardSnapshot()` and `toInvoiceBrowseRows()` convert it to the repository shapes so tests never build their own data.
- PR 05 (overdue drill-down, Dashboard counting) and PR 07 reuse this fixture. Do not create a second one.
- `scale.ts` generates the S/M/L sizes of brief §8.3 deterministically (no `Math.random`, no `Date.now`). Test and local scripts only.
