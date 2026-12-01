import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const migration = readFileSync('supabase/migrations/20261130090000_tenant_support_invoice_context.sql', 'utf8')
const verification = readFileSync('supabase/verification/tenant_support_invoice_context.sql', 'utf8')

// Source release contract only. The rollback fixture must still run against
// the actual migrated cloud schema before claiming database verification.
describe('support invoice association SQL release contract', () => {
  it('requires closed browser access before adding the nullable relation', () => {
    expect(migration.indexOf('SUPPORT_INVOICE_PRIVACY_PREREQUISITE_MISSING')).toBeLessThan(migration.indexOf('add column invoice_id'))
    expect(migration).toContain("array['contracts', 'contract_occupants', 'invoices']")
    expect(migration).toContain("has_any_column_privilege(v_role, 'public.support_requests', 'INSERT')")
    expect(migration).toMatch(/add column invoice_id uuid references public\.invoices\(id\) on delete restrict/)
    expect(migration).toContain('where invoice_id is not null')
    expect(migration).not.toMatch(/invoice_id uuid not null|update public\.support_requests/i)
    expect(migration).not.toMatch(/grant\s+(?:select|insert|update|delete|all)[^;]+to\s+(?:public|anon|authenticated)/i)
  })

  it('binds the receiving context to the invoice period and freezes authorization fields without imposing primary ownership', () => {
    expect(migration).toContain('invoice.contract_id = new.contract_id')
    expect(migration).toContain('period.building_id = new.building_id')
    expect(migration).toContain('contract.building_id = new.building_id')
    expect(migration).toContain('SUPPORT_REQUEST_INVOICE_CONTEXT_IMMUTABLE')
    expect(migration).not.toContain('invoice.tenant_id = new.tenant_id')
    expect(migration).toMatch(/security invoker set search_path = ''/)
    expect(migration).toContain('before insert or update of invoice_id, tenant_id, contract_id, building_id')
  })

  it('preserves both RPCs and includes rollback-only integrity, privilege and finance checks', () => {
    expect(migration).toContain('SUPPORT_INVOICE_REPLY_PREREQUISITE_MISSING')
    expect(migration).not.toMatch(/(?:drop|create|replace) function public\.update_tenant_support_request_status_with_audit/)
    expect(verification).toMatch(/begin;/)
    expect(verification).toMatch(/rollback;/)
    expect(verification).not.toMatch(/^commit;/m)
    for (const gate of [
      'VERIFY_PRIVATE_READ_GRANTS_RESTORED', 'VERIFY_BROWSER_REQUEST_WRITES_NOT_REVOKED',
      'VERIFY_SUPPORT_FUNCTION_ACL_INVALID', 'VERIFY_CROSS_BUILDING_INVOICE_ACCEPTED',
      'VERIFY_INVOICE_CONTEXT_DETACHED', 'VERIFY_LEGACY_REQUEST_BACKFILLED',
      'VERIFY_LINKED_REPLY_CHANGED_CONTEXT', 'VERIFY_LEGACY_RPC_CHANGED_CONTEXT',
      'VERIFY_INVOICE_FINANCES_CHANGED', 'VERIFY_PROFILE_CHANGED', 'VERIFY_DIRECT_INVOICE_REQUEST_ACCEPTED',
    ]) expect(verification).toContain(gate)
    expect(verification).not.toMatch(/(?:insert into|update|delete from)\s+auth\.users/i)
    expect(verification).toMatch(/select true as tenant_support_invoice_context_verified;\s*rollback;\s*$/)
  })
})
