import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const MIGRATION = '20261205090000_qa_building_clone.sql'
const migrationsDir = resolve(process.cwd(), 'supabase/migrations')

const read = (path: string) => {
  try {
    return readFileSync(resolve(process.cwd(), path), 'utf8')
  }
  catch {
    return ''
  }
}

const sql = read(`supabase/migrations/${MIGRATION}`)
const generatedTypes = read('app/types/database.types.ts')
const verification = read('supabase/verification/qa_building_clone.sql')

function stripComments(text: string): string {
  return text.replace(/--[^\n]*/g, '')
}

function cloneBody(): string {
  const start = sql.indexOf('create or replace function public.clone_building_for_qa(')
  if (start < 0) return ''
  const bodyStart = sql.indexOf('$$', start)
  const bodyEnd = sql.indexOf('$$', bodyStart + 2)
  return stripComments(sql.slice(bodyStart, bodyEnd))
}

/** Splits on top-level commas (ignores commas nested in parentheses and quotes). */
function splitTopLevel(text: string): string[] {
  const parts: string[] = []
  let depth = 0
  let quoted = false
  let current = ''
  for (const char of text) {
    if (char === "'") quoted = !quoted
    if (!quoted) {
      if (char === '(') depth++
      else if (char === ')') depth--
      else if (char === ',' && depth === 0) {
        parts.push(current)
        current = ''
        continue
      }
    }
    current += char
  }
  if (current.trim()) parts.push(current)
  return parts.map(part => part.trim()).filter(Boolean)
}

interface TableShape {
  columns: Set<string>
  /** NOT NULL columns without a default: every insert must provide them. */
  required: Set<string>
  generated: Set<string>
}

const CONSTRAINT_START = /^(constraint|unique|check|primary key|foreign key|exclude)\b/i

/** Column shape of each table as defined by every migration before this change, in order. */
function priorSchema(): Map<string, TableShape> {
  const tables = new Map<string, TableShape>()
  const files = readdirSync(migrationsDir).filter(name => name.endsWith('.sql') && name < MIGRATION).sort()
  for (const file of files) {
    const text = stripComments(readFileSync(resolve(migrationsDir, file), 'utf8'))
    const statements = text.split(/;\s*(?:\n|$)/)
    for (const statement of statements) {
      for (const dropped of statement.matchAll(/drop table (?:if exists )?public\.([a-z_]+)/gi)) {
        tables.delete(dropped[1]!.toLowerCase())
      }
      const create = statement.match(/create table (?:if not exists )?public\.([a-z_]+)\s*\(([\s\S]*)\)\s*$/i)
      if (create) {
        const name = create[1]!.toLowerCase()
        if (/if not exists/i.test(statement) && tables.has(name)) continue
        const shape: TableShape = { columns: new Set(), required: new Set(), generated: new Set() }
        for (const definition of splitTopLevel(create[2]!)) {
          if (CONSTRAINT_START.test(definition)) continue
          const column = definition.split(/\s+/)[0]!.toLowerCase()
          shape.columns.add(column)
          if (/not null/i.test(definition) && !/default|primary key/i.test(definition)) shape.required.add(column)
        }
        tables.set(name, shape)
        continue
      }
      const alter = statement.match(/alter table (?:if exists )?(?:only )?(?:public\.)?([a-z_]+)\s+([\s\S]*)$/i)
      if (!alter) continue
      const shape = tables.get(alter[1]!.toLowerCase())
      if (!shape) continue
      for (const action of splitTopLevel(alter[2]!)) {
        const add = action.match(/^add column (?:if not exists )?([a-z_]+)\s+([\s\S]*)$/i)
        if (add) {
          const column = add[1]!.toLowerCase()
          shape.columns.add(column)
          if (/generated always/i.test(add[2]!)) shape.generated.add(column)
          if (/not null/i.test(add[2]!) && !/default/i.test(add[2]!)) shape.required.add(column)
          continue
        }
        const drop = action.match(/^drop column (?:if exists )?([a-z_]+)/i)
        if (drop) {
          shape.columns.delete(drop[1]!.toLowerCase())
          shape.required.delete(drop[1]!.toLowerCase())
          continue
        }
        const rename = action.match(/^rename column ([a-z_]+) to ([a-z_]+)/i)
        if (rename) {
          const [from, to] = [rename[1]!.toLowerCase(), rename[2]!.toLowerCase()]
          shape.columns.delete(from)
          shape.columns.add(to)
          if (shape.required.delete(from)) shape.required.add(to)
          continue
        }
        const setNotNull = action.match(/^alter column ([a-z_]+) set not null/i)
        if (setNotNull) shape.required.add(setNotNull[1]!.toLowerCase())
        const dropNotNull = action.match(/^alter column ([a-z_]+) drop not null/i)
        if (dropNotNull) shape.required.delete(dropNotNull[1]!.toLowerCase())
        const setDefault = action.match(/^alter column ([a-z_]+) set default/i)
        if (setDefault) shape.required.delete(setDefault[1]!.toLowerCase())
      }
    }
  }
  return tables
}

