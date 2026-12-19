import { describe, expect, it } from 'vitest'
import type { ContractDocumentReadiness } from '~/types/contract-documents'
import { offersDocxExport, shouldIssueDocxAfterCreate } from '~/utils/contracts/docx-export'

const ready = { ready: true, missing: [] } as unknown as ContractDocumentReadiness
const notReady = { ready: false, missing: [{ key: 'tenant_id_number', label: 'Số CCCD' }] } as unknown as ContractDocumentReadiness

describe('DOCX export after contract create', () => {
  it('offers the button unless the check says the data is missing', () => {
    expect(offersDocxExport(ready)).toBe(true)
    expect(offersDocxExport(null)).toBe(true)
    expect(offersDocxExport(notReady)).toBe(false)
  })

  // Regression: the button showed while the check was still running (null), but the click only
  // exported on ready === true, so the contract was created without a DOCX and without a message.
  it('issues the DOCX whenever the button was offered, including while the check is still pending', () => {
    expect(shouldIssueDocxAfterCreate(true, null)).toBe(true)
    expect(shouldIssueDocxAfterCreate(true, ready)).toBe(true)
  })

  it('does not issue when the data is known to be missing or the plain create button was used', () => {
    expect(shouldIssueDocxAfterCreate(true, notReady)).toBe(false)
    expect(shouldIssueDocxAfterCreate(false, ready)).toBe(false)
    expect(shouldIssueDocxAfterCreate(false, null)).toBe(false)
  })
})
