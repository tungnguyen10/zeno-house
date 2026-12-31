import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { BACKUP_BUCKETS } from '../../scripts/backup/buckets.mjs'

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
  // Explicit `shell: bash` turns on pipefail; the implicit default is `bash -e` only.
  expect(y).toMatch(/^defaults:\s*\n\s+run:\s*\n\s+shell:\s*bash\s*$/m)
  // The committed key is a post-quantum age1pq1 recipient: needs age >= 1.3, so a pinned, checksummed release.
  expect(y).toContain('age-v1.4.0-linux-amd64.tar.gz')
  expect(y).toMatch(/63d2f666efd5456eff86c956449ecb322f2b6eb6c5a5af4714ebb318650867cd {2}age-v1\.4\.0-linux-amd64\.tar\.gz" \| sha256sum -c/)
  expect(y).not.toMatch(/apt-get install[^\n]*\bage\b/)
  // Offsite storage is Backblaze B2 through rclone's native b2 backend (owner decision 2026-12-18).
  expect(y).toMatch(/RCLONE_CONFIG_B2_TYPE:\s*b2/)
  expect(y).not.toMatch(/\bR2_|r2\.cloudflarestorage/)
  // psql errors go to stderr (the log): never let them carry row values or context.
  for (const cmd of psqlCommands(y)) {
    expect(cmd).toMatch(/-v VERBOSITY=sqlstate/)
    expect(cmd).toMatch(/-v SHOW_CONTEXT=never/)
  }
  assertJobEnvContexts(y)
}

