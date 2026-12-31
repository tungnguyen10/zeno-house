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

/** Invoice row of the cross-building overview: adds where it belongs. Never carries tenant data. */
export interface ScopedReceivableInvoice extends ReceivableInvoice {
  invoiceCode: string | null
  buildingId: string
  buildingSlug: string
  buildingName: string
  roomId: string | null
  roomNumber: string | null
  /** YYYY-MM-DD. */
  dueDate: string | null
}

export interface ScopedReceivablePayment extends ReceivablePayment {
  buildingId: string
}

/** One unpaid invoice in the "Hóa đơn cần thu" list. */
export interface ReceivableItem {
  invoiceId: string
  invoiceCode: string | null
  building: { id: string, slug: string, name: string }
  roomId: string | null
  roomNumber: string | null
  /** YYYY-MM. */
  period: string
  dueDate: string | null
  balanceVnd: number
  /** Part of the invoice is already paid. */
  partial: boolean
  overdue: boolean
}

export interface BuildingReceivables extends BuildingFinance {
  buildingId: string
  /** Unpaid invoices that are not overdue (due later, or still within the grace days). */
  notOverdueCount: number
}

export interface ReceivablesOverview {
  asOf: string
  /** YYYY-MM, Vietnam time. */
  period: string
  /** Only buildings with activity; a building missing here has nothing to collect. */
  buildings: BuildingReceivables[]
  /** Unpaid invoices, earliest due first. Capped per building and group: use the counts for totals. */
  items: ReceivableItem[]
  /** False when closing != opening + billed - collected in some building. */
  reconciles: boolean
}
