import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// The repository is public: these properties keep secrets and unencrypted data out of reach.
function assertHardened(y: string) {
  const triggers = y.match(/^on:\s*\n((?:[ \t]+.*\n|\s*\n)*)/m)?.[1] ?? ''
  const topLevelTriggers = [...triggers.matchAll(/^ {2}([a-z_]+):/gm)].map(m => m[1])
  expect(topLevelTriggers.sort()).toEqual(['schedule', 'workflow_dispatch'])
  expect(y).not.toMatch(/pull_request/)
  expect(y).toMatch(/^permissions:\s*\n\s+contents:\s*read\s*$/m)
  const uses = [...y.matchAll(/uses:\s*(\S+)/g)].map(m => m[1])
  expect(uses.length).toBeGreaterThan(0)
  for (const u of uses) expect(u).toMatch(/@[0-9a-f]{40}$/)
  expect(y).not.toMatch(/upload-artifact|actions\/cache|cache:/)
  expect(y).not.toMatch(/set -x|set -o xtrace/)
  expect(y).toMatch(/if:\s*always\(\)[\s\S]*rm -rf/)
}

function bucketNames() {
  const files = [
    'server/repositories/contract-documents.ts',
    'server/repositories/user-avatars.ts',
    'server/repositories/building-invoice-profiles.ts',
    'server/repositories/tenant-portal/documents.ts',
    'server/repositories/tenant-portal/identity-images.ts',
  ]
  return files.map((f) => {
    const name = readFileSync(f, 'utf8').match(/BUCKET\s*=\s*'([^']+)'/)?.[1]
    expect(name, f).toBeTruthy()
    return name as string
  })
}

describe('backup workflow', () => {
  const y = readFileSync('.github/workflows/backup.yml', 'utf8')

  it('is hardened', () => assertHardened(y))

  it('runs nightly at 02:00 Vietnam time', () => {
    expect(y).toMatch(/cron:\s*'0 19 \* \* \*'/)
  })

  it('encrypts with the committed public key and never sees the private key', () => {
    expect(y).toMatch(/age -R ops\/backup\/age-recipient\.txt/)
    expect(y).not.toMatch(/AGE_SECRET_KEY/)
  })

  it('backs up all five storage buckets', () => {
    for (const b of bucketNames()) expect(y).toContain(b)
  })

  it('keeps the manifest out of the log', () => {
    expect(y).toMatch(/psql -X -q -At -v ON_ERROR_STOP=1 -f scripts\/backup\/manifest\.sql > /)
    expect(y).not.toMatch(/cat [^\n]*manifest\.json/)
  })
})
