import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const raw = readFileSync(
  resolve(__dirname, '../../../supabase/migrations/20261210090000_deposit_held_received_funds.sql'),
  'utf8',
).toLowerCase()

function body(name: string) {
  const start = raw.indexOf(`create or replace function public.${name}(`)
  expect(start, `${name} is replaced`).toBeGreaterThan(-1)
  const next = raw.indexOf('create or replace function', start + 10)
  return raw.slice(start, next === -1 ? undefined : next)
}

describe('deposit held received funds migration', () => {
  it('is one transaction with a lock timeout', () => {
    expect(raw.trimStart().startsWith('begin;')).toBe(true)
    expect(raw).toContain("set local lock_timeout = '5s';")
    expect(raw.trimEnd().endsWith('commit;')).toBe(true)
  })

  it('adds a hardened, service-role-only chain receipt helper', () => {
    const fn = body('contract_deposit_received')
    expect(fn).toContain('create or replace function public.contract_deposit_received(p_contract_id uuid)')
    expect(fn).toContain('security invoker')
    expect(fn).toContain("set search_path = ''")
    expect(fn).toContain('with recursive')
    expect(fn).toContain('previous_contract_id')
    expect(fn).toContain('depth <')
    expect(raw).toContain(
      'revoke all on function public.contract_deposit_received(uuid) from public, anon, authenticated;',
    )
    expect(raw).toContain('grant execute on function public.contract_deposit_received(uuid) to service_role;')
  })

  it('caps only the receipt-less deposit source by received funds', () => {
    const fn = body('contract_checkout_source_balance')
    expect(fn).toContain('public.contract_deposit_received(')
    expect(fn).toContain('least(')
    expect(fn).toContain("source_type = 'deposit'")
    expect(fn).toContain('payment_id is null')
  })

  it('guards receipt edits that would undercut allocated deposit while keeping legacy protections', () => {
    const fn = body('contract_checkout_payment_guard')
    expect(fn).toContain('checkout_deposit_receipt_allocated')
    expect(fn).toContain('checkout_receipt_allocated')
    expect(fn).toContain('checkout_source_receipt_protected')
  })

  it('freezes deposit receipt insert, update and delete once a checkout statement exists', () => {
    const fn = body('contract_checkout_payment_guard')
    const insertBranch = fn.slice(fn.indexOf("if tg_op='insert' then"), fn.indexOf("select * into source"))
    expect(insertBranch).toContain("new.payment_type = 'deposit'")
    expect(insertBranch).toContain('public.contract_checkout_statements')
    expect(insertBranch).toContain('h.contract_id = new.contract_id')
    expect(insertBranch.indexOf('checkout_deposit_receipt_allocated')).toBeLessThan(insertBranch.indexOf('return new;'))
    expect(insertBranch).toContain("old.payment_type = 'deposit'")
    expect(insertBranch).toContain('h.contract_id = old.contract_id')
    expect(insertBranch).toContain("tg_op = 'update' and new.payment_type = 'deposit'")
  })

  it('lets renewal move a zero-held deposit source', () => {
    expect(body('renew_contract_atomic')).toContain(
      "public.contract_checkout_source_balance(s.id) > 0 or (s.source_type = 'deposit' and s.payment_id is null)",
    )
  })

  it('performs no data change outside function bodies', () => {
    const outside = raw.replace(/\$function\$[\s\S]*?\$function\$/g, '').replace(/\$\$[\s\S]*?\$\$/g, '')
    for (const forbidden of ['delete from', 'truncate', 'drop table', 'insert into public.contract_payments', 'update public.contracts']) {
      expect(outside).not.toContain(forbidden)
    }
  })
})
