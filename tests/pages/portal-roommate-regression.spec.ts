import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import Home from '~/pages/portal/index.vue'
import InvoicesPage from '~/pages/portal/invoices/index.vue'
import Room from '~/pages/portal/room.vue'
import PortalButton from '~/components/portal/PortalButton.vue'
import PortalCard from '~/components/portal/PortalCard.vue'
import PortalDebtSummary from '~/components/portal/PortalDebtSummary.vue'
import PortalHomeActivity from '~/components/portal/PortalHomeActivity.vue'
import PortalHomeHero from '~/components/portal/PortalHomeHero.vue'
import PortalHomeRoomCard from '~/components/portal/PortalHomeRoomCard.vue'
import PortalHomeShortcuts from '~/components/portal/PortalHomeShortcuts.vue'
import PortalManagementContact from '~/components/portal/PortalManagementContact.vue'
import PortalStatusBadge from '~/components/portal/PortalStatusBadge.vue'
import { usePortalInvoiceGroups } from '~/composables/tenant-portal/usePortalInvoiceGroups'
import { usePortalRequests } from '~/composables/tenant-portal/usePortalRequests'
import type {
  TenantContractSummary,
  TenantFinancialSummary,
  TenantInvoiceListItem,
  TenantManagementContact,
} from '~/types/tenant-portal'

const PRIMARY_NAME = 'Nguyễn Văn A'

const contract = ref<TenantContractSummary | null>(null)

function makeContract(overrides: Partial<TenantContractSummary> = {}): TenantContractSummary {
  return {
    id: 'c1',
    contractCode: 'HĐ-001',
    roomNumber: '101',
    buildingName: 'Tòa A',
    startDate: '2026-01-01',
    endDate: '2027-01-01',
    monthlyRent: 3_000_000,
    deposit: 3_000_000,
    paymentDueDay: 5,
    paymentDueDaySource: 'contract',
    occupantCount: 2,
    discountAmount: 0,
    surchargeAmount: 0,
    status: 'active',
    assignmentRole: 'roommate',
    primaryTenantName: PRIMARY_NAME,
    managementContact: { phone: '0901234567', zalo: '0901234567' },
    ...overrides,
  }
}

function invoice(overrides: Partial<TenantInvoiceListItem> = {}): TenantInvoiceListItem {
  return {
    id: 'inv-1',
    invoiceCode: 'HD-001',
    billingPeriodId: 'p1',
    periodYear: 2026,
    periodMonth: 7,
    buildingId: 'b1',
    buildingName: 'Tòa A',
    buildingSlug: 'toa-a',
    roomId: 'r1',
    roomNumber: '101',
    contractId: 'c1',
    contractCode: 'HĐ-1',
    totalAmount: 1_000_000,
    paidAmount: 0,
    balanceAmount: 1_000_000,
    dueDate: '2026-07-15',
    gracePeriodDays: 0,
    overdueDate: null,
    status: 'issued',
    issuedAt: null,
    voidedAt: null,
    voidReason: null,
    notes: null,
    ...overrides,
  } as TenantInvoiceListItem
}

const noop = () => {}
const stubs = {
  PortalPullToRefresh: { props: ['onRefresh'], template: '<div><slot /></div>' },
  PortalSkeleton: true,
  PortalEmptyState: { props: ['title'], template: '<div data-empty>{{ title }}</div>' },
  PortalPushOptIn: true,
  PortalContractAmendments: { props: ['amendments'], template: '<div data-amendments :data-count="amendments.length" />' },
  ClientOnly: { template: '<div><slot /></div>' },
  NuxtLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
  IconChevronRight: true,
  IconCheckSmall: true,
  IconPhone: true,
  IconZalo: true,
  IconAlertCircle: true,
  IconBell: true,
  IconSpinner: true,
  IconRefresh: true,
  IconDoor: true,
  IconUser: true,
  IconBuilding: true,
  IconDocumentText: true,
  IconReceipt: true,
  IconCalendar: true,
  IconMessageCircle: true,
}
const components = {
  PortalButton,
  PortalCard,
  PortalDebtSummary,
  PortalHomeActivity,
  PortalHomeHero,
  PortalHomeRoomCard,
  PortalHomeShortcuts,
  PortalManagementContact,
  PortalStatusBadge,
}

