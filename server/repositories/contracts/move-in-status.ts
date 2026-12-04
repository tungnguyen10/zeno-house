import type { H3Event } from 'h3'
import type { MoveInMeter } from '~/types/contract-move-in'
import { db } from '../../utils/db'

const RECEIVED_RPC = 'contract_deposit_received'

export const ContractMoveInRepository = {
  /** D-11 received chain for one contract; `null` when the function is not deployed yet. */
  async depositReceived(event: H3Event, contractId: string): Promise<number | null> {
    const { data, error } = await db(event).rpc(RECEIVED_RPC as never, { p_contract_id: contractId } as never)
    if (error) {
      const { code, message } = error as { code?: string; message?: string }
      if ((code === '42883' || code === 'PGRST202') && String(message ?? '').includes(RECEIVED_RPC)) return null
      throwDbError(error, 'contracts.moveIn.depositReceived')
    }
    return Number(data ?? 0)
  },

  async handoverInMeters(event: H3Event, contractId: string): Promise<MoveInMeter[]> {
    const { data, error } = await db(event)
      .from('meter_readings')
      .select('meter_type')
      .eq('contract_id', contractId)
      .eq('reading_type', 'handover_in')
    if (error) throwDbError(error, 'contracts.moveIn.handoverInMeters')
    const meters = new Set((data ?? []).map(row => row.meter_type))
    return (['electricity', 'water'] as const).filter(meter => meters.has(meter))
  },

  async inventoryCount(event: H3Event, contractId: string): Promise<number> {
    const { count, error } = await db(event)
      .from('contract_inventory_items')
      .select('id', { count: 'exact', head: true })
      .eq('contract_id', contractId)
    if (error) throwDbError(error, 'contracts.moveIn.inventoryCount')
    return count ?? 0
  },
}
