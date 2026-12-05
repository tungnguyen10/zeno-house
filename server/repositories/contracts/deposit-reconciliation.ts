import { db as serverSupabaseClient } from '../../utils/db'
import type { H3Event } from 'h3'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '~/types/database.types'
import type { ContractBrowseRow } from '~/utils/mappers/contracts'
import type { DepositReconciliationRow, DepositReconciliationSubmitResult } from '~/types/deposit-reconciliation'
import type { DepositReconciliationSubmitInput } from '~/utils/validators/deposit-reconciliation'

const RECONCILE_RPC = 'contract_deposit_reconcile'
const SHORTFALL_STATUSES = ['active', 'expired', 'terminated']
const CHAIN_WALK_LIMIT = 50
/** PostgREST caps `.in()` URLs/headers well under this; keep every id-list request small. */
const ID_CHUNK_SIZE = 100
/** PostgREST's `max_rows` (commonly 1000) silently truncates an unpaged select; page past it. */
const PAGE_SIZE = 1000

type DbClient = SupabaseClient<Database>

/** Splits `items` into fixed-size chunks, e.g. for `.in()` filters with large id lists. */
function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = []
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size))
  return chunks
}

/**
 * Runs `fetchPage` once per `ID_CHUNK_SIZE`-sized slice of `ids` and merges the results, so a
 * single `.in()` filter never carries more ids than PostgREST's URL/header limits allow.
 */
async function fetchInChunks<T>(
  ids: string[],
  fetchPage: (idsChunk: string[]) => PromiseLike<{ data: T[] | null; error: unknown }>,
  errorContext: string,
): Promise<T[]> {
  const results: T[] = []
  for (const idsChunk of chunk(ids, ID_CHUNK_SIZE)) {
    const { data, error } = await fetchPage(idsChunk)
    if (error) throwDbError(error, errorContext)
    results.push(...(data ?? []))
  }
  return results
}

/**
 * Pages a base (non-`.in()`) query with `.range()` until a short page confirms the end, so
 * PostgREST's `max_rows` (default 1000) never silently truncates the result set.
 */
async function fetchAllPages<T>(
  fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
  errorContext: string,
): Promise<T[]> {
  const results: T[] = []
  let from = 0
  while (true) {
    const { data, error } = await fetchPage(from, from + PAGE_SIZE - 1)
    if (error) throwDbError(error, errorContext)
    const page = data ?? []
    results.push(...page)
    if (page.length < PAGE_SIZE) break
    from += PAGE_SIZE
  }
  return results
}

function reconcileError(error: { message?: string; code?: string }): never {
  const message = error.message ?? ''
  // The RPC is only added by a later migration; a deployment gap must fail loudly (503),
  // never silently show a stale/empty list.
  if ((error.code === 'PGRST202' || error.code === '42883') && message.includes(RECONCILE_RPC)) {
    throw createError({
      statusCode: 503,
      data: { error: { code: 'DEPOSIT_RECONCILE_NOT_READY', message: 'Chức năng đối soát cọc đang chờ cập nhật cơ sở dữ liệu. Vui lòng thử lại sau.' } },
    })
  }
  if (message === 'DEPOSIT_RECONCILE_EXCEEDS_SHORTFALL') {
    throwConflict('Số tiền vượt phần cọc còn thiếu (có thể vừa có người ghi nhận). Tải lại danh sách và thử lại.', { reason: message })
  }
  if (message === 'DEPOSIT_RECONCILE_CONTRACT_LOCKED' || message === 'CHECKOUT_DEPOSIT_RECEIPT_ALLOCATED') {
    throwConflict('Có hợp đồng đã quyết toán hoặc đã gia hạn, không thể đối soát cọc.', { reason: message })
  }
  if (message === 'DEPOSIT_RECONCILE_CONFLICT') {
    throwConflict('Thao tác này đã được ghi với nội dung khác.', { reason: message })
  }
  if (message === 'DEPOSIT_RECONCILE_ITEMS_INVALID') {
    throw createError({
      statusCode: 400,
      data: { error: { code: 'DEPOSIT_RECONCILE_ITEMS_INVALID', message: 'Danh sách đối soát không hợp lệ.', details: { reason: message } } },
    })
  }
  if (message === 'DEPOSIT_RECONCILE_CONTRACT_NOT_FOUND') {
    throwNotFound('Không tìm thấy hợp đồng.')
  }
  throwDbError(error, RECONCILE_RPC)
}

