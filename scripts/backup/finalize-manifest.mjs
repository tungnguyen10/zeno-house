#!/usr/bin/env node
// Builds the manifests the restore drill compares. Output never contains counts or amounts.
//
//   expected <work>                 (backup job) rewrites <work>/manifest.json:
//       counts  = rows per COPY block in <work>/db/data.sql (exactly what the dump holds)
//       sums    = money sums read from production by manifest.sql
//       storage = files copied per bucket under <work>/storage
//     exits 1 if a bucket was copied empty although production has objects in it.
//   actual <restoreDir> <file.json> (restore drill) adds storage file counts to the restored-DB manifest.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCHEMAS = new Set(['public', 'auth'])
const COPY_LINE = /^COPY\s+("?)([^".\s]+)\1\.("?)([^".\s]+)\3\s.*FROM stdin;$/

export function countCopyRows(sqlText) {
  const counts = {}
  let current = null
  for (const line of sqlText.split('\n')) {
    if (current === null) {
      const m = line.match(COPY_LINE)
      if (m) current = { key: `${m[2]}.${m[4]}`, rows: 0, keep: SCHEMAS.has(m[2]) }
      continue
    }
    if (line === '\\.') {
      if (current.keep) counts[current.key] = current.rows
      current = null
    }
    else {
      current.rows++
    }
  }
  return counts
}

export function countFiles(storageDir) {
  const result = {}
  for (const bucket of readdirSync(storageDir).sort()) {
    result[bucket] = readdirSync(join(storageDir, bucket), { withFileTypes: true, recursive: true })
      .filter(e => e.isFile()).length
  }
  return result
}

export function buildExpected(prodManifest, copyCounts, storageCounts) {
  const objects = prodManifest.objects ?? {}
  // Only an empty copy is fatal: small differences come from uploads/deletes during the copy.
  const emptyBuckets = Object.keys(objects)
    .filter(b => Number(objects[b]) > 0 && (storageCounts[b] ?? 0) === 0)
    .sort()
  return {
    manifest: { counts: copyCounts, sums: prodManifest.sums ?? {}, storage: storageCounts },
    emptyBuckets,
  }
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  }
  catch {
    // Parse errors would quote file content (counts) into the public log.
    process.stderr.write(`manifest unreadable: ${path}\n`)
    process.exit(1)
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [mode, a, b] = process.argv.slice(2)
  if (mode === 'expected' && a) {
    const { manifest, emptyBuckets } = buildExpected(
      readJson(join(a, 'manifest.json')),
      countCopyRows(readFileSync(join(a, 'db', 'data.sql'), 'utf8')),
      countFiles(join(a, 'storage')),
    )
    writeFileSync(join(a, 'manifest.json'), JSON.stringify(manifest))
    for (const bucket of emptyBuckets) process.stderr.write(`bucket copied empty: ${bucket}\n`)
    process.exit(emptyBuckets.length ? 1 : 0)
  }
  else if (mode === 'actual' && a && b) {
    const manifest = readJson(b)
    manifest.storage = countFiles(join(a, 'storage'))
    writeFileSync(b, JSON.stringify(manifest))
  }
  else {
    process.stderr.write('usage: finalize-manifest.mjs expected <work> | actual <restoreDir> <file.json>\n')
    process.exit(2)
  }
}
