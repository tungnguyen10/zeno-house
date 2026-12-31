import type { FakeChainOp } from './fake-supabase'

type Row = Record<string, unknown>

function column(row: Row, path: string): unknown {
  let current: unknown = row
  for (const key of path.split('.')) {
    if (current === null || typeof current !== 'object') return undefined
    current = (current as Row)[key]
  }
  return current
}

function coerce(value: unknown, raw: string): unknown {
  return typeof value === 'number' ? Number(raw) : raw
}

function compare(op: string, value: unknown, raw: string): boolean {
  switch (op) {
    case 'eq': return value === coerce(value, raw) || String(value) === raw
    case 'neq': return !(value === coerce(value, raw) || String(value) === raw)
    case 'lt': return value != null && (value as number | string) < (coerce(value, raw) as number | string)
    case 'lte': return value != null && (value as number | string) <= (coerce(value, raw) as number | string)
    case 'gt': return value != null && (value as number | string) > (coerce(value, raw) as number | string)
    case 'gte': return value != null && (value as number | string) >= (coerce(value, raw) as number | string)
    case 'is': return raw === 'null' ? value == null : String(value) === raw
    default: throw new Error(`postgrest-eval: unsupported operator "${op}"`)
  }
}

/** Splits on top-level commas, ignoring commas inside parentheses. */
function splitTop(source: string): string[] {
  const parts: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < source.length; i++) {
    const ch = source[i]
    if (ch === '(') depth++
    else if (ch === ')') depth--
    else if (ch === ',' && depth === 0) {
      parts.push(source.slice(start, i))
      start = i + 1
    }
  }
  parts.push(source.slice(start))
  return parts.filter(Boolean)
}

function matchBranch(row: Row, branch: string): boolean {
  const and = /^and\((.*)\)$/.exec(branch)
  if (and) return splitTop(and[1]!).every(part => matchBranch(row, part))
  const match = /^([\w.]+)\.(\w+)\.(.*)$/.exec(branch)
  if (!match) throw new Error(`postgrest-eval: cannot parse "${branch}"`)
  const [, col, op, raw] = match as unknown as [string, string, string, string]
  const value = column(row, col)
  if (op === 'in') {
    const list = /^\((.*)\)$/.exec(raw)
    if (!list) throw new Error(`postgrest-eval: bad in list "${raw}"`)
    return list[1]!.split(',').some(item => String(value) === item)
  }
  return compare(op, value, raw)
}

/** Applies a recorded fake-supabase chain to rows the way PostgREST would (test-only subset). */
export function applyPostgrestOps(rows: Row[], ops: FakeChainOp[]): Row[] {
  let result = rows
  for (const { method, args } of ops) {
    switch (method) {
      case 'select': case 'order': case 'limit': break
      case 'range': {
        const [from, to] = args as [number, number]
        result = result.slice(from, to + 1)
        break
      }
      case 'in': {
        const [col, values] = args as [string, unknown[]]
        result = result.filter(row => values.includes(column(row, col)))
        break
      }
      case 'or': {
        const branches = splitTop(String(args[0]))
        result = result.filter(row => branches.some(branch => matchBranch(row, branch)))
        break
      }
      case 'ilike': {
        // Exact pattern only (no `%`/`_` wildcards), with PostgREST backslash escapes undone.
        const [col, pattern] = args as [string, string]
        const literal = String(pattern).replace(/\\(.)/g, '$1').toLowerCase()
        result = result.filter(row => String(column(row, col) ?? '').toLowerCase() === literal)
        break
      }
      case 'eq': case 'neq': case 'lt': case 'lte': case 'gt': case 'gte': case 'is': {
        const [col, value] = args as [string, unknown]
        result = result.filter(row => compare(method, column(row, col), String(value)))
        break
      }
      default:
        throw new Error(`postgrest-eval: unsupported method "${method}"`)
    }
  }
  return result
}
