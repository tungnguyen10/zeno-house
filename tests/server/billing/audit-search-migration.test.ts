import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// Static checks only; supabase/tests/billing-audit-search-page.sql proves the behavior on a database.
const read = (path: string) => readFileSync(resolve(__dirname, '../../..', path), 'utf8')
  .toLowerCase().replace(/--.*$/gm, '').replace(/\s+/g, ' ')
const SIGNATURE = 'public.billing_audit_search_page( uuid, uuid[], text[], timestamptz, timestamptz, uuid, timestamptz, uuid, text, integer )'

describe('billing audit search migration', () => {
  const sql = () => read('supabase/migrations/20261231150000_billing_audit_search_page_definer.sql')

  it('runs the search as its owner, because service_role cannot read auth.users', () => {
    expect(sql()).toContain(`alter function ${SIGNATURE} security definer;`)
    expect(sql()).toContain(`alter function ${SIGNATURE} set search_path = '';`)
  })

  it('keeps the function callable by service_role only', () => {
    expect(sql()).toContain(`revoke all on function ${SIGNATURE} from public, anon, authenticated;`)
    expect(sql()).toContain(`grant execute on function ${SIGNATURE} to service_role;`)
  })

  it('grants nothing on the auth schema', () => {
    expect(sql()).not.toMatch(/grant[^;]*\bauth\b/)
  })
})
