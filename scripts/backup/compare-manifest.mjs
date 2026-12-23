#!/usr/bin/env node
// Compares the manifest stored inside a backup with one computed on the restored database.
// The repository is public, so output is limited to `<key> PASS|FAIL|CHANGED`: never counts or amounts.
//
// Usage: node scripts/backup/compare-manifest.mjs <expected.json> <actual.json>  (exit 1 on any FAIL)
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const SECTIONS = ['counts', 'sums', 'digests', 'storage', 'storageBytes']

export function compareManifest(expected, actual) {
  const results = []
  const changed = new Set(Array.isArray(expected.changed) ? expected.changed : [])
  for (const section of SECTIONS) {
    // Archives made before digests or storageBytes existed lack the section: skip it instead of failing every key.
    if (section !== 'counts' && expected[section] === undefined) continue
    const e = expected[section] ?? {}
    const a = actual[section] ?? {}
    for (const name of new Set([...Object.keys(e), ...Object.keys(a)])) {
      const inE = Object.hasOwn(e, name)
      const inA = Object.hasOwn(a, name)
      // A table that exists only after restore (newer platform schema) is fine while empty, unless
      // production had it (v2 manifests list those in `tables`): then it is missing from the backup.
      const inProd = expected.version >= 2 && Array.isArray(expected.tables) && expected.tables.includes(name)
      const ok = inE && inA
        ? String(e[name]) === String(a[name])
        : !inE && section === 'counts' && Number(a[name]) === 0 && !inProd
      const key = `${section}.${name}`
      // Production changed this value while the backup ran, so a difference proves nothing.
      if (changed.has(key)) results.push({ key, ok: false, verdict: 'CHANGED' })
      else results.push({ key, ok, verdict: ok ? 'PASS' : 'FAIL' })
    }
  }
  // An archive flagged incomplete at backup time must never certify: the drill compares it with itself.
  for (const item of Array.isArray(expected.incomplete) ? expected.incomplete : []) {
    results.push({ key: `incomplete.${item}`, ok: false, verdict: 'FAIL' })
  }
  return results.sort((x, y) => (x.key < y.key ? -1 : x.key > y.key ? 1 : 0))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [expectedPath, actualPath] = process.argv.slice(2)
  if (!expectedPath || !actualPath) {
    console.error('usage: compare-manifest.mjs <expected.json> <actual.json>')
    process.exit(2)
  }
  const read = path => JSON.parse(readFileSync(path, 'utf8'))
  const results = compareManifest(read(expectedPath), read(actualPath))
  for (const { key, verdict } of results) process.stdout.write(`${key} ${verdict}\n`)
  process.exit(results.every(r => r.ok) ? 0 : 1)
}
