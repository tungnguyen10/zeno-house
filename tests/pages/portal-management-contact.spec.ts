import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('management contact in portal dead ends (D7)', () => {
  it('offers the contact when an invoice notification can no longer be opened', () => {
    const page = readFileSync(resolve('app/pages/portal/notifications/[id].vue'), 'utf8')
    const deadEnd = page.slice(page.indexOf('Hóa đơn không còn khả dụng'))
    expect(deadEnd).toContain('<PortalManagementContact')
    expect(deadEnd).toContain(':contact="contract?.managementContact ?? null"')
  })
})
