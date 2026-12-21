/**
 * Comparison form of a question or a building name: lowercase, no diacritics (đ → d),
 * punctuation as spaces, single spaces. Never shown to the user.
 */
export function normalizeText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036F]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** True when `phrase` appears in `text` as whole words (both already normalized). */
export function containsPhrase(text: string, phrase: string): boolean {
  if (!phrase) return false
  return ` ${text} `.includes(` ${phrase} `)
}
