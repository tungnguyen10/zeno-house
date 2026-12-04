import { describe, expect, it } from 'vitest'
import type { ContractMoveInStatus } from '~/types/contract-move-in'
import { buildMoveInItems, pendingCount } from '~/utils/contracts/move-in-items'

function status(over: Partial<ContractMoveInStatus> = {}): ContractMoveInStatus {
  return {
    contractId: 'c-1', contractCode: 'hd-zh-2026-0001', tenantCode: 'nva-2026-0001',
    deposit: { state: 'pending', agreed: 5_000_000, received: 2_000_000, outstanding: 3_000_000 },
    document: { state: 'pending', status: 'not_issued', documentId: null, missing: [
      { code: 'a', label: 'Họ tên bên cho thuê' }, { code: 'b', label: 'Ngày sinh bên cho thuê' },
      { code: 'c', label: 'Số ngày báo trước' }, { code: 'd', label: 'Số ngày hoàn cọc' },
    ] },
    portalAccount: { state: 'pending', accountStatus: null, hasAccount: false },
    handover: { state: 'pending', missingMeters: ['electricity', 'water'], inventoryCount: 0 },
    checkedAt: '2026-12-04T00:00:00Z',
    ...over,
  }
}

describe('buildMoveInItems', () => {
  it('links every pending item to the place that resolves it', () => {
    const items = buildMoveInItems(status())
    expect(items.map(i => [i.key, i.state, i.href])).toEqual([
      ['deposit', 'pending', '/dashboard/contracts/hd-zh-2026-0001#payments'],
      ['document', 'pending', '/dashboard/contracts/hd-zh-2026-0001#documents'],
      ['portal', 'pending', '/dashboard/settings/tenant-accounts?provision=nva-2026-0001'],
      ['handover', 'pending', '/dashboard/contracts/hd-zh-2026-0001#meter-readings'],
    ])
    expect(items[0]!.detail).toContain('còn thiếu')
    expect(items[1]!.detail).toBe('Còn thiếu: Họ tên bên cho thuê, Ngày sinh bên cho thuê, Số ngày báo trước và 1 mục khác')
    expect(items[3]!.detail).toBe('Thiếu: Điện, Nước')
    expect(pendingCount(items)).toBe(4)
  })

  it('never links or counts done, not-required or unavailable items', () => {
    const items = buildMoveInItems(status({
      deposit: { state: 'not_required', agreed: 0, received: 0, outstanding: 0 },
      document: { state: 'done', status: 'signed', documentId: 'd-2', missing: [] },
      portalAccount: { state: 'unavailable', accountStatus: null, hasAccount: false },
      handover: { state: 'done', missingMeters: [], inventoryCount: 3 },
    }))
    expect(items.every(i => i.href === null)).toBe(true)
    expect(items[1]).toMatchObject({ title: 'Đã xuất hợp đồng DOCX · đã ký', downloadDocumentId: 'd-2' })
    expect(items[2]!.title).toBe('Chủ nhà hoặc quản trị viên cấp tài khoản cổng khách thuê')
    expect(items[3]!.detail).toBe('3 món nội thất bàn giao')
    expect(pendingCount(items)).toBe(0)
  })

  it('shows handover as not required without a link or empty missing list', () => {
    const [, , , handover] = buildMoveInItems(status({ handover: { state: 'not_required', missingMeters: [], inventoryCount: 0 } }))
    expect(handover).toMatchObject({ state: 'not_required', title: 'Không cần ghi số bàn giao', href: null, actionLabel: null })
    const [, , , pending] = buildMoveInItems(status({ handover: { state: 'pending', missingMeters: [], inventoryCount: 0 } }))
    expect(pending.detail).toBeNull()
  })

  it('titles an in-progress DOCX differently from a failed one', () => {
    const doc = (s: 'pending' | 'failed') => buildMoveInItems(status({ document: { state: 'pending', status: s, documentId: 'd-1', missing: [] } }))[1]!
    expect(doc('pending').title).toBe('Đang tạo file DOCX')
    expect(doc('failed').title).toBe('Tạo lại file DOCX')
  })

  it('sends a disabled account to the account list instead of provisioning', () => {
    const [, , portal] = buildMoveInItems(status({ portalAccount: { state: 'pending', accountStatus: 'disabled', hasAccount: true } }))
    expect(portal).toMatchObject({ detail: 'Tài khoản đang bị khóa', href: '/dashboard/settings/tenant-accounts?q=nva-2026-0001', actionLabel: 'Quản lý tài khoản' })
  })
})