/**
 * Contracts that already have a settlement statement (via `contract_checkouts`) are locked and
 * must not be offered for reconciliation, mirroring the RPC's `DEPOSIT_RECONCILE_CONTRACT_LOCKED` guard.
 */
async function findSettledContractIds(client: DbClient, contractIds: string[]): Promise<Set<string>> {
  if (contractIds.length === 0) return new Set()
  const checkoutRows = await fetchInChunks<{ id: string; contract_id: string }>(
    contractIds,
    idsChunk => client.from('contract_checkouts').select('id, contract_id').in('contract_id', idsChunk),
    'depositReconciliation.checkouts',
  )
  if (checkoutRows.length === 0) return new Set()

  const statements = await fetchInChunks<{ checkout_id: string }>(
    checkoutRows.map(row => row.id),
    idsChunk => client.from('contract_checkout_statements').select('checkout_id').in('checkout_id', idsChunk),
    'depositReconciliation.statements',
  )
  const statementedCheckoutIds = new Set(statements.map(row => row.checkout_id))

  return new Set(checkoutRows.filter(row => statementedCheckoutIds.has(row.id)).map(row => row.contract_id))
}

/**
 * Agreed deposit = `contract_checkout_sources.approved_amount` for `source_type = 'deposit'` and
 * `payment_id is null` (D-11). A contract with no deposit source row has agreed = 0 and is never listed.
 */
async function findAgreedDeposits(client: DbClient, contractIds: string[]): Promise<Map<string, number>> {
  const map = new Map<string, number>()
  if (contractIds.length === 0) return map
  const rows = await fetchInChunks<{ contract_id: string; approved_amount: number }>(
    contractIds,
    idsChunk => client
      .from('contract_checkout_sources')
      .select('contract_id, approved_amount')
      .in('contract_id', idsChunk)
      .eq('source_type', 'deposit')
      .is('payment_id', null),
    'depositReconciliation.agreedDeposits',
  )
  for (const row of rows) {
    map.set(row.contract_id, (map.get(row.contract_id) ?? 0) + row.approved_amount)
  }
  return map
}

/**
 * For each candidate contract, resolve its full lineage of contract ids by following
 * `previous_contract_id` back to the original contract (there are 0 successors in production
 * today, so most chains are a single id). This mirrors the chain walk the `contract_deposit_received`
 * SQL function performs for the reconciliation RPC.
 */
async function buildDepositChains(client: DbClient, rows: ContractBrowseRow[]): Promise<Map<string, string[]>> {
  const chains = new Map<string, string[]>(rows.map(row => [row.id, [row.id]]))
  const known = new Map<string, string | null>(rows.map(row => [row.id, row.previous_contract_id]))

  let frontier = rows
    .map(row => ({ contractId: row.id, previousId: row.previous_contract_id }))
    .filter((entry): entry is { contractId: string; previousId: string } => entry.previousId !== null)

  let guard = 0
  while (frontier.length > 0 && guard < CHAIN_WALK_LIMIT) {
    guard += 1
    const unresolved = [...new Set(frontier.map(entry => entry.previousId))].filter(id => !known.has(id))
    if (unresolved.length > 0) {
      const rows = await fetchInChunks<{ id: string; previous_contract_id: string | null }>(
        unresolved,
        idsChunk => client.from('contracts').select('id, previous_contract_id').in('id', idsChunk),
        'depositReconciliation.chain',
      )
      for (const row of rows) known.set(row.id, row.previous_contract_id)
    }

    for (const entry of frontier) {
      const chain = chains.get(entry.contractId)
      if (chain && !chain.includes(entry.previousId)) chain.push(entry.previousId)
    }

    frontier = frontier
      .map(entry => ({ contractId: entry.contractId, previousId: known.get(entry.previousId) ?? null }))
      .filter((entry): entry is { contractId: string; previousId: string } => entry.previousId !== null)
  }

  return chains
}