/** Insert columns per public table from the generated (cloud) types; reflects what really exists. */
function generatedInsertColumns(table: string): Set<string> | null {
  const start = generatedTypes.indexOf(`\n      ${table}: {\n        Row: {`)
  if (start < 0) return null
  const insertStart = generatedTypes.indexOf('        Insert: {', start)
  const insertEnd = generatedTypes.indexOf('\n        }', insertStart)
  const block = generatedTypes.slice(insertStart, insertEnd)
  return new Set([...block.matchAll(/^ {10}([a-z_]+)\??:/gm)].map(match => match[1]!))
}

function cloneInserts(): { table: string, columns: string[] }[] {
  return [...cloneBody().matchAll(/insert into public\.([a-z_]+)\s*\(([^)]*)\)/gi)].map(match => ({
    table: match[1]!.toLowerCase(),
    columns: match[2]!.split(',').map(column => column.trim().toLowerCase()).filter(Boolean),
  }))
}

function firstIndex(body: string, pattern: RegExp): number {
  const match = body.match(pattern)
  return match?.index ?? -1
}

describe('QA building clone migration', () => {
  it('runs in one bounded transaction and reloads the API schema', () => {
    expect(sql).toMatch(/^begin;/m)
    expect(sql).toMatch(/set local lock_timeout = '5s';/)
    expect(sql).toMatch(/notify pgrst, 'reload schema';\s*commit;\s*$/)
  })

  it('marks QA buildings with a flag that can never change after creation', () => {
    expect(sql).toMatch(/add column if not exists is_qa boolean not null default false/)
    expect(sql).toMatch(/add column if not exists qa_source_building_id uuid null references public\.buildings\(id\) on delete set null/)
    expect(sql).toMatch(/check \(qa_source_building_id is null or is_qa\)/)
    expect(sql).toMatch(/new\.is_qa is distinct from old\.is_qa[\s\S]*?raise exception 'QA_BUILDING_FLAG_LOCKED'/)
    expect(sql).toMatch(/create trigger buildings_lock_qa_flag\s+before update on public\.buildings\s+for each row execute function public\.buildings_lock_qa_flag\(\)/)
  })

  it('exposes the clone only to service_role as a security definer with an empty search path', () => {
    expect(sql).toMatch(/create or replace function public\.clone_building_for_qa\(\s*p_actor uuid,\s*p_source_building uuid,\s*p_name text,\s*p_idempotency_key uuid\s*\)\s*returns jsonb\s*language plpgsql\s*security definer\s*set search_path = ''/)
    expect(sql).toMatch(/revoke all on function public\.clone_building_for_qa\(uuid, uuid, text, uuid\) from public, anon, authenticated;/)
    expect(sql).toMatch(/grant execute on function public\.clone_building_for_qa\(uuid, uuid, text, uuid\) to service_role;/)
  })

  it('replays the same idempotency key under an advisory lock and rejects a different actor or source', () => {
    const body = cloneBody()
    expect(body).toMatch(/pg_advisory_xact_lock\([\s\S]*?'building\.qa_clone:' \|\| p_idempotency_key::text/)
    expect(body).toMatch(/from public\.audit_operations operation\s+where operation\.idempotency_key = v_key/)
    expect(body).toContain("raise exception 'QA_CLONE_IDEMPOTENCY_CONFLICT'")
    expect(body).toMatch(/'replayed', true/)
  })

  it('validates the QA name and refuses to clone a missing or QA source building', () => {
    const body = cloneBody()
    expect(body).toMatch(/strpos\(v_name, 'QA'\) = 0/)
    expect(body).toContain("raise exception 'QA_CLONE_NAME_INVALID'")
    expect(body).toContain("raise exception 'QA_CLONE_SOURCE_NOT_FOUND'")
    expect(body).toContain("raise exception 'QA_CLONE_SOURCE_IS_QA'")
  })

  it('turns invoice email auto-send off before the first cloned invoice is inserted', () => {
    const body = cloneBody()
    const settings = firstIndex(body, /insert into public\.building_invoice_email_settings/)
    const invoices = firstIndex(body, /insert into public\.invoices\s*\(/)
    expect(settings).toBeGreaterThan(0)
    expect(invoices).toBeGreaterThan(settings)
    expect(body).toMatch(/insert into public\.building_invoice_email_settings \(building_id, auto_send_enabled, updated_by\)\s*values \(v_qa_id, false, p_actor\)/)
  })

  it('never writes notifications, push, email, portal, document or history rows', () => {
    const written = new Set(cloneInserts().map(insert => insert.table))
    for (const table of [
      'building_tenant_notification_settings', 'tenant_notifications', 'tenant_notification_recipients',
      'tenant_push_subscriptions', 'tenant_push_deliveries', 'tenant_announcements',
      'invoice_email_deliveries', 'tenant_user_links', 'contract_documents', 'contract_vehicles',
      'billing_audit_events', 'reserve_fund_transactions', 'reserve_funds', 'building_reserve_fund_rates',
      'contract_checkouts', 'contract_checkout_sources', 'support_requests', 'meter_devices',
      'room_assignments',
    ]) {
      expect(written.has(table), table).toBe(false)
    }
    expect([...written].filter(table => table === 'audit_events')).toHaveLength(1)
  })

  it('copies the building data needed to test billing', () => {
    const written = new Set(cloneInserts().map(insert => insert.table))
    for (const table of [
      'buildings', 'service_catalog', 'building_services', 'building_invoice_profiles',
      'building_contract_profiles', 'building_inventory_templates', 'user_building_assignments', 'rooms',
      'room_inventory_items', 'tenants', 'contracts', 'contract_occupants',
      'contract_services', 'contract_payments', 'contract_inventory_items', 'meter_readings',
      'billing_periods', 'billing_utility_usages', 'billing_incidental_charges', 'invoices',
      'invoice_charges', 'invoice_payments', 'audit_operations',
    ]) {
      expect(written.has(table), table).toBe(true)
    }
  })

  it('creates fake tenants without identity documents and with QA-unique contacts', () => {
    const body = cloneBody()
    const tenantInsert = cloneInserts().find(insert => insert.table === 'tenants')!
    expect(tenantInsert.columns).toEqual(['id', 'full_name', 'phone', 'email', 'code', 'status', 'notes'])
    expect(body).toContain("'QA Người thuê ' || v_tenant.seq")
    expect(body).toMatch(/'qa\+' \|\| v_short \|\| '-' \|\| v_tenant\.seq \|\| '@zenohouse\.invalid'/)
    expect(body).toMatch(/v_phone := '01' \|\|/)
    expect(body).toMatch(/exit when not exists \(select 1 from public\.tenants existing where existing\.phone = v_phone\)/)
  })

  it('clones the contracts used by cloned invoices or incidental charges plus active ones', () => {
    const body = cloneBody()
    expect(body).toMatch(/'contract', contract\.id[\s\S]*?contract\.status = 'active'[\s\S]*?m\.kind = 'invoice'[\s\S]*?m\.kind = 'billing_incidental_charge'/)
  })

  it('inserts closed periods as collecting and closes them only after payments are copied', () => {
    const body = cloneBody()
    expect(body).toMatch(/case when period\.status = 'closed' then 'collecting' else period\.status end/)
    const payments = firstIndex(body, /insert into public\.invoice_payments/)
    const close = firstIndex(body, /update public\.billing_periods qa_period\s+set status = 'closed'/)
    expect(payments).toBeGreaterThan(0)
    expect(close).toBeGreaterThan(payments)
  })

  it('strips checkout ledger links from charges and payments', () => {
    const body = cloneBody()
    expect(body).toMatch(/charge\.metadata - array\['statement_id', 'final_bill_id', 'checkout_id', 'checkout_charge_key', 'checkout_correction_operation_id'\]/)
    expect(body).toMatch(/when charge\.source_type = 'checkout' then null/)
    const paymentInsert = cloneInserts().find(insert => insert.table === 'invoice_payments')!
    expect(paymentInsert.columns).toContain('funding_source')
    expect(paymentInsert.columns).not.toContain('checkout_source_id')
    expect(body).toMatch(/'cash'\s+from public\.invoice_payments payment/)
    expect(body).toMatch(/contract\.status <> 'renewed'/)
  })

  it('aborts when the source changes while it is being copied', () => {
    expect(cloneBody()).toContain("raise exception 'QA_CLONE_SOURCE_CHANGED'")
  })

  it('writes one building.qa_cloned audit row linked to the idempotency marker', () => {
    const body = cloneBody()
    expect(body).toMatch(/insert into public\.audit_events \([\s\S]*?'building\.qa_cloned'/)
    expect(body).toMatch(/insert into public\.audit_operations \([\s\S]*?'building\.qa_cloned'[\s\S]*?'completed'/)
  })

  it('only references columns that exist and provides every required column', () => {
    const schema = priorSchema()
    const inserts = cloneInserts()
    expect(inserts.length).toBeGreaterThan(20)
    for (const { table, columns } of inserts) {
      const shape = schema.get(table)
      expect(shape, table).toBeDefined()
      for (const column of columns) {
        if (table === 'buildings' && ['is_qa', 'qa_source_building_id'].includes(column)) continue
        expect(shape!.columns.has(column), `${table}.${column}`).toBe(true)
        expect(shape!.generated.has(column), `${table}.${column} is generated`).toBe(false)
      }
      for (const column of shape!.required) {
        expect(columns, `${table} requires ${column}`).toContain(column)
      }
    }
  })

  it('only writes tables and columns that exist in the generated cloud schema', () => {
    expect(generatedTypes.length).toBeGreaterThan(0)
    for (const { table, columns } of cloneInserts()) {
      const generated = generatedInsertColumns(table)
      expect(generated, `${table} missing from database.types.ts`).not.toBeNull()
      for (const column of columns) {
        if (table === 'buildings' && ['is_qa', 'qa_source_building_id'].includes(column)) continue
        expect(generated!.has(column), `${table}.${column} missing from database.types.ts`).toBe(true)
      }
    }
    expect(cloneBody()).not.toMatch(/public\.meter_devices/)
  })

  it('never copies free text that may name a real person', () => {
    const body = cloneBody()
    for (const source of [
      'invoice.void_reason', 'payment.delete_reason', 'reading.notes', 'service.notes', 'contract_item.note',
      'utility_usage.note', 'contract.notes', 'incidental.note', 'invoice.notes', 'payment.note',
    ]) {
      expect(body, source).not.toContain(source)
    }
    // Void invoices must keep a non-empty reason (invoices_void_reason_required).
    expect(body).toMatch(/case when invoice\.status = 'void' then 'Bản sao QA' end/)
    expect(body).toMatch(/case when payment\.deleted_at is not null then 'Bản sao QA' end/)
  })

  it('does not depend on columns that exist only in the cloud schema', () => {
    const body = cloneBody()
    for (const column of ['reserve_fund_rate_percent', 'is_adjusted', 'adjustment_reason', 'old_reading', 'new_reading', 'consumption']) {
      expect(body).not.toContain(column)
    }
  })

  it('qualifies the temporary id map and drops it with the transaction', () => {
    const body = cloneBody()
    expect(body).toMatch(/create temporary table if not exists qa_clone_map \([\s\S]*?\) on commit drop;/)
    expect(body).not.toMatch(/(?<!pg_temp\.)\bqa_clone_map\b(?! \()/)
  })
})

describe('schema parser used by the column check', () => {
  it('tracks renames, drops and generated columns from earlier migrations', () => {
    const schema = priorSchema()
    expect(schema.get('contracts')!.columns.has('payment_due_day')).toBe(true)
    expect(schema.get('contracts')!.columns.has('payment_day')).toBe(false)
    expect(schema.get('buildings')!.columns.has('total_rooms')).toBe(false)
    expect(schema.get('invoices')!.generated.has('overdue_date')).toBe(true)
    expect(schema.get('rooms')!.required.has('code')).toBe(true)
    expect(schema.get('meter_readings')!.columns.has('meter_device_id')).toBe(false)
    expect(schema.has('meter_devices')).toBe(false)
    expect(schema.has('room_assignments')).toBe(false)
    expect(generatedInsertColumns('meter_devices')).toBeNull()
    expect(generatedInsertColumns('invoices')!.has('invoice_code')).toBe(true)
  })
})

describe('QA building clone verification script', () => {
  it('is read-only and fails fast', () => {
    expect(verification).toMatch(/^begin;/m)
    expect(verification).toMatch(/set transaction read only;/)
    expect(verification).toMatch(/rollback;\s*$/)
    expect(verification).not.toMatch(/\b(insert into|update public\.|delete from)\b/i)
    expect(verification).toContain('raise exception')
  })

  it('checks the schema objects and the invariants of existing QA buildings', () => {
    expect(verification).toContain('clone_building_for_qa')
    expect(verification).toContain('buildings_lock_qa_flag')
    expect(verification).toContain('invoice_email_deliveries')
    expect(verification).toContain('tenant_notifications')
    expect(verification).toContain('building_tenant_notification_settings')
    expect(verification).toContain('auto_send_enabled')
    expect(verification).toContain('id_number')
  })
})
