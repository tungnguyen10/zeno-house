/**
 * Counting fake of the Supabase service-role client for query-budget tests (MM-03).
 *
 * It never filters: a table returns whatever rows the test configured, so tests
 * hand it exactly the page they expect the database to return. It only records
 * which tables and RPCs were touched; round-trips themselves are counted by the
 * real `instrumentQueryBuilder` wrapper in `server/utils/db.ts`.
 */

export interface FakeCall { kind: 'from' | 'rpc', name: string }

/** Ops seen on one chain, so a table can answer differently per query (e.g. `is_hidden`). */
export interface FakeChainOp { method: string, args: unknown[] }

export type FakeTableRows = unknown[] | ((ops: FakeChainOp[]) => unknown[])

/** A fixed count, or one computed from the chain (e.g. the filtered total before `range`). */
export type FakeTableCount = number | ((ops: FakeChainOp[]) => number)

/** Every chain method called, in order, on any table or RPC (MM-G06 "read tools write nothing"). */
export interface FakeOperation { kind: 'from' | 'rpc', name: string, method: string, args: unknown[] }

export interface FakeSupabaseConfig {
  tables?: Record<string, FakeTableRows>
  rpc?: Record<string, unknown>
  counts?: Record<string, FakeTableCount>
}

const CHAIN_METHODS = [
  'select', 'insert', 'update', 'upsert', 'delete',
  'eq', 'neq', 'in', 'or', 'order', 'range', 'limit', 'is', 'not', 'gte', 'lte', 'gt', 'lt', 'ilike', 'contains',
] as const

export function createFakeSupabase(config: FakeSupabaseConfig = {}) {
  const calls: FakeCall[] = []
  const operations: FakeOperation[] = []

  function makeBuilder(kind: FakeCall['kind'], name: string, resolve: (single: boolean, ops: FakeChainOp[]) => { data: unknown, count: number | null }) {
    const ops: FakeChainOp[] = []
    let single = false
    const builder: Record<string, unknown> = {}
    for (const method of CHAIN_METHODS) {
      builder[method] = (...args: unknown[]) => {
        ops.push({ method, args })
        operations.push({ kind, name, method, args })
        return builder
      }
    }
    builder.maybeSingle = () => {
      single = true
      return builder
    }
    builder.single = () => {
      single = true
      return builder
    }
    builder.then = (onFulfilled?: (value: unknown) => unknown, onRejected?: (reason: unknown) => unknown) => {
      const { data, count } = resolve(single, ops)
      return Promise.resolve({ data, error: null, count }).then(onFulfilled, onRejected)
    }
    return builder
  }

  return {
    calls,
    operations,
    from(table: string) {
      calls.push({ kind: 'from', name: table })
      return makeBuilder('from', table, (single, ops) => {
        const configured = config.tables?.[table] ?? []
        const rows = typeof configured === 'function' ? configured(ops) : configured
        const count = config.counts?.[table]
        return {
          data: single ? (rows[0] ?? null) : rows,
          count: typeof count === 'function' ? count(ops) : count ?? rows.length,
        }
      })
    },
    rpc(name: string, args?: unknown) {
      calls.push({ kind: 'rpc', name })
      operations.push({ kind: 'rpc', name, method: 'rpc', args: [args] })
      return makeBuilder('rpc', name, () => ({ data: config.rpc?.[name] ?? null, count: null }))
    },
  }
}

export type FakeSupabase = ReturnType<typeof createFakeSupabase>