function expectNoBlankHeadings(wrapper: ReturnType<typeof mount>) {
  const headings = wrapper.findAll('h2')
  expect(headings.length).toBeGreaterThan(0)
  expect(headings.every(heading => heading.text().trim().length > 0)).toBe(true)
}

describe('portal Home — roommate and null data', () => {
  const summary = ref<TenantFinancialSummary>({
    outstandingAmount: 0, outstandingCount: 0, overdueAmount: 0, overdueCount: 0, nextInvoice: null,
  })
  const latest = ref<TenantInvoiceListItem | null>(null)
  const openRequests = ref(0)
  const unread = ref(0)

  function mountHome() {
    return mount(Home, { global: { stubs, components, mocks: { navigateTo: noop } } })
  }

  beforeEach(() => {
    contract.value = null
    summary.value = { outstandingAmount: 0, outstandingCount: 0, overdueAmount: 0, overdueCount: 0, nextInvoice: null }
    latest.value = null
    openRequests.value = 0
    unread.value = 0
    vi.stubGlobal('definePageMeta', vi.fn())
    vi.stubGlobal('navigateTo', noop)
    vi.stubGlobal('usePortalChrome', () => ({ setChrome: vi.fn() }))
    vi.stubGlobal('usePortalProfile', () => ({ profile: ref({ fullName: 'Trần Thị B' }), status: ref('success') }))
    vi.stubGlobal('usePortalContract', () => ({ contract, status: ref('success') }))
    vi.stubGlobal('usePortalInvoices', () => ({
      invoices: computed(() => []),
      latest,
      financialSummary: summary,
      status: ref('success'),
      error: ref(null),
      refresh: vi.fn(async () => {}),
    }))
    vi.stubGlobal('usePortalOpenRequestCount', () => ({
      count: computed(() => openRequests.value), status: ref('success'), refresh: vi.fn(async () => {}),
    }))
    vi.stubGlobal('usePortalNotifications', () => ({ unreadCount: unread }))
    vi.stubGlobal('usePortalRecentActivity', () => ({ items: ref([]), status: ref('success'), refresh: vi.fn(async () => {}) }))
  })

  it('keeps the roommate room card linked to the residence page', () => {
    contract.value = makeContract()
    const identity = mountHome().get('[data-portal-identity]')
    expect(identity.element.tagName).toBe('A')
    expect(identity.attributes('href')).toBe('/portal/room')
    expect(identity.get('[data-room-code]').text()).toBe('101')
    expect(identity.text()).toContain(`Người ở cùng · hợp đồng của ${PRIMARY_NAME}`)
  })

  it('renders an intentional empty state with no contract, no debt, no requests and no unread', () => {
    const wrapper = mountHome()
    const text = wrapper.text()

    expect(wrapper.get('[data-portal-identity]').element.tagName).toBe('P')
    expect(text).toContain('Chưa có nơi ở đang hoạt động')
    expect(text).toContain('Không có khoản cần thanh toán')
    expect(text).toContain('Chưa có hoạt động nào')
    expect(wrapper.find('[data-open-requests]').exists()).toBe(false)
    expect(wrapper.find('[data-debt-cta]').exists()).toBe(false)
    expect(wrapper.find('a[href^="tel:"]').exists()).toBe(false)
    expect(wrapper.find('a[href^="https://zalo.me/"]').exists()).toBe(false)
    expect(text).not.toContain('Gọi ban quản lý')
    expect(text).not.toContain('Nhắn Zalo')
    expect(wrapper.get('a[href="/portal/requests?compose=1"]').text()).toContain('Báo sự cố')
    expectNoBlankHeadings(wrapper)
  })

  it('shows the settled state for a roommate whose management published no contact', () => {
    contract.value = makeContract({ managementContact: null })
    latest.value = invoice({ id: 'inv-paid', status: 'paid', paidAmount: 1_000_000, balanceAmount: 0 })
    const wrapper = mountHome()
    const text = wrapper.text()

    expect(wrapper.get('[data-portal-identity]').attributes('href')).toBe('/portal/room')
    expect(text).toContain('Không có khoản cần thanh toán')
    expect(text).toContain('Người ở cùng · hợp đồng của')
    expect(wrapper.find('a[href^="tel:"]').exists()).toBe(false)
    expect(wrapper.find('a[href^="https://zalo.me/"]').exists()).toBe(false)
    expect(wrapper.get('a[href="/portal/requests?compose=1"]').exists()).toBe(true)
    expectNoBlankHeadings(wrapper)
  })

  it('treats a contact with neither number as no contact', () => {
    const empty: TenantManagementContact = { phone: null, zalo: null }
    contract.value = makeContract({ managementContact: empty })
    const wrapper = mountHome()
    expect(wrapper.find('a[href^="tel:"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Gọi ban quản lý')
    expectNoBlankHeadings(wrapper)
  })
})

describe('portal Residence — roommate and null data', () => {
  const amendments = ref<unknown[]>([])
  const documents = ref<unknown[]>([])
  const members = ref<unknown[]>([])

  function mountRoom() {
    return mount(Room, { global: { stubs, components } })
  }

  beforeEach(() => {
    contract.value = makeContract()
    amendments.value = [{ id: 'a1', sequenceNo: 1, title: 'Phụ lục 1' }]
    documents.value = [{ id: 'd1', type: 'contract', versionNo: 1, status: 'signed', signedDate: '2026-01-01', issuedAt: null }]
    members.value = []
    vi.stubGlobal('definePageMeta', vi.fn())
    vi.stubGlobal('usePortalChrome', () => ({ setChrome: vi.fn() }))
    vi.stubGlobal('usePortalContract', () => ({
      contract, contractAmendments: amendments, status: ref('success'), error: ref(null), refresh: vi.fn(async () => {}),
    }))
    vi.stubGlobal('usePortalRoomMembers', () => ({ members: computed(() => members.value) }))
    vi.stubGlobal('usePortalContractDocuments', () => ({
      documents: computed(() => documents.value),
      status: ref('success'),
      error: ref(null),
      refresh: vi.fn(),
      downloading: ref(null),
      downloadError: ref(null),
      download: vi.fn(),
    }))
  })

  it('shows the roommate role and primary tenant name without legal-document controls', () => {
    const wrapper = mountRoom()
    const text = wrapper.text()

    expect(text).toContain('Người ở cùng')
    expect(text).toContain(PRIMARY_NAME)
    expect(wrapper.find('[data-contract-documents]').exists()).toBe(false)
    expect(wrapper.find('[data-amendments]').exists()).toBe(false)
    expect(text).not.toContain('Hợp đồng và phụ lục')
    expect(text).not.toContain('Tải hợp đồng')
    expect(text).not.toContain('Bạn là người đứng tên hợp đồng')
    expectNoBlankHeadings(wrapper)
  })

  it('omits the contact heading when no management contact is published', () => {
    contract.value = makeContract({ managementContact: null })
    const wrapper = mountRoom()
    expect(wrapper.text()).not.toContain('Liên hệ ban quản lý')
    expect(wrapper.find('a[href^="tel:"]').exists()).toBe(false)
    expectNoBlankHeadings(wrapper)
  })

  it('shows the contact section when management published a number', () => {
    const wrapper = mountRoom()
    expect(wrapper.findAll('h2').some(heading => heading.text() === 'Liên hệ ban quản lý')).toBe(true)
    expect(wrapper.find('a[href^="tel:"]').exists()).toBe(true)
  })

  it('omits the primary tenant line when the name is unknown', () => {
    contract.value = makeContract({ primaryTenantName: null })
    const text = mountRoom().text()
    expect(text).toContain('Người ở cùng')
    expect(text).not.toContain('Người đứng hợp đồng:')
  })

  it('shows documents and published amendments to the primary tenant', () => {
    contract.value = makeContract({ assignmentRole: 'primary', primaryTenantName: null })
    const wrapper = mountRoom()
    expect(wrapper.find('[data-contract-documents]').exists()).toBe(true)
    expect(wrapper.text()).toContain('Tải hợp đồng')
    expect(wrapper.get('[data-amendments]').attributes('data-count')).toBe('1')
    expect(wrapper.text()).not.toContain('Người ở cùng')
    expectNoBlankHeadings(wrapper)
  })

  it('lists room members for both roles and omits the card when the roster is empty', () => {
    expect(mountRoom().find('[data-room-members]').exists()).toBe(false)

    members.value = [
      { id: 'o1', fullName: PRIMARY_NAME, role: 'primary', moveInDate: '2026-01-01', isSelf: false },
      { id: 'o2', fullName: 'Trần Thị B', role: 'roommate', moveInDate: '2026-02-01', isSelf: true },
    ]
    const text = mountRoom().get('[data-room-members]').text()
    expect(text).toContain('Thành viên ở phòng')
    expect(text).toContain('2 người')
    expect(text).toContain('Trần Thị B (Bạn)')
    expect(text).toContain('Người đứng hợp đồng · ở từ')
    expect(text).toContain('Người ở cùng · ở từ')
  })

  it('renders a labelled empty state without a contract', () => {
    contract.value = null
    const wrapper = mountRoom()
    expect(wrapper.get('[data-empty]').text()).toBe('Chưa có hợp đồng')
    expect(wrapper.find('[data-contract-documents]').exists()).toBe(false)
  })
})

describe('portal list requests for a roommate caller', () => {
  type Query = Record<string, unknown>
  const fetchQueries: Array<{ url: string, query: Query }> = []
  const asyncQueries: Array<{ url: string, query: Query }> = []

  function pageOf(rows: unknown[], total: number, query: Query) {
    const size = Number(query.page_size ?? query.limit)
    return {
      data: rows,
      meta: { total, page: Number(query.page), limit: size, totalPages: Math.ceil(total / size) },
    }
  }

  beforeEach(() => {
    fetchQueries.length = 0
    asyncQueries.length = 0
    contract.value = makeContract()
    vi.stubGlobal('definePageMeta', vi.fn())
    vi.stubGlobal('useRoute', () => ({ query: {} }))
    vi.stubGlobal('usePortalChrome', () => ({ setChrome: vi.fn() }))
    vi.stubGlobal('usePortalSessionKey', (resource: string) => ref(`portal-roommate-${resource}`))
    vi.stubGlobal('usePortalInvoiceGroups', usePortalInvoiceGroups)
    vi.stubGlobal('useFetch', (url: string, options: { query: Query }) => {
      fetchQueries.push({ url, query: options.query })
      const outstanding = options.query.scope === 'outstanding'
      const rows = outstanding
        ? [invoice({ id: 'inv-out-1' })]
        : [invoice({ id: 'inv-his-1', status: 'paid', paidAmount: 1_000_000, balanceAmount: 0 })]
      return {
        data: ref(pageOf(rows, outstanding ? 101 : 41, options.query)),
        status: ref('success'),
        error: ref(null),
        refresh: vi.fn(async () => {}),
      }
    })
    vi.stubGlobal('apiFetch', vi.fn(async (url: string, options: { query: Query }) => {
      asyncQueries.push({ url, query: options.query })
      return pageOf([], 101, options.query)
    }))
  })

  it('Invoices requests only the outstanding and history scopes with no stray keys', async () => {
    const wrapper = mount(InvoicesPage, { global: { stubs: { ...stubs, PortalSpendingChart: true }, components } })
    await flushPromises()

    expect(fetchQueries.map(call => call.url)).toEqual(['/api/tenant/invoices', '/api/tenant/invoices'])
    expect(fetchQueries.map(call => call.query.scope).sort()).toEqual(['history', 'outstanding'])

    for (const button of wrapper.findAll('button').filter(candidate => candidate.text().includes('Tải thêm hóa đơn'))) {
      await button.trigger('click')
    }
    await flushPromises()
    expect(asyncQueries).toHaveLength(2)

    for (const { query } of [...fetchQueries, ...asyncQueries]) {
      expect(['outstanding', 'history']).toContain(query.scope)
      expect(Object.keys(query).sort()).toEqual(['page', 'page_size', 'scope'])
    }
    const serialized = JSON.stringify([...fetchQueries, ...asyncQueries])
    expect(serialized).not.toMatch(/building_id|tenant_id|contract_id|buildingId|tenantId|contractId/)
    expectNoBlankHeadings(wrapper)
  })

  it('Support requests only the open and resolved statuses with no stray keys', () => {
    const requests = usePortalRequests()
    expect(requests.open.items.value).toBeDefined()
    expect(fetchQueries.map(call => call.url)).toEqual(['/api/tenant/requests', '/api/tenant/requests'])
    expect(fetchQueries.map(call => call.query.status).sort()).toEqual(['open', 'resolved'])
    for (const { query } of fetchQueries) {
      expect(Object.keys(query).sort()).toEqual(['limit', 'page', 'status'])
    }
    expect(JSON.stringify(fetchQueries)).not.toMatch(/building_id|tenant_id|contract_id/)
  })
})
