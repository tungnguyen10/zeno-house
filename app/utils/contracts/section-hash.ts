export function sectionFromHash(hash: string, known: readonly string[]): string | null {
  const id = hash.startsWith('#') ? hash.slice(1) : hash
  return known.includes(id) ? id : null
}
