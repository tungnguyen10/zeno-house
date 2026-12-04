import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const raw = readFileSync(
  resolve(__dirname, '../../../supabase/migrations/20261210110000_deposit_reconcile_and_create_receipt.sql'),
  'utf8',
).toLowerCase()

function body(name: string) {
  const start = raw.indexOf(`create or replace function public.${name}(`)
  expect(start, `${name} is defined`).toBeGreaterThan(-1)
  const next = raw.indexOf('create or replace function', start + 10)
  return raw.slice(start, next === -1 ? undefined : next)
}

describe('deposit reconcile and create receipt migration', () => {
  it('is one transaction with a lock timeout', () => {
    expect(raw.trimStart().startsWith('begin;')).toBe(true)
    expect(raw).toContain("set local lock_timeout = '5s';")
    expect(raw.trimEnd().endsWith('commit;')).toBe(true)
  })

  it('adds a hardened, service-role-only reconcile RPC', () => {
    const fn = body('contract_deposit_reconcile')
    expect(fn).toContain(
      'create or replace function public.contract_deposit_reconcile(p_actor_id uuid, p_operation_id uuid, p_items jsonb, p_note text)',
    )
    expect(fn).toContain('returns jsonb')
    expect(fn).toContain('security invoker')
    expect(fn).toContain("set search_path = ''")
    expect(raw).toContain(
      'revoke all on function public.contract_deposit_reconcile(uuid, uuid, jsonb, text) from public, anon, authenticated;',
    )
    expect(raw).toContain(
      'grant execute on function public.contract_deposit_reconcile(uuid, uuid, jsonb, text) to service_role;',
    )
  })

  it('raises every reconcile error code', () => {
    const fn = body('contract_deposit_reconcile')
    for (const code of [
      'deposit_reconcile_items_invalid',
      'deposit_reconcile_contract_not_found',
      'deposit_reconcile_contract_locked',
      'deposit_reconcile_exceeds_shortfall',
      'deposit_reconcile_conflict',
    ]) {
      expect(fn).toContain(code)
    }
  })

  it('is idempotent, locks contracts in order and writes receipts with audit', () => {
    const fn = body('contract_deposit_reconcile')
    expect(fn).toContain("'contracts.deposit_reconcile:'")
    expect(fn).toContain('pg_advisory_xact_lock')
    expect(fn).toContain('public.audit_operations')
    expect(fn).toContain("'fingerprint'")
    expect(fn).toMatch(/from public\.contracts[\s\S]*order by id[\s\S]*for update/)
    expect(fn).toContain('public.contract_deposit_received(')
    expect(fn).toContain('public.contract_checkout_statements')
    expect(fn).toContain("'contract.deposit_receipt.reconciled'")
    expect(fn).toContain("'deposit'")
  })

  it('per-contract audit row uses correlation id and not the unique operation_id', () => {
    const fn = body('contract_deposit_reconcile')
    const m = fn.match(/insert into public\.audit_events[\s\S]*?values \(([\s\S]*?)jsonb_build_object/)
    expect(m).not.toBeNull()
    expect(m![1]).toMatch(/p_operation_id,\s*null,/)
    expect(m![1]).not.toMatch(/p_operation_id,\s*p_operation_id/)
    expect(body('create_contract_full')).not.toContain('audit_events')
  })

  it('replaces create_contract_full with the live signature and deposit received', () => {
    const fn = body('create_contract_full')
    expect(fn).toContain(
      'create or replace function public.create_contract_full(p_contract jsonb, p_inventory jsonb, p_occupants jsonb, p_vehicles jsonb, p_services jsonb, p_actor_id uuid, p_request_id uuid)',
    )
    expect(fn).toContain("p_contract->>'deposit_received'")
    expect(fn).toContain('contract_deposit_received_invalid')
    expect(fn).toContain('insert into public.contract_payments')
    expect(fn).toContain('thu cọc khi ký hợp đồng')
    expect(raw).not.toContain('grant execute on function public.create_contract_full')
  })

  it('uses production-valid SQL: no schema-qualified greatest/least and no tenant_id on receipts', () => {
    expect(raw).not.toMatch(/pg_catalog\.(greatest|least|coalesce|nullif)\b/)
    const inserts = [...raw.matchAll(/insert into public\.contract_payments\s*\(([^)]*)\)/g)]
    expect(inserts).toHaveLength(2)
    for (const m of inserts) expect(m[1]).not.toContain('tenant_id')
  })

  it('performs no data change outside function bodies', () => {
    const outside = raw.replace(/\$function\$[\s\S]*?\$function\$/g, '').replace(/\$\$[\s\S]*?\$\$/g, '')
    for (const forbidden of ['delete from', 'truncate', 'drop table', 'insert into', 'update public.']) {
      expect(outside).not.toContain(forbidden)
    }
  })

  it('rejects missing item keys and invalid deposit_received', () => {
    const fn = body('contract_deposit_reconcile')
    expect(fn).not.toMatch(/jsonb_typeof\(v_item[^)]*\) <> '/)
    expect(fn.match(/is distinct from '(object|string|number)'/g)).toHaveLength(4)
    const full = body('create_contract_full')
    expect(full).toContain("not in ('number', 'null')")
    expect(full).toContain('trunc(v_deposit_received)')
  })
})
