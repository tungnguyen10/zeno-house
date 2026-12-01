import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import fixture from '../../__fixtures__/tenant-invoice-scope.json'

const dbMock = vi.hoisted(() => vi.fn())
vi.mock('../../../server/utils/db', () => ({ db: dbMock }))

type Row = Record<string, unknown>
type Filter = (row: Row) => boolean

const contractRows: Row[] = fixture.contracts.map(contract => ({
  id: contract.key,
  tenant_id: contract.tenant,
  building_id: 'building',
  contract_code: contract.key,
  start_date: contract.startDate,
  end_date: contract.endDate,
  monthly_rent: 0,
  deposit: 0,
  payment_due_day: null,
  occupant_count: 1,
  discount_amount: 0,
  surcharge_amount: 0,
  status: contract.status,
  tenants: { full_name: null },
  rooms: { room_number: 'R', buildings: { name: 'B', payment_due_day: null } },
}))
const occupantRows: Row[] = fixture.occupants.map(occupant => ({
  tenant_id: occupant.tenant,
  move_in_date: occupant.moveInDate,
  move_out_date: occupant.moveOutDate,
  contracts: contractRows.find(contract => contract.id === occupant.contract) ?? null,
}))

function read(row: Row, column: string): unknown {
  const [head, tail] = column.split('.') as [string, string | undefined]
  if (!tail) return row[head]
  return (row[head] as Row | null)?.[tail]
}

/** Minimal PostgREST emulator for the filters TenantHousingRepository.resolveActive uses. */
function fakeClient() {
  return {
    from(table: string) {
      const filters: Filter[] = []
      let orderColumn: string | null = null
      let ascending = true
      let limit = Number.POSITIVE_INFINITY
      const source = table === 'contracts' ? contractRows : table === 'contract_occupants' ? occupantRows : null
      if (!source) throw new Error(`Unexpected table ${table}`)
      const query = {
        select: () => query,
        eq: (column: string, value: unknown) => (filters.push(row => read(row, column) === value), query),
        lte: (column: string, value: string) => (filters.push(row => String(read(row, column)) <= value), query),
        gte: (column: string, value: string) => (filters.push(row => String(read(row, column)) >= value), query),
        is: (column: string, value: null) => (filters.push(row => read(row, column) === value), query),
        order: (column: string, options: { ascending: boolean }) => {
          orderColumn = column
          ascending = options.ascending
          return query
        },
        limit: (count: number) => ((limit = count), query),
        maybeSingle: async () => {
          const rows = source
            // `contracts!inner(...)` drops occupancy rows without a matching contract.
            .filter(row => table !== 'contract_occupants' || row.contracts)
            .filter(row => filters.every(filter => filter(row)))
          if (orderColumn) {
            const column = orderColumn
            rows.sort((left, right) => String(read(left, column)).localeCompare(String(read(right, column))) * (ascending ? 1 : -1))
          }
          const limited = rows.slice(0, limit)
          if (limited.length > 1) return { data: null, error: { message: 'multiple rows' } }
          return { data: limited[0] ?? null, error: null }
        },
      }
      return query
    },
  }
}

describe('tenant invoice scope parity fixture', () => {
  beforeEach(() => {
    vi.resetModules()
    dbMock.mockImplementation(() => fakeClient())
  })

  it.each(fixture.cases)('$name', async (testCase) => {
    const { resolveTenantInvoiceScope } = await import('../../../server/services/tenant-portal/invoice-scope')
    const invoice = fixture.invoices.find(item => item.key === testCase.invoice)!
    const scope = await resolveTenantInvoiceScope({ context: {} } as never, testCase.tenant, fixture.asOf)

    // Mirrors InvoiceRepository.findCrossPeriodById scope filtering.
    const readable = scope.contractId
      ? invoice.contract === scope.contractId
      : invoice.tenant === scope.tenantId

    expect(readable).toBe(testCase.expected)
  })

  it('keeps the SQL parity verification generated from the same fixture', () => {
    expect(() => execFileSync(process.execPath, [
      'scripts/generate-tenant-invoice-scope-sql-fixture.mjs', '--check',
    ], { cwd: process.cwd(), encoding: 'utf8' })).not.toThrow()
    const sql = readFileSync(resolve(process.cwd(), 'supabase/verification/tenant_invoice_scope_parity.sql'), 'utf8')
    expect(sql).toMatch(/^begin;/m)
    expect(sql).toContain('public.tenant_can_read_invoice(')
    expect(sql).toContain('raise exception')
    expect(sql).toMatch(/^rollback;/m)
    expect(sql).not.toMatch(/^commit;/m)
  })
})
