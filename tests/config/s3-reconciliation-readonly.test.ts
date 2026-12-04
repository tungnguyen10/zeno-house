import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const sql = readFileSync('supabase/verification/s3_financial_reconciliation.sql', 'utf8').toLowerCase()
const body = sql.replace(/--.*$/gm, '')

describe('S3 reconciliation query', () => {
  it('contains no write or DDL statement', () => {
    expect(body).not.toMatch(/\b(insert|update|delete|truncate|alter|create|drop|grant|revoke|call)\b/)
  })

  it('returns the agreed columns', () => {
    expect(body).toContain('check_name')
    expect(body).toContain('issue_count')
    expect(body).toContain('sample_ids')
  })
})
