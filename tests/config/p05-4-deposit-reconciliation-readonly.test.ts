import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Strips `--` line comments only, preserving string literal content so the
// issue-label / column-reference assertions below can still find them.
function commentStrippedSql(raw: string): string {
  return raw.replace(/--.*$/gm, '').toLowerCase()
}

// Strips `--` line comments and single-quoted string literals so neither can
// hide a write/DDL keyword from the statement-start check below.
function strippedSql(raw: string): string {
  const withoutLineComments = raw.replace(/--.*$/gm, '')
  const withoutStrings = withoutLineComments.replace(/'(?:[^']|'')*'/g, "''")
  return withoutStrings.toLowerCase()
}

// Controller ruling: a statement is forbidden if, after stripping comments
// and string literals, it starts (at the beginning of the text or right
// after a `;`) with any of these keywords.
const FORBIDDEN_STATEMENT_START
  = /(^|;)\s*(insert|update|delete|create|alter|drop|truncate|grant|revoke|call|do|perform|set|begin|commit)\b/im

describe('P05-4 deposit reconciliation query', () => {
  const raw = readFileSync('supabase/verification/p05_4_deposit_reconciliation.sql', 'utf8')
  const readOnlyBody = strippedSql(raw)
  const body = commentStrippedSql(raw)

  it('is a single read-only statement with no write/DDL/side-effect keyword at a statement start', () => {
    expect(FORBIDDEN_STATEMENT_START.test(readOnlyBody)).toBe(false)
  })

  it('contains each of the five issue labels', () => {
    expect(body).toContain('no_receipt')
    expect(body).toContain('partial')
    expect(body).toContain('over_received')
    expect(body).toContain('used_exceeds_received')
    expect(body).toContain('ok')
  })

  it('walks the contract chain via previous_contract_id and filters deposit payments', () => {
    expect(body).toContain('previous_contract_id')
    expect(body).toContain("payment_type = 'deposit'")
  })
})
