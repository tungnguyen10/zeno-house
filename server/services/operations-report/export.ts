import type { H3Event } from 'h3'
import ExcelJS from 'exceljs'
import type { AuthUser } from '~/types/auth'
import type { OperationsReportViewQuery } from '~/utils/validators/operations-report'
import {
  EXPENSE_CATEGORY_LABELS,
  FIXED_COST_CATEGORY_LABELS,
} from '~/utils/constants/operations-report'
import { slugifyName } from '~/utils/format/slug'
import {
  MONEY_FORMAT,
  alignRightCells,
  styleDateRow,
  styleMetaRow,
  styleSectionRow,
  styleTableRow,
  styleTitleRow,
  viExportDate,
} from '../../utils/excel'
import { BuildingRepository } from '../../repositories/buildings'
import { OperationsReportService } from './report'
import { assertBuildingScope, assertReportingScopeAllowed } from '../../utils/scope'

const COL_COUNT = 5

function periodSlug(query: OperationsReportViewQuery): string {
  return `${query.period_year}-${String(query.period_month).padStart(2, '0')}`
}

function periodTitle(query: OperationsReportViewQuery): string {
  return `${String(query.period_month).padStart(2, '0')}/${query.period_year}`
}

function addSectionTitle(sheet: ExcelJS.Worksheet, title: string) {
  const row = sheet.addRow([title])
  sheet.mergeCells(row.number, 1, row.number, COL_COUNT)
  styleSectionRow(row, COL_COUNT)
}

function addMoneyRow(sheet: ExcelJS.Worksheet, label: string, amount: number, note = '') {
  const row = sheet.addRow(['', label, amount, note, ''])
  row.getCell(3).numFmt = MONEY_FORMAT
  styleTableRow(row, false, COL_COUNT)
  alignRightCells(row, 3, 3)
}

