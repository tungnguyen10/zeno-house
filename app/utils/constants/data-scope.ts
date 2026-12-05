/** Reporting data scope (R-009): real buildings by default, QA copies only on explicit opt-in. */
export const DATA_SCOPES = ['real', 'qa', 'all'] as const
export type DataScope = (typeof DATA_SCOPES)[number]

export const DATA_SCOPE_LABELS: Record<DataScope, string> = {
  real: 'Dữ liệu thật',
  qa: 'Dữ liệu QA',
  all: 'Tất cả',
}
