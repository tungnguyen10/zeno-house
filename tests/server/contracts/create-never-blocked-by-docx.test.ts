import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('contract creation is never blocked by DOCX readiness (D-03)', () => {
  it('the create service and RPC wrapper do not depend on contract documents', () => {
    for (const file of ['server/services/contracts/index.ts', 'server/repositories/contracts/index.ts']) {
      const source = readFileSync(resolve(process.cwd(), file), 'utf8')
      expect(source, file).not.toMatch(/contract-documents|collectMissing|CONTRACT_DOCUMENT_INCOMPLETE/)
    }
  })
})