/** Sums `deposit` receipts (`contract_payments`) per contract id, across every chain's ids. */
async function sumDepositReceipts(client: DbClient, chains: Map<string, string[]>): Promise<Map<string, number>> {
  const allIds = [...new Set([...chains.values()].flat())]
  const byContract = new Map<string, number>()
  if (allIds.length === 0) return byContract

  const rows = await fetchInChunks<{ contract_id: string; amount: number }>(
    allIds,
    idsChunk => client
      .from('contract_payments')
      .select('contract_id, amount')
      .in('contract_id', idsChunk)
      .eq('payment_type', 'deposit'),
    'depositReconciliation.receipts',
  )
  for (const row of rows) {
    byContract.set(row.contract_id, (byContract.get(row.contract_id) ?? 0) + row.amount)
  }

  const result = new Map<string, number>()
  for (const [contractId, chain] of chains) {
    let total = 0
    for (const id of chain) total += byContract.get(id) ?? 0
    result.set(contractId, total)
  }
  return result
}

export const DepositReconciliationRepository = {
  async listShortfalls(event: H3Event, buildingIds: string[] | null, buildingId?: string): Promise<DepositReconciliationRow[]> {
    if (buildingIds && buildingIds.length === 0) return []
    const client = await serverSupabaseClient(event)

    let query = client
      .from('contract_browse_rows' as never)
      .select('*')
      .in('status', SHORTFALL_STATUSES)

    if (buildingId) query = query.eq('building_id', buildingId)
    else if (buildingIds) query = query.in('building_id', buildingIds)

    query = query.order('id', { ascending: true })

    const rows = (await fetchAllPages(
      (from, to) => query.range(from, to),
      'depositReconciliation.listShortfalls',
    )) as unknown as ContractBrowseRow[]
    if (rows.length === 0) return []

    const settledIds = await findSettledContractIds(client, rows.map(row => row.id))
    const candidates = rows.filter(row => !settledIds.has(row.id))
    if (candidates.length === 0) return []

    const [agreedByContract, chains] = await Promise.all([
      findAgreedDeposits(client, candidates.map(row => row.id)),
      buildDepositChains(client, candidates),
    ])
    const receivedByContract = await sumDepositReceipts(client, chains)

    const result: DepositReconciliationRow[] = []
    for (const row of candidates) {
      const agreed = agreedByContract.get(row.id) ?? 0
      const received = receivedByContract.get(row.id) ?? 0
      const shortfall = Math.max(agreed - received, 0)
      if (shortfall <= 0) continue
      result.push({
        contractId: row.id,
        contractCode: row.contract_code,
        buildingId: row.building_id,
        buildingName: row.building_name ?? '',
        roomLabel: row.room_number ?? '',
        tenantName: row.tenant_name ?? '',
        startDate: row.start_date,
        status: row.status,
        agreed,
        received,
        shortfall,
      })
    }

    result.sort((a, b) => a.buildingName.localeCompare(b.buildingName, 'vi') || a.contractCode.localeCompare(b.contractCode, 'vi'))
    return result
  },

  /**
   * Batched lookup for the submit path: one chunked `.in('id', ...)` query (instead of a
   * sequential `findById` per item) returning just the fields `submit` needs to scope-check
   * each distinct building before the RPC.
   */
  async findContractsByIds(event: H3Event, ids: string[]): Promise<Map<string, { buildingId: string; status: string }>> {
    const result = new Map<string, { buildingId: string; status: string }>()
    if (ids.length === 0) return result
    const client = await serverSupabaseClient(event)
    const rows = await fetchInChunks<{ id: string; building_id: string; status: string }>(
      ids,
      idsChunk => client.from('contracts').select('id, building_id, status').in('id', idsChunk),
      'depositReconciliation.findContractsByIds',
    )
    for (const row of rows) result.set(row.id, { buildingId: row.building_id, status: row.status })
    return result
  },

  async reconcile(event: H3Event, actorId: string, input: DepositReconciliationSubmitInput): Promise<DepositReconciliationSubmitResult> {
    const client = await serverSupabaseClient(event)
    // Fingerprint on the RPC side covers the raw `p_items` it receives, so the exact item order
    // and shape sent here must match on every retry — never re-sort or otherwise transform it.
    const { data, error } = await client.rpc(RECONCILE_RPC, {
      p_actor_id: actorId,
      p_operation_id: input.operation_id,
      p_items: input.items.map(item => ({ contract_id: item.contract_id, amount: item.amount, paid_at: item.paid_at })),
      p_note: (input.note ?? null) as string, // generated type omits nullability
    })
    if (error) reconcileError(error)

    const result = data as { replayed: boolean; created: Array<{ contract_id: string; payment_id: string; amount: number }> }
    return {
      replayed: result.replayed,
      created: (result.created ?? []).map(item => ({ contractId: item.contract_id, paymentId: item.payment_id, amount: item.amount })),
    }
  },
}
