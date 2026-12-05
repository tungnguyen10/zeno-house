/**
 * Keeps one operation id per user intent across failed attempts, so a retry
 * after a lost response replays on the server instead of acting twice.
 */
export function createRetryOperation() {
  let pending: { key: string, id: string } | null = null
  return {
    idFor(key: string): string {
      if (pending?.key !== key) pending = { key, id: crypto.randomUUID() }
      return pending.id
    },
    settle(): void {
      pending = null
    },
  }
}
