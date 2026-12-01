import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const page = readFileSync(resolve('app/pages/portal/room.vue'), 'utf8')

describe('portal room refreshed UI', () => {
  it('titles the header chrome Nơi ở', () => {
    expect(page).toContain("setChrome({ title: 'Nơi ở', back: null })")
  })

  it('uses the shared portal rhythm and type roles', () => {
    expect(page).toContain('space-y-5 px-4 py-5')
    expect(page).toContain('portal-type-heading')
    expect(page).toContain('portal-type-body')
    expect(page).toContain('portal-type-caption')
  })

  it('presents lease terms as clean divider-separated rows', () => {
    expect(page).toContain('<dl class="divide-y divide-portal-border">')
    expect(page).toContain('Hợp đồng đang hiệu lực')
    expect(page).toContain('portal-money')
    expect(page).toContain('Tiền thuê hàng tháng')
    expect(page).toContain('Tiền cọc')
    expect(page).toContain('Ngày thanh toán')
    expect(page).toContain('Số người ở')
  })

  it('offers the building management contact when it is published (D7)', () => {
    expect(page).toContain('<PortalManagementContact')
    expect(page).toContain('v-if="contract.managementContact"')
    expect(page).toContain(':contact="contract.managementContact"')
  })

  it('only renders contract adjustments when the signed terms include them', () => {
    expect(page).toContain('contract.discountAmount !== 0')
    expect(page).toContain('contract.surchargeAmount !== 0')
    expect(page).toContain('Điều chỉnh hợp đồng')
    expect(page).not.toContain('contract.notes')
  })

  it('matches loading placeholders to the room summary and lease terms', () => {
    expect(page).toContain('variant="statement"')
    expect(page).toContain('variant="card"')
  })

  it('explains roommate access without implying contract ownership', () => {
    expect(page).toContain("contract.assignmentRole === 'roommate'")
    expect(page).toContain('Người ở cùng')
    expect(page).toContain('Người đứng hợp đồng')
    expect(page).toContain('contract.primaryTenantName')
  })

  it('orders the sections room, role, contract, documents, contact', () => {
    const order = ['Thông tin phòng', 'Vai trò', 'Hợp đồng đang hiệu lực', 'Hợp đồng và phụ lục', 'Liên hệ ban quản lý']
    const template = page.slice(page.indexOf('<template>'))
    const positions = order.map(label => template.indexOf(`>${label}</h2>`))
    expect(positions.every(position => position >= 0)).toBe(true)
    expect([...positions].sort((a, b) => a - b)).toEqual(positions)
  })

  it('renders each section heading exactly once', () => {
    const template = page.slice(page.indexOf('<template>'))
    for (const label of ['Thông tin phòng', 'Vai trò', 'Hợp đồng đang hiệu lực', 'Hợp đồng và phụ lục', 'Liên hệ ban quản lý']) {
      expect(template.split(`>${label}</h2>`)).toHaveLength(2)
    }
  })

  it('labels the role with the primary tenant name for a roommate', () => {
    const role = page.slice(page.indexOf('>Vai trò</h2>'), page.indexOf('>Hợp đồng đang hiệu lực</h2>'))
    expect(role).toContain("contract.assignmentRole === 'roommate'")
    expect(role).toContain('Người ở cùng')
    expect(role).toContain('contract.primaryTenantName')
    expect(role).not.toContain('officialDocs')
  })

  it('keeps legal document controls primary-tenant only and tagged for tests', () => {
    expect(page).toContain('<section v-if="contract.assignmentRole === \'primary\'" aria-labelledby="portal-official-contract-heading"')
    const documents = page.slice(page.indexOf('>Hợp đồng và phụ lục</h2>'), page.indexOf('>Liên hệ ban quản lý</h2>'))
    expect(documents).toContain('data-contract-documents')
    expect(documents).toContain('officialDocs.download(document.id)')
  })

  it('keeps each document row to one meta line and a PDF download action', () => {
    const documents = page.slice(page.indexOf('>Hợp đồng và phụ lục</h2>'), page.indexOf('>Liên hệ ban quản lý</h2>'))
    expect(documents).toContain('data-document-meta')
    expect(documents).not.toContain('<dl')
    expect(documents).toContain('formatFileSize(document.sizeBytes)')
  })

  it('omits the contact heading unless the building published a number', () => {
    const contact = page.slice(page.indexOf('<section v-if="contract.managementContact"'))
    expect(contact.startsWith('<section v-if="contract.managementContact"')).toBe(true)
    expect(contact).toContain('>Liên hệ ban quản lý</h2>')
  })

  it('shows published amendments only for the primary tenant with effective dates and diffs', () => {
    expect(page).toContain("contract.assignmentRole === 'primary' && contractAmendments.length")
    expect(page).toContain('<PortalContractAmendments')
    expect(page).toContain(':amendments="contractAmendments"')
  })
})
