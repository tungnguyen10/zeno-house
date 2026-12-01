import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'

const publish = vi.fn()
const reviewAudience = vi.fn()
const loadDirectory = vi.fn()
const navigateToMock = vi.fn()
const allowNextLeave = vi.fn()
const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn() }

const state = {
  title: ref('Cúp nước'),
  body: ref('Tạm ngừng cấp nước.'),
  mode: ref('building'),
  roomIds: ref<string[]>([]),
  tenantIds: ref<string[]>([]),
  showErrors: ref(false),
  titleError: computed(() => undefined),
  bodyError: computed(() => undefined),
  residents: ref([]),
  rooms: computed(() => []),
  directoryStatus: ref('ready'),
  directoryError: ref(null),
  preview: ref<Record<string, unknown> | null>(null),
  previewStatus: ref('ready'),
  previewError: ref(null),
  previewCurrent: ref(true),
  audienceSelected: ref(true),
  audienceChanged: ref(false),
  recipientCount: ref(3),
  canPublish: ref(true),
  publishing: ref(false),
  publishError: ref<string | null>(null),
  dirty: ref(true),
  publish,
  reviewAudience,
  loadDirectory,
  loadPreview: vi.fn(),
}

vi.stubGlobal('definePageMeta', vi.fn())
vi.stubGlobal('useRoute', () => ({ params: { id: 'toa-a' } }))
vi.stubGlobal('useAuthStore', () => ({ can: (capability: string) => capability === 'tenant_announcements.publish' }))
vi.stubGlobal('useToast', () => toast)
vi.stubGlobal('useBuildingDetail', () => ({ building: ref({ id: 'b-1', name: 'Tòa A', slug: 'toa-a' }) }))
vi.stubGlobal('useTenantAnnouncementComposer', () => state)
vi.stubGlobal('usePortalUnsavedChanges', () => ({
  discardOpen: ref(false),
  guardRouteLeave: vi.fn(),
  keepEditing: vi.fn(),
  discardChanges: vi.fn(),
  allowNextLeave,
  onBeforeUnload: vi.fn(),
}))
vi.stubGlobal('onBeforeRouteLeave', vi.fn())
vi.stubGlobal('navigateTo', navigateToMock)

const ComposePage = (await import('../../app/pages/dashboard/buildings/[id]/announcements/new.vue')).default

const passthrough = { template: '<div><slot /></div>' }
const stubs = {
  UiPageHeader: { props: ['title'], template: '<header><h1>{{ title }}</h1><slot name="actions" /></header>' },
  UiAlert: { props: ['title'], template: '<div class="alert"><strong>{{ title }}</strong><slot /></div>' },
  UiSurfacePanel: passthrough,
  UiInput: true,
  UiTextarea: true,
  UiTabs: true,
  UiSkeleton: true,
  UiCheckbox: true,
  UiSearchInput: true,
  UiConfirmModal: true,
  UiModal: { props: ['open', 'title'], template: '<div v-if="open" class="modal"><p>{{ title }}</p><slot /><slot name="footer" /></div>' },
}

function setPreview(counts: { total: number; inPortal: number; withPush: number; withoutAccount: number }, pushEnabled = true) {
  state.preview.value = { audience: { mode: 'building', ids: [] }, recipientIds: [], recipients: [], counts, pushEnabled }
  state.recipientCount.value = counts.inPortal
}

describe('announcement compose page', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.audienceChanged.value = false
    state.publishError.value = null
    state.canPublish.value = true
    setPreview({ total: 4, inPortal: 3, withPush: 1, withoutAccount: 1 })
  })

  it('shows honest preview counts and names the recipient count on the send button', async () => {
    const wrapper = mount(ComposePage, { global: { stubs } })
    expect(wrapper.text()).toContain('3 người sẽ nhận')
    expect(wrapper.text()).toContain('Có thiết bị bật thông báo đẩy')
    expect(wrapper.text()).toContain('Người chưa có tài khoản không nhận được thông báo này')
    const send = wrapper.findAll('button').find(button => button.text() === 'Gửi tới 3 người')
    expect(send).toBeTruthy()
    expect(loadDirectory).toHaveBeenCalled()
  })

  it('explains when the building has push turned off', () => {
    setPreview({ total: 2, inPortal: 2, withPush: 0, withoutAccount: 0 }, false)
    const wrapper = mount(ComposePage, { global: { stubs } })
    expect(wrapper.text()).toContain('Tòa này chưa bật thông báo đẩy')
  })

  it('confirms before sending, then opens the result page', async () => {
    publish.mockResolvedValueOnce({ announcementId: 'a-1', inPortalCount: 3 })
    const wrapper = mount(ComposePage, { global: { stubs } })
    await wrapper.get('form').trigger('submit')
    expect(publish).not.toHaveBeenCalled()
    expect(wrapper.get('.modal').text()).toContain('Nội dung không sửa được sau khi gửi')
    const confirm = wrapper.get('.modal').findAll('button').find(button => button.text() === 'Gửi tới 3 người')!
    await confirm.trigger('click')
    await flushPromises()
    expect(publish).toHaveBeenCalledTimes(1)
    expect(allowNextLeave).toHaveBeenCalled()
    expect(navigateToMock).toHaveBeenCalledWith('/dashboard/buildings/toa-a/announcements/a-1')
  })

  it('asks to review recipients after AUDIENCE_CHANGED and disables sending', async () => {
    state.audienceChanged.value = true
    state.canPublish.value = false
    const wrapper = mount(ComposePage, { global: { stubs } })
    expect(wrapper.text()).toContain('Danh sách người nhận vừa thay đổi')
    const send = wrapper.findAll('button').find(button => button.text() === 'Gửi tới 3 người')!
    expect(send.attributes('disabled')).toBeDefined()
    const review = wrapper.findAll('button').find(button => button.text() === 'Xem lại người nhận')!
    await review.trigger('click')
    expect(reviewAudience).toHaveBeenCalled()
  })
})
