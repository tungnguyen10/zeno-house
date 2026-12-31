import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  IDENTITY_SIGNED_URL_MAX_TTL_SECONDS,
  SIGNED_URL_MAX_TTL_SECONDS,
  SIGNED_URL_TTL,
} from '../../../server/utils/signed-url-policy'

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) walk(full, out)
    else if (full.endsWith('.ts')) out.push(full)
  }
  return out
}

describe('signed URL policy', () => {
  it('every createSignedUrl call uses the shared TTL policy', () => {
    const offenders: string[] = []
    for (const file of walk(join(process.cwd(), 'server'))) {
      if (file.endsWith('signed-url-policy.ts')) continue
      const source = readFileSync(file, 'utf8')
      for (const match of source.matchAll(/\.createSignedUrl\(\s*(?!event\b)[^,()]+,\s*([^)]*)\)/g)) {
        if (!match[1]!.trim().startsWith('SIGNED_URL_TTL.')) offenders.push(`${file}: ${match[0]}`)
      }
    }
    expect(offenders).toEqual([])
  })

  it('TTLs stay within the ceilings', () => {
    for (const value of Object.values(SIGNED_URL_TTL)) {
      expect(value).toBeLessThanOrEqual(SIGNED_URL_MAX_TTL_SECONDS)
    }
    expect(SIGNED_URL_TTL.identityImage).toBeLessThanOrEqual(IDENTITY_SIGNED_URL_MAX_TTL_SECONDS)
  })
})
