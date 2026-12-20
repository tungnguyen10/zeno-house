/** Building receivable figures in whole VND (brief §5.2). All fields are safe integers. */
export interface BuildingFinance {
  openingBalanceVnd: number
  netBilledVnd: number
  netCollectedVnd: number
  closingBalanceVnd: number
  overdueVnd: number
  overdueCount: number
}

export interface ReceivableInvoice {
  id: string
  status: string
  periodYear: number
  periodMonth: number
  totalVnd: number
  balanceVnd: number
  /** Vietnam business date, YYYY-MM-DD. */
  overdueDate: string | null
}

export interface ReceivablePayment {
  invoiceId: string
  amountVnd: number
  /** ISO instant. */
  paidAt: string
  deleted: boolean
  /** Period of the paid invoice; lets earlier-period invoices that are now fully paid still count. */
  invoicePeriodYear?: number
  invoicePeriodMonth?: number
  invoiceStatus?: string
}
