import { mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  E2E_ACCOUNTS,
  assertLocalBaseUrl,
  generatePassword,
  mergeEnvFile,
  pickContractWithRoommate,
  pickQaBuilding,
} from '../e2e/support/safety'
import { readE2eEnv } from '../e2e/support/env'
import { redactApiPath } from '../e2e/support/redact-api-path'

describe('assertLocalBaseUrl', () => {
  it('allows localhost and 127.0.0.1', () => {
    expect(() => assertLocalBaseUrl('https://localhost:3000')).not.toThrow()
    expect(() => assertLocalBaseUrl('https://127.0.0.1:3000/login')).not.toThrow()
  })

  it('blocks any other host', () => {
    expect(() => assertLocalBaseUrl('https://zeno-house.vercel.app')).toThrow(/localhost/)
    expect(() => assertLocalBaseUrl('https://localhost.evil.test')).toThrow(/localhost/)
  })

  it('blocks runs that reuse a server Playwright did not start with the forced non-production env', () => {
    expect(() => assertLocalBaseUrl('https://localhost:3000', { E2E_SKIP_WEBSERVER: '1' })).toThrow(/E2E_SKIP_WEBSERVER/)
    expect(() => assertLocalBaseUrl('https://localhost:3000', {})).not.toThrow()
  })
})

describe('pickQaBuilding', () => {
  const real = { id: 'r1', name: 'Toà thật', isQa: false }
  const qa = { id: 'q1', name: 'Toà QA', isQa: true }
  const qa2 = { id: 'q2', name: 'Toà QA 2', isQa: true }

  it('picks the single QA building', () => {
    expect(pickQaBuilding([real, qa])).toEqual({ id: 'q1', name: 'Toà QA' })
  })

  it('refuses zero or several QA buildings without an override', () => {
    expect(() => pickQaBuilding([real])).toThrow(/E2E_QA_BUILDING_ID/)
    expect(() => pickQaBuilding([qa, qa2])).toThrow(/E2E_QA_BUILDING_ID/)
  })

  it('accepts an override only when it points at a QA building', () => {
    expect(pickQaBuilding([qa, qa2], 'q2')).toEqual({ id: 'q2', name: 'Toà QA 2' })
    expect(() => pickQaBuilding([real, qa], 'r1')).toThrow(/không phải toà QA/)
    expect(() => pickQaBuilding([real, qa], 'missing')).toThrow(/không tìm thấy/)
  })

  it('refuses a hidden QA building, whose contracts the list endpoints skip', () => {
    expect(() => pickQaBuilding([{ ...qa, isHidden: true }])).toThrow(/đang bị ẩn/)
  })
})

describe('pickContractWithRoommate', () => {
  it('takes the primary from the contract and a current roommate from its occupants', () => {
    const result = pickContractWithRoommate(
      [{ id: 'c1', tenantId: 't1' }, { id: 'c2', tenantId: 't2' }, { id: 'c3', tenantId: 't4' }],
      {
        c1: [],
        c2: [{ tenantId: 't3', role: 'roommate', moveOutDate: '2026-01-01' }],
        c3: [{ tenantId: 't5', role: 'roommate', moveOutDate: null }],
      },
    )
    expect(result).toEqual({ contractId: 'c3', primaryTenantId: 't4', roommateTenantId: 't5' })
  })

  it('never picks the primary tenant as the roommate', () => {
    expect(() => pickContractWithRoommate(
      [{ id: 'c1', tenantId: 't1' }],
      { c1: [{ tenantId: 't1', role: 'primary', moveOutDate: null }] },
    )).toThrow(/người ở ghép/)
  })

  it('explains what data is missing when nothing fits', () => {
    expect(() => pickContractWithRoommate([{ id: 'c1', tenantId: 't1' }], { c1: [] })).toThrow(/người ở ghép/)
  })
})

describe('accounts and passwords', () => {
  it('uses the fixed example.com emails', () => {
    expect(E2E_ACCOUNTS).toEqual({
      admin: 'zeno-e2e-admin@example.com',
      manager: 'zeno-e2e-manager@example.com',
      primary: 'zeno-e2e-primary@example.com',
      roommate: 'zeno-e2e-roommate@example.com',
    })
  })

  it('generates distinct 24-character passwords', () => {
    const a = generatePassword()
    const b = generatePassword()
    expect(a).toHaveLength(24)
    expect(a).not.toBe(b)
  })
})

