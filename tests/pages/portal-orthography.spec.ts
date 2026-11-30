import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => (
    entry.isDirectory() ? files(join(dir, entry.name)) : /\.(vue|ts)$/.test(entry.name) ? [join(dir, entry.name)] : []
  ))
}

// The portal uses one tone-mark convention (hóa, hủy, xóa, tòa) so a screen never
// mixes "Hoá đơn" with "hóa đơn".
describe('portal Vietnamese orthography', () => {
  it('uses the hóa/hủy/xóa/tòa convention across tenant-facing copy', () => {
    const sources = [
      ...files(resolve('app/pages/portal')),
      ...files(resolve('app/components/portal')),
      ...files(resolve('app/composables/tenant-portal')),
      ...files(resolve('app/utils/tenant-portal')),
      resolve('app/utils/constants/portal-nav.ts'),
      resolve('app/utils/constants/portal-status.ts'),
      ...files(resolve('server/services/tenant-portal')),
      ...files(resolve('server/api/tenant')),
    ]
    for (const file of sources) {
      expect(readFileSync(file, 'utf8'), file).not.toMatch(/[Hh]oá|[Hh]uỷ|[Xx]oá|[Tt]oà(?!n)/)
    }
  })
})