export const OperationsReportExportService = {
  async buildWorkbook(
    event: H3Event,
    user: AuthUser,
    query: OperationsReportViewQuery,
  ): Promise<{ buffer: Buffer, fileName: string }> {
    if (!can(user, 'operations-report.export')) throwForbidden('Không có quyền xuất báo cáo vận hành')
    assertReportingScopeAllowed(user, query.data_scope)

    const building = await BuildingRepository.findById(event, query.building_id)
    if (!building) throwNotFound('Không tìm thấy tòa nhà')
    await assertBuildingScope(event, user, query.building_id, 'read')

    const report = await OperationsReportService.getReport(event, user, query)

    const wb = new ExcelJS.Workbook()
    wb.creator = 'Zeno House'
    wb.created = new Date()

    const sheet = wb.addWorksheet('Báo cáo vận hành')
    sheet.columns = [
      { key: 'index', width: 8 },
      { key: 'label', width: 34 },
      { key: 'amount', width: 18, style: { numFmt: MONEY_FORMAT } },
      { key: 'note', width: 34 },
      { key: 'extra', width: 18 },
    ]

    sheet.mergeCells('A1:E1')
    const qaSuffix = report.isQaBuilding ? ' — DỮ LIỆU QA' : ''
    sheet.getCell('A1').value = `BÁO CÁO VẬN HÀNH ${periodTitle(query)}${qaSuffix}`
    styleTitleRow(sheet.getRow(1), 18)
    sheet.getRow(1).height = 34

    sheet.mergeCells('A2:E2')
    sheet.getCell('A2').value = building.name
    styleMetaRow(sheet.getRow(2), 16)
    sheet.getRow(2).height = 28

    const generatedRow = sheet.addRow([viExportDate()])
    sheet.mergeCells(generatedRow.number, 1, generatedRow.number, COL_COUNT)
    styleDateRow(generatedRow)

    addSectionTitle(sheet, 'Tổng quan')
    const overviewRows: Array<[string, number]> = [
      ['Doanh thu phát hành', report.metrics.issuedRevenue],
      ['Tổng doanh thu vận hành', report.metrics.totalOperatingRevenue],
      ['Đã thu từ hóa đơn của kỳ', report.metrics.collectedCash],
      ['Thu khác của tòa nhà', report.metrics.otherIncomeTotal],
      ['Thu khác vào lợi nhuận', report.metrics.otherIncomeProfitTotal],
      ['Thu khác vào quỹ dự phòng', report.metrics.otherIncomeReserveTotal],
      ['Tổng đã thu của kỳ', report.metrics.totalCollectedCash],
      ['Cấn trừ tiền có sẵn', report.metrics.settlementAllocationTotal],
      ['Đã hoàn tiền', report.metrics.refundTotal],
      ['Công nợ', report.metrics.debt],
      ['Tổng chi phí cố định', report.metrics.fixedCostTotal],
      ['Tổng chi phí tháng', report.metrics.monthlyExpenseTotal],
      ['Chi phí trả trước phân bổ', report.metrics.prepaidAllocationTotal],
      ['Tổng chi phí', report.metrics.totalExpense],
      ['Lợi nhuận theo doanh thu', report.metrics.profitByRevenue],
      ['Lợi nhuận theo tiền thu', report.metrics.profitByCash],
    ]
    overviewRows.forEach(([label, amount]) => addMoneyRow(
      sheet, label, amount,
      label === 'Lợi nhuận theo tiền thu' ? 'Loại trừ khoản thu phân bổ vào quỹ' : '',
    ))

    sheet.addRow([])
    addSectionTitle(sheet, 'Thu tiền, dòng tiền và tiền cọc')
    if (report.finance) {
      const f = report.finance
      const notReceipt = 'Không phải khoản thu mới'
      const financeRows: Array<[string, number, string]> = [
        ['Thu tiền hóa đơn của kỳ', f.collection.cash, 'Tiền khách trả cho hóa đơn kỳ này'],
        ['Cấn trừ từ tiền cọc', f.collection.depositOffset, notReceipt],
        ['Cấn trừ tiền có sẵn khác', f.collection.creditOffset, notReceipt],
        ['Còn nợ', f.collection.outstanding, ''],
        ['Thu hóa đơn trong tháng', f.cashFlow.invoiceCash, 'Theo ngày thu, mọi kỳ hóa đơn'],
        ['Thu tiền cọc trong tháng', f.cashFlow.depositReceipts, ''],
        ['Thu khác theo hợp đồng', f.cashFlow.otherContractReceipts, 'Trả trước, khoản khác'],
        ['Thu khác của tòa nhà', f.cashFlow.otherIncome, 'Gồm khoản vào quỹ dự phòng'],
        ['Đã hoàn tiền', f.cashFlow.refunds, ''],
        ['Dòng tiền ròng', f.cashFlow.net, 'Tổng thu trừ hoàn tiền; chưa trừ chi phí'],
        ['Cọc nhận trong tháng', f.deposit.received, ''],
        ['Cọc cấn trừ vào hóa đơn', f.deposit.appliedToCharges, ''],
        ['Cọc đã hoàn', f.deposit.refunded, ''],
        ['Cọc đang giữ', f.deposit.heldNow, `Tại thời điểm xuất ${viExportDate()}`],
      ]
      financeRows.forEach(([label, amount, note]) => addMoneyRow(sheet, label, amount, note))
    }
    else {
      const row = sheet.addRow(['', 'Chưa có số liệu dòng tiền (cơ sở dữ liệu chưa cập nhật)', '', '', ''])
      styleTableRow(row, false, COL_COUNT)
    }

    sheet.addRow([])
    addSectionTitle(sheet, 'Doanh thu theo loại')
    report.revenueByType.forEach(row => addMoneyRow(sheet, row.label, row.amount))

    sheet.addRow([])
    addSectionTitle(sheet, 'Khoản thu khác của tòa nhà')
    for (const income of report.otherIncomes) {
      const allocation = income.allocationTarget === 'reserve_fund' ? 'Quỹ dự phòng' : 'Lợi nhuận'
      const row = sheet.addRow([income.receivedDate, income.name, income.amount, allocation, income.payer ?? ''])
      row.getCell(3).numFmt = MONEY_FORMAT
      styleTableRow(row, false, COL_COUNT)
      alignRightCells(row, 3, 3)
    }

    sheet.addRow([])
    addSectionTitle(sheet, 'Chi phí cố định')
    report.fixedCosts.forEach((cost, index) => {
      const row = sheet.addRow([
        index + 1,
        FIXED_COST_CATEGORY_LABELS[cost.category] ?? cost.category,
        cost.amount,
        `Từ ${cost.effectiveFromPeriodMonth}/${cost.effectiveFromPeriodYear}`
        + (cost.effectiveToPeriodYear ? ` đến ${cost.effectiveToPeriodMonth}/${cost.effectiveToPeriodYear}` : ''),
        cost.note ?? '',
      ])
      row.getCell(3).numFmt = MONEY_FORMAT
      styleTableRow(row, false, COL_COUNT)
      alignRightCells(row, 3, 3)
    })

    sheet.addRow([])
    addSectionTitle(sheet, 'Chi phí phát sinh')
    report.expenses.forEach((expense, index) => {
      const row = sheet.addRow([
        index + 1,
        EXPENSE_CATEGORY_LABELS[expense.category] ?? expense.category,
        expense.amount,
        expense.expenseDate ?? '',
        [expense.payee, expense.paymentMethod, expense.note].filter(Boolean).join(' - '),
      ])
      row.getCell(3).numFmt = MONEY_FORMAT
      styleTableRow(row, false, COL_COUNT)
      alignRightCells(row, 3, 3)
    })

    sheet.addRow([])
    addSectionTitle(sheet, 'Chi phí trả trước (phân bổ)')
    report.prepaidItems.forEach((item, index) => {
      const row = sheet.addRow([
        index + 1,
        item.name,
        item.monthlyAmount,
        EXPENSE_CATEGORY_LABELS[item.category] ?? item.category,
        '',
      ])
      row.getCell(3).numFmt = MONEY_FORMAT
      styleTableRow(row, false, COL_COUNT)
      alignRightCells(row, 3, 3)
    })

    sheet.addRow([])
    addSectionTitle(sheet, 'Điện nước')
    addMoneyRow(sheet, 'Điện thu khách', report.electricity.collected)
    addMoneyRow(sheet, 'Điện đầu vào', report.electricity.input)
    addMoneyRow(sheet, 'Chênh lệch điện', report.electricity.margin)
    addMoneyRow(sheet, 'Nước thu khách', report.water.collected)
    addMoneyRow(sheet, 'Nước đầu vào', report.water.input)
    addMoneyRow(sheet, 'Chênh lệch nước', report.water.margin)

    if (report.reserveFund) {
      sheet.addRow([])
      addSectionTitle(sheet, 'Quỹ dự phòng')
      const rateRow = sheet.addRow(['', 'Tỷ lệ quỹ dự phòng', report.reserveFund.effectiveRatePercent / 100, '', ''])
      rateRow.getCell(3).numFmt = '0.00%'
      styleTableRow(rateRow, false, COL_COUNT)
      alignRightCells(rateRow, 3, 3)
      addMoneyRow(sheet, 'Doanh thu phát hành', report.reserveFund.issuedRevenue)
      addMoneyRow(sheet, 'Trích lập trong tháng', report.reserveFund.monthlyAccrual)
      addMoneyRow(sheet, 'Thu khác vào quỹ trong tháng', report.reserveFund.monthlyOtherIncome)
      addMoneyRow(sheet, 'Chi từ quỹ trong tháng', report.reserveFund.monthlyDeduction)
      addMoneyRow(sheet, 'Số dư tháng', report.reserveFund.monthlyBalance)
      addMoneyRow(sheet, 'Số dư lũy kế', report.reserveFund.cumulativeBalance)
    }

    const arrayBuffer = await wb.xlsx.writeBuffer()
    const buffer = Buffer.from(arrayBuffer as ArrayBuffer)
    const fileName = `bao-cao-van-hanh-${report.isQaBuilding ? 'qa-' : ''}${slugifyName(building.name) || 'building'}-${periodSlug(query)}.xlsx`

    return { buffer, fileName }
  },
}