describe('mergeEnvFile', () => {
  it('keeps existing keys and overrides the given ones', () => {
    const merged = mergeEnvFile('A=1\nB=2\n', { B: '3', C: '4' })
    expect(merged).toBe('A=1\nB=3\nC=4\n')
  })
})

describe('readE2eEnv', () => {
  it('returns the requested keys from the file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'e2e-env-'))
    const file = join(dir, '.env.e2e.local')
    writeFileSync(file, 'X=1\nY=2\n')
    expect(readE2eEnv(['X'], file)).toEqual({ X: '1' })
  })

  it('strips surrounding quotes and stray whitespace like dotenv', () => {
    const dir = mkdtempSync(join(tmpdir(), 'e2e-env-'))
    const file = join(dir, '.env.e2e.local')
    writeFileSync(file, 'A="quoted value"\nB=\'single\'\r\nC=  spaced  \n')
    expect(readE2eEnv(['A', 'B', 'C'], file)).toEqual({ A: 'quoted value', B: 'single', C: 'spaced' })
  })

  it('names the missing keys and how to create them', () => {
    const dir = mkdtempSync(join(tmpdir(), 'e2e-env-'))
    const file = join(dir, '.env.e2e.local')
    writeFileSync(file, 'X=1\n')
    expect(() => readE2eEnv(['X', 'Y', 'Z'], file)).toThrow(/Y, Z[\s\S]*e2e:provision/)
  })
})

describe('secrets in Playwright reports', () => {
  // Playwright titles fill/type/pressSequentially steps with the value, and the HTML report keeps
  // steps of passing tests, so a password passed to them ends up in playwright-report/.
  it('never passes a password to a step that puts its value in the step title', () => {
    const files: string[] = []
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name)
        if (statSync(path).isDirectory()) { if (name !== '.auth') walk(path) }
        else if (path.endsWith('.ts')) files.push(path)
      }
    }
    walk('tests/e2e')
    const offenders = files.flatMap(file => readFileSync(file, 'utf8').split('\n')
      .map((line, index) => ({ file, line: index + 1, text: line }))
      .filter(({ text }) => /\.(fill|type|pressSequentially)\([^)]*(password|Password|PASSWORD|secret)/.test(text)
        || /current-password|new-password|type="password"/.test(text) && /\.(fill|type|pressSequentially)\(/.test(text)))
    expect(offenders.map(o => `${o.file}:${o.line}`)).toEqual([])
  })
})

describe('mm03 perf spec', () => {
  it('mm03 perf spec is read-only and redacts ids', () => {
    const source = readFileSync('tests/e2e/mm03-perf-timing.spec.ts', 'utf8')
    expect(source).toContain('assertLocalBaseUrl')
    expect(source).toContain('expectQaBuilding')
    expect(source).not.toMatch(/method:\s*['"](POST|PUT|PATCH|DELETE)['"]/)
    expect(source).not.toContain('.fill(')
    expect(source).not.toContain("getByRole('button'")
    // The JSON written to disk must carry route templates, never the QA building id.
    expect(source).not.toMatch(/writeFile[^\n]*\$\{qa\}/)
    expect(source).not.toMatch(/route:\s*`[^`]*\$\{qa\}/)
    expect(source).toContain("'/dashboard/buildings/:id'")
    expect(source).not.toContain('.click(')
    expect(source).not.toContain('.press(')
    expect(source).not.toMatch(/\.request\.(post|put|patch|delete)\(/)
    expect(source).toContain("page.route('**/api/**'")
    expect(source).toContain('route.abort()')
    expect(source).toContain('blockedWrites')
  })

  it('redacts uuid, numeric and slug segments from api paths', () => {
    expect(redactApiPath('/api/buildings/0b9c7a52-1d2e-4f3a-8b6c-1234567890ab/dashboard')).toBe('/api/buildings/:id/dashboard')
    expect(redactApiPath('/api/buildings/toa-nha-a/overview')).toBe('/api/buildings/:id/overview')
    expect(redactApiPath('/api/invoices/12345')).toBe('/api/invoices/:id')
    expect(redactApiPath('/api/dashboard?building_id=abc')).toBe('/api/dashboard')
    expect(redactApiPath('/other/x')).toBe('/:unknown')
  })
})
