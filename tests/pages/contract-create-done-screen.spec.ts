import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (file: string) => readFileSync(resolve(process.cwd(), file), 'utf8')
const createPage = read('app/pages/dashboard/contracts/create.vue')
const accountsPage = read('app/pages/dashboard/settings/tenant-accounts.vue')
const detailPage = read('app/pages/dashboard/contracts/[code]/index.vue')

describe('contract create Done screen (D-05)', () => {
  it('renders the checklist from the server move-in status, keyed by the created contract', () => {
    expect(createPage).toContain('useContractMoveInStatus(() => createdContract.value?.id ?? null)')
    expect(createPage).toContain('<ContractMoveInChecklist')
    expect(createPage).toContain('@retry="moveIn.refresh()"')
  })

  it('refreshes the status only after the optional DOCX issue has settled', () => {
    const create = createPage.slice(createPage.indexOf('async function create('), createPage.indexOf('onMounted(() => { void restoreForAccount() })'))
    expect(create.lastIndexOf('documentsApi.issue')).toBeGreaterThan(-1)
    expect(create.lastIndexOf('moveIn.refresh()')).toBeGreaterThan(create.lastIndexOf('documentsApi.issue'))
  })

  it('no longer decides DOCX state from client memory', () => {
    expect(createPage).not.toContain('data-test="done-download"')
    expect(createPage).not.toMatch(/v-if="issuedDoc"/)
  })

  it('keeps the contract page as the single primary next step', () => {
    expect(createPage).toContain('Xem hợp đồng')
  })
})

describe('Done screen destinations', () => {
  it('tenant accounts honour ?provision= and ?q=', () => {
    expect(accountsPage).toContain('route.query.provision')
    expect(accountsPage).toContain('route.query.q')
  })
  it('contract detail scrolls to a known section hash after load', () => {
    expect(detailPage).toContain('useInitialSectionScroll(contract, () => route.hash, sectionIds)')
  })
})
