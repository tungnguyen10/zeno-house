import { createHash, timingSafeEqual } from 'node:crypto'

/** Constant-time comparison for internal worker secrets; hashing equalizes lengths. */
export function internalSecretMatches(provided: string | undefined | null, expected: string): boolean {
  if (!provided || !expected) return false
  const actual = createHash('sha256').update(provided).digest()
  const wanted = createHash('sha256').update(expected).digest()
  return timingSafeEqual(actual, wanted)
}
