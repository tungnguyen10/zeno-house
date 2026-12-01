import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => (
    entry.isDirectory() ? files(join(dir, entry.name)) : /\.(vue|ts)$/.test(entry.name) ? [join(dir, entry.name)] : []
  ))
}

// Tenants transfer from the copied amount, account and content; the portal ships no QR.
describe('tenant portal is QR-free', () => {
  it('has no QR image, save action or VietQR copy in portal sources', () => {
    const sources = [
      ...files(resolve('app/components/portal')),
      ...files(resolve('app/pages/portal')),
      ...files(resolve('app/composables/tenant-portal')),
    ]
    expect(sources.length).toBeGreaterThan(0)
    for (const file of sources) {
      expect(readFileSync(file, 'utf8'), file).not.toMatch(/qrImageUrl|Lưu mã QR|VietQR|data-save-qr/)
    }
  })
})
