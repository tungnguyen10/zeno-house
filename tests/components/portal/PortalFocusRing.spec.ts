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
      expect(source, file).not.toMatch(/(focus-visible|focus-within):ring-(theme|portal-danger)\/\d+/)
      expect(source, file).not.toContain('focus-visible:ring-cyan')
    }
  })

  it('resolves the portal ring to the solid theme accent', () => {
    const styles = readFileSync(resolve('app/assets/scss/main.scss'), 'utf8')
    expect(styles).toMatch(/\.focus-visible\\:ring-theme:focus-visible,[\s\S]*?--tw-ring-color: var\(--portal-accent\)/)
  })
})
