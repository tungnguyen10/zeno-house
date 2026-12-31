import type { ContractDocumentReadiness } from '~/types/contract-documents'

/**
 * "Tạo & xuất DOCX" is offered unless the readiness check says data is missing. While the check is
 * still running or has failed (null), the button stays: the server validates again on issue and any
 * failure is shown to the user.
 */
export function offersDocxExport(readiness: ContractDocumentReadiness | null): boolean {
  return readiness?.ready !== false
}

/** The click must do what the button offered: export whenever it was shown, never skip silently. */
export function shouldIssueDocxAfterCreate(exportDocx: boolean, readiness: ContractDocumentReadiness | null): boolean {
  return exportDocx && offersDocxExport(readiness)
}
