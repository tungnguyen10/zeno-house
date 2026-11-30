import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

function vueFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => (
    entry.isDirectory() ? vueFiles(join(dir, entry.name)) : entry.name.endsWith('.vue') ? [join(dir, entry.name)] : []
  ))
}

describe('portal focus visibility', () => {
  const files = [...vueFiles(resolve('app/components/portal')), ...vueFiles(resolve('app/pages/portal'))]

  it('never uses translucent or admin-cyan focus rings on portal surfaces', () => {
    for (const file of files) {
      const source = readFileSync(file, 'utf8')
      expect(source, file).not.toMatch(/(focus-visible|focus-within):ring-(theme|portal-[\w-]+)\/\d+/)
      expect(source, file).not.toContain('focus-visible:ring-cyan')
    }
  })

  it('uses the solid portal accent ring on content and the chrome ink ring on navy chrome', () => {
    const chrome = ['PortalHeader', 'PortalTabBar', 'PortalSidebar', 'PortalNotificationBell']
    for (const file of files) {
      const source = readFileSync(file, 'utf8')
      if (chrome.some(name => file.endsWith(`${name}.vue`))) {
        expect(source, file).not.toContain('ring-portal-accent')
        expect(source, file).toContain('focus-visible:ring-portal-chrome-ink')
      }
    }
    const card = readFileSync(resolve('app/components/portal/PortalCard.vue'), 'utf8')
    expect(card).toContain('focus-visible:ring-portal-accent')
  })
})
