#!/usr/bin/env node
// Backup archive naming and R2 retention prefixes. Dates are Vietnam time (UTC+7, no DST):
// the nightly job runs at 19:00 UTC, which is 02:00 the next day in Vietnam.
//
// Usage: node scripts/backup/naming.mjs  -> prints `name=...` and `prefixes=...` for $GITHUB_OUTPUT
import { fileURLToPath } from 'node:url'

const VN_OFFSET_MS = 7 * 60 * 60 * 1000

export function vnDate(now) {
  const t = new Date(now.getTime() + VN_OFFSET_MS)
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), weekday: t.getUTCDay() }
}

export function archiveName(now) {
  const { y, m, d } = vnDate(now)
  const pad = n => String(n).padStart(2, '0')
  return `zeno-backup-${y}${pad(m)}${pad(d)}.tar.zst.age`
}

export function backupPrefixes(now) {
  const { d, weekday } = vnDate(now)
  const prefixes = ['daily']
  if (weekday === 0) prefixes.push('weekly')
  if (d === 1) prefixes.push('monthly')
  return prefixes
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const now = new Date()
  console.log(`name=${archiveName(now)}`)
  console.log(`prefixes=${backupPrefixes(now).join(',')}`)
}
