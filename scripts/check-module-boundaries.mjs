// Module boundary checker CLI: check (default), --report, --write-baseline.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { analyze } from './module-boundaries/analyze.mjs'
import {
  buildBaseline,
  compareBaseline,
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
for (const dir of ['app', 'server']) walk(dir, all)
all.sort()
const isSource = (p) => p.startsWith('server/') && /\.(ts|mjs)$/.test(p)
const sources = all.filter(isSource).map((path) => ({ path, source: readFileSync(join(root, path), 'utf8') }))
const result = analyze(sources, { root: '.', extraFiles: all })

const args = new Set(process.argv.slice(2))

if (args.has('--report')) {
  process.stdout.write(renderReport(result))
  process.exit(0)
}

if (args.has('--write-baseline')) {
  const sha = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root }).toString().trim()
  writeFileSync(baselinePath, serializeBaseline(buildBaseline(result, sha)))
  process.stdout.write(`Wrote ${relative(root, baselinePath)}\n`)
  process.exit(0)
}

const baseline = existsSync(baselinePath) ? JSON.parse(readFileSync(baselinePath, 'utf8')) : []
const { newViolations, stale, invalid } = compareBaseline(result, baseline, { allowTbd: false })
for (const v of newViolations) {
  const where = v.line ? `${v.from}:${v.line}` : v.from
  console.error(`NEW ${where} → ${v.to || '(none)'} (${v.kind})`)
}
for (const s of stale) console.error(`STALE ${s.from} → ${s.to || '(none)'} (${s.kind}): no longer occurs, remove it from the baseline`)
for (const i of invalid) console.error(`INVALID ${i.from} → ${i.to || '(none)'} (${i.kind}): owner, reason and removeBy are required`)
if (newViolations.length || stale.length || invalid.length) {
  console.error(`Module boundaries: ${newViolations.length} new, ${stale.length} stale, ${invalid.length} invalid`)
  process.exit(1)
}
process.stdout.write('Module boundaries OK\n')
