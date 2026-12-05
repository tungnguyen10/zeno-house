import type { ContractMoveInStatus, MoveInItemState, MoveInMeter } from '~/types/contract-move-in'
import { formatCurrency } from '~/utils/format/currency'
import { tenantAccountsPath } from '~/utils/routes/context'
import { contractPath } from '~/utils/routes/operational'

export interface MoveInItem {
  key: 'deposit' | 'document' | 'portal' | 'handover'
  state: MoveInItemState
  title: string
  detail: string | null
  href: string | null
  actionLabel: string | null
  downloadDocumentId: string | null
}

const METER_LABELS: Record<MoveInMeter, string> = { electricity: 'Điện', water: 'Nước' }
const MAX_LISTED = 3

// Only pending items carry an action, so done/unavailable rows can never link anywhere.
function item(
  key: MoveInItem['key'],
  state: MoveInItemState,
  title: string,
  detail: string | null = null,
  href: string | null = null,
  actionLabel: string | null = null,
): MoveInItem {
  return {
    key,
    state,
    title,
    detail,
    href: state === 'pending' ? href : null,
    actionLabel: state === 'pending' ? actionLabel : null,
    downloadDocumentId: null,
  }
}

function listMissing(labels: string[]): string {
  const shown = labels.slice(0, MAX_LISTED).join(', ')
  return labels.length > MAX_LISTED
    ? `Còn thiếu: ${shown} và ${labels.length - MAX_LISTED} mục khác`
    : `Còn thiếu: ${shown}`
}

export function buildMoveInItems(status: ContractMoveInStatus): MoveInItem[] {
  const contract = contractPath({ id: status.contractId, contractCode: status.contractCode })
  const { deposit, document, portalAccount, handover } = status
  const money = (value: number | null) => formatCurrency(value ?? 0)

  const depositItem = deposit.state === 'done'
    ? item('deposit', 'done', 'Đã thu đủ tiền cọc', `Đã thu ${money(deposit.received)} / ${money(deposit.agreed)}`)
    : deposit.state === 'pending'
      ? item('deposit', 'pending', 'Thu tiền cọc', `Đã thu ${money(deposit.received)} / ${money(deposit.agreed)} · còn thiếu ${money(deposit.outstanding)}`, `${contract}#payments`, 'Ghi nhận cọc')
      : item('deposit', deposit.state, deposit.state === 'not_required' ? 'Hợp đồng không có tiền cọc' : 'Chưa kiểm tra được tiền cọc')

  let documentItem: MoveInItem
  if (document.state === 'done') {
    documentItem = {
      ...item('document', 'done', document.status === 'signed' ? 'Đã xuất hợp đồng DOCX · đã ký' : 'Đã xuất hợp đồng DOCX'),
      actionLabel: 'Tải DOCX',
      downloadDocumentId: document.documentId,
    }
  }
  else if (document.state === 'pending') {
    documentItem = document.status === 'not_issued'
      ? item('document', 'pending', 'Xuất hợp đồng DOCX', document.missing.length ? listMissing(document.missing.map(m => m.label)) : 'Đủ thông tin để xuất', `${contract}#documents`, 'Mở tài liệu')
      : item('document', 'pending', document.status === 'pending' ? 'Đang tạo file DOCX' : 'Tạo lại file DOCX', null, `${contract}#documents`, 'Mở tài liệu')
  }
  else {
    documentItem = item('document', document.state, 'Bạn không có quyền xem tài liệu hợp đồng')
  }

  const portalItem = portalAccount.state === 'done'
    ? item('portal', 'done', 'Khách đã có tài khoản cổng khách thuê')
    : portalAccount.state === 'pending'
      ? portalAccount.hasAccount
        ? item('portal', 'pending', 'Kiểm tra tài khoản cổng khách thuê', portalAccount.accountStatus === 'disabled' ? 'Tài khoản đang bị khóa' : null, tenantAccountsPath({ q: status.tenantCode }), 'Quản lý tài khoản')
        : item('portal', 'pending', 'Cấp tài khoản cổng khách thuê', null, tenantAccountsPath({ provision: status.tenantCode }), 'Cấp tài khoản')
      : item('portal', portalAccount.state, 'Chủ nhà hoặc quản trị viên cấp tài khoản cổng khách thuê')

  const inventory = handover.inventoryCount > 0 ? `${handover.inventoryCount} món nội thất bàn giao` : 'Không có nội thất bàn giao'
  const handoverItem = handover.state === 'done'
    ? item('handover', 'done', 'Đã ghi số bàn giao', inventory)
    : handover.state === 'not_required'
      ? item('handover', 'not_required', 'Không cần ghi số bàn giao', inventory)
      : item(
          'handover',
          handover.state,
          'Ghi số bàn giao',
          handover.missingMeters.length ? `Thiếu: ${handover.missingMeters.map(m => METER_LABELS[m]).join(', ')}` : null,
          `${contract}#meter-readings`,
          'Ghi số bàn giao',
        )

  return [depositItem, documentItem, portalItem, handoverItem]
}

export function pendingCount(items: MoveInItem[]): number {
  return items.filter(i => i.state === 'pending').length
}
