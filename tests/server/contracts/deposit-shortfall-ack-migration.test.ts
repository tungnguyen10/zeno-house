import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const raw = readFileSync(
  resolve(__dirname, '../../../supabase/migrations/20261210100000_deposit_shortfall_ack.sql'),
  'utf8',
).toLowerCase()

function body(name: string) {
  const start = raw.indexOf(`create or replace function public.${name}(`)
  expect(start, `${name} is defined`).toBeGreaterThan(-1)
  const next = raw.indexOf('create or replace function', start + 10)
  return raw.slice(start, next === -1 ? undefined : next)
}

const newKeys = ["'depositagreed'", "'depositreceived'", "'depositshortfall'", "'depositshortfallack'"]

describe('deposit shortfall acknowledgement migration', () => {
  it('is one transaction with a lock timeout', () => {
    expect(raw.trimStart().startsWith('begin;')).toBe(true)
    expect(raw).toContain("set local lock_timeout = '5s';")
    expect(raw.trimEnd().endsWith('commit;')).toBe(true)
  })

  it('creates an append-only, RLS-protected acknowledgement table', () => {
    const start = raw.indexOf('create table public.contract_deposit_shortfall_acks')
    expect(start).toBeGreaterThan(-1)
    const ddl = raw.slice(start, raw.indexOf(');', start))
    for (const column of [
      'id uuid primary key default gen_random_uuid()',
      'contract_id uuid not null references public.contracts(id) on delete restrict',
      'amount numeric not null check (amount > 0)',
      'reason text not null check (length(btrim(reason)) between 1 and 500)',
      'operation_id uuid not null unique',
      'acknowledged_by uuid not null',
      'created_at timestamptz not null default clock_timestamp()',
    ]) {
      expect(ddl).toContain(column)
    }
    expect(raw).toContain('alter table public.contract_deposit_shortfall_acks enable row level security;')
    expect(raw).toContain(
      'revoke all on table public.contract_deposit_shortfall_acks from public, anon, authenticated;',
    )
    expect(raw).toContain('grant select, insert on table public.contract_deposit_shortfall_acks to service_role;')
    expect(raw).toContain(
      'revoke all on function public.contract_deposit_shortfall_ack_immutable() from public, anon, authenticated;',
    )
    expect(raw).toContain('before update or delete on public.contract_deposit_shortfall_acks')
    expect(body('contract_deposit_shortfall_ack_immutable')).toContain("raise exception 'checkout_deposit_ack_immutable'")
  })

  it('adds a hardened, service-role-only acknowledgement RPC', () => {
    const fn = body('contract_checkout_ack_deposit_shortfall')
    expect(fn).toMatch(
      /contract_checkout_ack_deposit_shortfall\(\s*p_contract_id uuid,\s*p_actor_id uuid,\s*p_operation_id uuid,\s*p_amount numeric,\s*p_reason text\s*\) returns jsonb/,
    )
    expect(fn).toContain('security invoker')
    expect(fn).toContain("set search_path = ''")
    for (const code of [
      'checkout_deposit_ack_conflict',
      'checkout_deposit_shortfall_none',
      'checkout_deposit_shortfall_changed',
      'checkout_deposit_ack_reason_required',
      'checkout_draft_required',
      'checkout_already_confirmed',
    ]) {
      expect(fn).toContain(code)
    }
    expect(fn).toContain('public.contract_deposit_received(')
    expect(fn).toContain('public.contract_checkout_audit(')
    expect(fn).toContain("'contract.checkout.deposit_shortfall_acknowledged'")

    // The replay/conflict lookup by operation_id must be re-checked after the
    // contract `for update` lock, so a concurrent first-time caller that committed
    // while we waited on the lock is replayed/rejected instead of hitting a raw
    // 23505 unique-violation on operation_id.
    const lookupPattern = /where operation_id = p_operation_id/g
    const lookupMatches = [...fn.matchAll(lookupPattern)]
    expect(lookupMatches.length).toBeGreaterThanOrEqual(2)
    const lockIndex = fn.indexOf('for update;')
    expect(lockIndex).toBeGreaterThan(-1)
    expect(lookupMatches[1]!.index).toBeGreaterThan(lockIndex)
    expect(raw).toContain(
      'revoke all on function public.contract_checkout_ack_deposit_shortfall(uuid, uuid, uuid, numeric, text) from public, anon, authenticated;',
    )
    expect(raw).toContain(
      'grant execute on function public.contract_checkout_ack_deposit_shortfall(uuid, uuid, uuid, numeric, text) to service_role;',
    )
  })

  it('adds the reconciliation blocker and deposit keys to preview, keeping existing keys', () => {
    const fn = body('contract_checkout_preview')
    expect(fn).toContain('checkout_deposit_reconciliation_required')
    expect(fn).toContain("if h.financial_mode='settlement' and dep_shortfall>0")
    for (const key of [...newKeys, "'depositheld'", "'refunddue'", "'snapshothash'"]) expect(fn).toContain(key)
  })

  it('adds the deposit keys to get without the blocker', () => {
    const fn = body('contract_checkout_get')
    for (const key of newKeys) expect(fn).toContain(key)
    expect(fn).not.toContain('checkout_deposit_reconciliation_required')
  })

  it('performs no data change outside the acknowledgement insert and audit call', () => {
    const outside = raw.replace(/\$function\$[\s\S]*?\$function\$/g, '').replace(/\$\$[\s\S]*?\$\$/g, '')
    for (const forbidden of ['update public.', 'delete from', 'insert into', 'truncate', 'drop table']) {
      expect(outside).not.toContain(forbidden)
    }
    const inside = raw.match(/\$function\$[\s\S]*?\$function\$/g)!.join('\n')
    expect(inside.match(/insert into public\.[a-z_]+/g)).toEqual(['insert into public.contract_deposit_shortfall_acks'])
    expect(inside).not.toMatch(/update public\.|delete from/)
  })
})
