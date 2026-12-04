import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Strips block (`/* ... */`) and line (`-- ...`) comments, then lowercases
// and trims, so assertions can focus on executable SQL.
function executableSql(raw: string): string {
  const withoutBlockComments = raw.replace(/\/\*[\s\S]*?\*\//g, ' ')
  const withoutLineComments = withoutBlockComments.replace(/--.*$/gm, '')
  return withoutLineComments.toLowerCase().trim()
}

describe('Remove stale monthly invoice cron job migration', () => {
  const raw = readFileSync('supabase/migrations/20261209110000_remove_stale_monthly_invoice_cron.sql', 'utf8')
  const body = executableSql(raw)

  it('contains cron.unschedule call for send-monthly-invoices', () => {
    expect(body).toContain("cron.unschedule('send-monthly-invoices')")
  })

  it('guards unschedule with where jobname = send-monthly-invoices', () => {
    expect(body).toContain("where jobname = 'send-monthly-invoices'")
  })

  it('contains no cron.schedule call', () => {
    expect(body).not.toContain('cron.schedule(')
  })

  it('does not mention other cron job names', () => {
    const otherJobNames = [
      'invoice-email-dispatch-every-minute',
      'operations-report-auto-close',
      'tenant-notifications-dispatch',
      'audit-operation-reconcile',
    ]

    for (const jobName of otherJobNames) {
      expect(body).not.toContain(jobName)
    }
  })
})
