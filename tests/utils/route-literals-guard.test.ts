import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(__dirname, '../../app')
const allowed = resolve(root, 'utils/routes')
// A quoted or template literal that starts a dashboard path and carries a query string.
const RAW_QUERY = /['"`]\/dashboard\/[^'"`\s]*\?/

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return path === allowed ? [] : sourceFiles(path)
    return /\.(?:vue|ts)$/.test(name) ? [path] : []
  })
}

describe('dashboard query strings', () => {
  it('are only built by app/utils/routes', () => {
    const offenders = sourceFiles(root).flatMap(file => readFileSync(file, 'utf8')
      .split('\n')
      .map((line, index) => (RAW_QUERY.test(line) ? `${relative(root, file)}:${index + 1}` : null))
      .filter((hit): hit is string => hit !== null))
    expect(offenders).toEqual([])
  })
})
