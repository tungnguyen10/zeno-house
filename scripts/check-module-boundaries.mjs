// Module boundary checker CLI: check (default), --report, --write-baseline.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { analyze } from './module-boundaries/analyze.mjs'
import {
  compareBaseline,
  formatFindings,
  mergeBaseline,
  renderReport,
  serializeBaseline
} from './module-boundaries/baseline.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const baselinePath = join(root, 'scripts/module-boundaries/baseline.json')
const SKIP = new Set(['node_modules', '.nuxt', '.output', 'dist', '.git'])

function walk(dir, out) {
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue
    const rel = `${dir}/${entry.name}`
    if (entry.isDirectory()) walk(rel, out)
    else out.push(rel)
  }
}

const all = []
// shared/ only feeds the existence set (~~/shared/** targets); it is not scanned as a source.
for (const dir of ['app', 'server', 'shared']) if (existsSync(join(root, dir))) walk(dir, all)
all.sort()
const isSource = (p) => p.startsWith('server/') && /\.(ts|mjs)$/.test(p)
const sources = all.filter(isSource).map((path) => ({ path, source: readFileSync(join(root, path), 'utf8') }))
const result = analyze(sources, { root: '.', extraFiles: all })

const args = new Set(process.argv.slice(2))
const readBaseline = () => (existsSync(baselinePath) ? JSON.parse(readFileSync(baselinePath, 'utf8')) : [])

if (args.has('--report')) {
  process.stdout.write(renderReport(result))
  process.exit(0)
}

if (args.has('--write-baseline')) {
  const sha = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root }).toString().trim()
  // Merge by key so owners, reasons and removeBy survive a rewrite.
  writeFileSync(baselinePath, serializeBaseline(mergeBaseline(result, readBaseline(), sha)))
  process.stdout.write(`Wrote ${relative(root, baselinePath)}\n`)
  process.exit(0)
}

const findings = compareBaseline(result, readBaseline(), { allowTbd: false })
const lines = formatFindings(findings)
if (lines.length) {
  for (const line of lines) console.error(line)
  process.exit(1)
}
process.stdout.write('Module boundaries OK\n')
