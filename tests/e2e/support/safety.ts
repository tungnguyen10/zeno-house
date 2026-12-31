import { randomBytes } from 'node:crypto'

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1'])

/**
 * Specs that write data run only against the local app that Playwright started itself with a forced
 * non-production NUXT_DEPLOYMENT_ENV (playwright.config.ts), where the write guard limits writes to
 * QA buildings. A server started elsewhere (E2E_SKIP_WEBSERVER) may run with the guard off.
 */
export function assertLocalBaseUrl(url: string, env: Record<string, string | undefined> = process.env): void {
  const { hostname } = new URL(url)
  if (!LOCAL_HOSTS.has(hostname)) {
    throw new Error(`E2E ghi dữ liệu chỉ chạy trên localhost, không chạy trên ${hostname}.`)
  }
  if (env.E2E_SKIP_WEBSERVER) {
    throw new Error('E2E ghi dữ liệu không chạy với E2E_SKIP_WEBSERVER: chỉ server do Playwright khởi động mới chắc chắn bật cơ chế chặn ghi.')
  }
}

export interface BuildingLite {
  id: string
  name: string
  isQa: boolean
  isHidden?: boolean
}

export function pickQaBuilding(buildings: BuildingLite[], overrideId?: string): { id: string, name: string } {
  let chosen: BuildingLite
  if (overrideId) {
    const found = buildings.find(b => b.id === overrideId)
    if (!found) throw new Error(`E2E_QA_BUILDING_ID: không tìm thấy toà ${overrideId}.`)
    if (!found.isQa) throw new Error(`E2E_QA_BUILDING_ID: toà "${found.name}" không phải toà QA.`)
    chosen = found
  }
  else {
    const qa = buildings.filter(b => b.isQa)
    if (qa.length !== 1) {
      throw new Error(`Cần đúng một toà QA, đang thấy ${qa.length}. Đặt E2E_QA_BUILDING_ID để chọn toà.`)
    }
    chosen = qa[0]!
  }
  // Contract and room lists skip hidden buildings, so tests could never see its data.
  if (chosen.isHidden) {
    throw new Error(`Toà QA "${chosen.name}" đang bị ẩn. Bỏ ẩn toà này trong màn Toà nhà rồi chạy lại.`)
  }
  return { id: chosen.id, name: chosen.name }
}

export interface OccupantLite {
  tenantId: string
  role: 'primary' | 'roommate'
  moveOutDate: string | null
}

export interface E2eContractPick {
  contractId: string
  primaryTenantId: string
  roommateTenantId: string
}

/** The primary tenant is the contract's own tenant; occupants list only the people living with them. */
export function pickContractWithRoommate(
  contracts: { id: string, tenantId: string }[],
  occupants: Record<string, OccupantLite[]>,
): E2eContractPick {
  for (const contract of contracts) {
    const roommate = (occupants[contract.id] ?? []).find(o =>
      o.role === 'roommate' && o.moveOutDate === null && o.tenantId !== contract.tenantId)
    if (roommate) {
      return { contractId: contract.id, primaryTenantId: contract.tenantId, roommateTenantId: roommate.tenantId }
    }
  }
  const rows = Object.values(occupants).flat()
  const roommates = rows.filter(o => o.role === 'roommate')
  const movedOut = roommates.filter(o => o.moveOutDate !== null).length
  throw new Error(`Toà QA cần một hợp đồng đang hiệu lực có ít nhất một người ở ghép chưa dọn đi (đã xem ${contracts.length} hợp đồng, ${rows.length} dòng người ở, ${roommates.length} người ở ghép, ${movedOut} đã dọn đi).`)
}

export const E2E_ACCOUNTS = {
  admin: 'zeno-e2e-admin@example.com',
  manager: 'zeno-e2e-manager@example.com',
  primary: 'zeno-e2e-primary@example.com',
  roommate: 'zeno-e2e-roommate@example.com',
} as const

export type E2eRole = keyof typeof E2E_ACCOUNTS

export function generatePassword(): string {
  return randomBytes(18).toString('base64url')
}

export function mergeEnvFile(existing: string, values: Record<string, string>): string {
  const entries = new Map<string, string>()
  for (const line of existing.split('\n')) {
    const index = line.indexOf('=')
    if (index > 0 && !line.trimStart().startsWith('#')) entries.set(line.slice(0, index), line.slice(index + 1))
  }
  for (const [key, value] of Object.entries(values)) entries.set(key, value)
  return [...entries].map(([key, value]) => `${key}=${value}`).join('\n') + '\n'
}