// GitHub refuses to parse a workflow whose job-level `env` uses a context it does not offer there
// (for example `runner.temp`), and then neither the schedule nor "Run workflow" works.
const JOB_ENV_CONTEXTS = ['github', 'needs', 'strategy', 'matrix', 'vars', 'secrets', 'inputs']
function assertJobEnvContexts(y: string) {
  const wf = parse(y) as { env?: Record<string, unknown>, jobs: Record<string, { env?: Record<string, unknown> }> }
  const envs = [wf.env ?? {}, ...Object.values(wf.jobs).map(j => j.env ?? {})]
  for (const env of envs) {
    for (const value of Object.values(env)) {
      for (const m of String(value).matchAll(/\$\{\{\s*([a-z_]+)/g)) {
        expect(JOB_ENV_CONTEXTS).toContain(m[1])
      }
    }
  }
}

function psqlCommands(y: string) {
  const logical = y.replace(/\\\n\s*/g, ' ').split('\n')
  return logical.filter(line => /(^|\s)psql\s/.test(line) && !line.trim().startsWith('#'))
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

  it('uploads with the read/write B2 key', () => {
    expect(y).toMatch(/secrets\.B2_KEY_ID\b/)
    expect(y).toMatch(/secrets\.B2_APPLICATION_KEY\b/)
  })

  it('backs up all five storage buckets', () => {
    for (const b of bucketNames()) expect(y).toContain(b)
  })

  it('backs up every bucket the migrations create', () => {
    const dir = 'supabase/migrations'
    const ids = new Set<string>()
    for (const f of readdirSync(dir).filter(n => n.endsWith('.sql'))) {
      const text = readFileSync(`${dir}/${f}`, 'utf8')
      for (const m of text.matchAll(/insert\s+into\s+storage\.buckets\s*\([^)]*\)\s*values\s*\(\s*'([^']+)'/gi)) ids.add(m[1])
    }
    expect(ids.size).toBeGreaterThan(0)
    const manifestSql = readFileSync('scripts/backup/manifest.sql', 'utf8')
    const objectsSql = readFileSync('scripts/backup/objects.sql', 'utf8')
    for (const id of ids) {
      expect(BACKUP_BUCKETS, id).toContain(id)
      expect(y, id).toContain(id)
      expect(manifestSql, id).toContain(`'${id}'`)
      expect(objectsSql, id).toContain(`'${id}'`)
    }
  })

  it('counts production objects again after the copy', () => {
    const cmd = 'psql -X -q -At -v ON_ERROR_STOP=1 -v VERBOSITY=sqlstate -v SHOW_CONTEXT=never -f scripts/backup/objects.sql > "$WORK/objects-after-copy.json" "$SUPABASE_DB_URL"'
    const at = y.indexOf(cmd)
    expect(at).toBeGreaterThan(-1)
    expect(y.indexOf('rclone copy "supa:')).toBeLessThan(at)
    expect(at).toBeLessThan(y.indexOf('finalize-manifest.mjs expected'))
    expect(y).toMatch(/rm -rf[^\n]*objects-after-copy\.json/)
  })

  it('uploads before failing on an incomplete backup', () => {
    const encrypt = y.indexOf('name: Compress and encrypt')
    const upload = y.indexOf('name: Upload to Backblaze B2')
    const fail = y.indexOf('name: Fail if the backup is incomplete')
    expect(fail).toBeGreaterThan(-1)
    expect(y.indexOf('finalize-manifest.mjs expected')).toBeLessThan(encrypt)
    expect(encrypt).toBeLessThan(upload)
    expect(upload).toBeLessThan(fail)
    expect(fail).toBeLessThan(y.indexOf('name: Remove working files'))
    expect(y).toContain('incomplete.txt')
  })

  it('reads the manifest before and after the dump', () => {
    const before = y.indexOf('> "$WORK/manifest.before.json"')
    const dump = y.indexOf('supabase db dump')
    const after = y.indexOf('> "$WORK/manifest.json"')
    expect(before).toBeGreaterThan(-1)
    expect(before).toBeLessThan(dump)
    expect(dump).toBeLessThan(after)
    expect(y).toMatch(/rm -rf[^\n]*manifest\.before\.json/)
  })

  it('keeps the manifest out of the log', () => {
    expect(y).toMatch(/psql -X -q -At -v ON_ERROR_STOP=1 -v VERBOSITY=sqlstate -v SHOW_CONTEXT=never -f scripts\/backup\/manifest\.sql > /)
    expect(y).not.toMatch(/cat [^\n]*manifest\.json/)
  })

  it('derives expected row counts from the dump itself and checks storage was copied', () => {
    expect(y).toMatch(/node scripts\/backup\/finalize-manifest\.mjs expected "\$WORK"/)
  })

  it('runs the dump outside the repository so supabase/config.toml is not loaded', () => {
    expect(y).toMatch(/cd "\$WORK"[\s\S]*supabase db dump/)
  })
})

describe('restore drill workflow', () => {
  const y = readFileSync('.github/workflows/backup-restore-drill.yml', 'utf8')

  it('is hardened', () => assertHardened(y))

  it('is gated by the restore-drill environment and runs monthly', () => {
    expect(y).toMatch(/environment:\s*restore-drill/)
    expect(y).toMatch(/cron:\s*'0 20 2 \* \*'/)
  })

  it('never touches production', () => {
    expect(y).not.toMatch(/SUPABASE_DB_URL|SUPABASE_S3_/)
    expect(y).not.toMatch(/secrets\.B2_(KEY_ID|APPLICATION_KEY)\b/) // read-only B2 key only
    expect(y).toMatch(/secrets\.B2_READ_KEY_ID\b/)
    expect(y).toMatch(/secrets\.B2_READ_APPLICATION_KEY\b/)
  })

  it('verifies the archive and compares against the manifest within the RTO', () => {
    expect(y).toMatch(/sha256sum -c/)
    expect(y).toMatch(/compare-manifest\.mjs/)
    expect(y).toMatch(/psql -X -q -At -v ON_ERROR_STOP=1 -v VERBOSITY=sqlstate -v SHOW_CONTEXT=never -f scripts\/backup\/manifest\.sql > /)
    expect(y).toMatch(/node scripts\/backup\/finalize-manifest\.mjs actual "\$WORK\/restore"/)
    expect(y).toMatch(/timeout-minutes:\s*240/)
  })

  it('adds the PostgreSQL apt repository before installing psql 17', () => {
    // ubuntu-latest only ships postgresql-client-16; version 17 comes from apt.postgresql.org.
    expect(y).toMatch(/apt\.postgresql\.org\.sh -y[\s\S]*apt-get install[^\n]*postgresql-client-17/)
  })

  it('restores as supabase_admin, since postgres is not a superuser and cannot alter reserved roles', () => {
    expect(y).toMatch(/ADMIN_DB:\s*postgresql:\/\/supabase_admin:postgres@127\.0\.0\.1:54322\/postgres/)
    expect(y).toMatch(/-f "\$WORK\/restore\/db\/data\.sql" \\\s*\n\s*"\$ADMIN_DB"/)
  })

  it('removes the private key and plaintext even on failure', () => {
    expect(y).toMatch(/if:\s*always\(\)[\s\S]*rm -rf[\s\S]*supabase stop --no-backup/)
  })
})
