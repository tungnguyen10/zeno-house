<script setup lang="ts">
import type { Tenant } from '~/types/tenants'
import type { ApiSuccess } from '~/types/api'
import type {
  TenantAccountCredentials,
  TenantAccountListItem,
  TenantAccountOrphan,
  TenantAccountRemovalOutcome,
} from '~/types/tenant-accounts'
import { getApiErrorMessage } from '~/utils/api-error'

definePageMeta({
  middleware: () => {
    const authStore = useAuthStore()
    if (!authStore.can('tenant.account.provision')) return navigateTo('/dashboard')
  },
})

// Mobile large-title collapse: fades into the persistent app header once scrolled past.
const titleSentinel = ref<HTMLElement | null>(null)
const isTitleCollapsed = ref(false)
useIntersectionObserver(titleSentinel, ([entry]) => {
  isTitleCollapsed.value = !!entry && !entry.isIntersecting
})
const headerTitle = useAppHeaderTitle()
const compactTitle = computed(() => (isTitleCollapsed.value ? 'Tài khoản người thuê' : null))
watchEffect(() => {
  headerTitle.value = compactTitle.value
})
onBeforeUnmount(() => {
  // A newer page can claim this slot before this instance unmounts during a
  // page transition — only clear it if it's still ours.
  if (headerTitle.value === compactTitle.value) headerTitle.value = null
})

const route = useRoute()
const router = useRouter()
const toast = useToast()
const authStore = useAuthStore()
const {
  accounts,
  status,
  error,
  orphans,
  orphansLoading,
  orphansError,
  loadOrphans,
  provision,
  setStatus,
  resetPassword,
  revoke,
  reconcileOrphan,
}
  = useTenantAccounts()
const canReconcileOrphans = computed(() => authStore.can('users.manage.global'))
const query = ref('')
const filteredAccounts = computed(() => {
  const needle = query.value.trim().toLocaleLowerCase('vi')
  if (!needle) return accounts.value
  return accounts.value.filter(account =>
    [account.tenantName, account.tenantCode, account.email].some(value => value?.toLocaleLowerCase('vi').includes(needle)),
  )
})

// ── Provision + tenant search ────────────────────────────────────────────────
const provisionOpen = ref(false)
const searchResults = ref<Tenant[]>([])
const searching = ref(false)
const selectedTenant = ref<Tenant | null>(null)
const provisionEmail = ref('')
const provisionBusy = ref(false)
let searchTimer: ReturnType<typeof setTimeout> | null = null
let tenantSearchRequestId = 0

const availableTenants = computed(() => {
  const linkedIds = new Set(accounts.value.map(account => account.tenantId))
  return searchResults.value.filter(tenant =>
    tenant.accessLevel !== 'basic' && (!linkedIds.has(tenant.id) || tenant.id === selectedTenant.value?.id),
  )
})

watch(selectedTenant, tenant => {
  if (tenant) provisionEmail.value = tenant.email ?? ''
})

function queueTenantSearch(query: string) {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => runSearch(query), 300)
}

onBeforeUnmount(() => {
  if (searchTimer) clearTimeout(searchTimer)
})

async function runSearch(query: string) {
  const requestId = ++tenantSearchRequestId
  searching.value = true
  try {
    const res = await apiFetch<ApiSuccess<Tenant[]>>('/api/tenants', {
      query: { q: query.trim() || undefined, limit: 20, sort: 'full_name', order: 'asc' },
    })
    if (requestId !== tenantSearchRequestId) return
    const refreshedSelection = (res.data ?? []).find(tenant => tenant.id === selectedTenant.value?.id)
    if (refreshedSelection?.accessLevel === 'basic' || selectedTenant.value?.accessLevel === 'basic') {
      selectedTenant.value = null
    }
    else if (refreshedSelection) {
      selectedTenant.value = refreshedSelection
    }
    searchResults.value = (res.data ?? []).filter(tenant => tenant.accessLevel !== 'basic')
    if (selectedTenant.value && !searchResults.value.some(tenant => tenant.id === selectedTenant.value?.id)) {
      searchResults.value.unshift(selectedTenant.value)
    }
  }
  catch (e) {
    if (requestId !== tenantSearchRequestId) return
    toast.error(getApiErrorMessage(e))
  }
  finally {
    if (requestId === tenantSearchRequestId) searching.value = false
  }
}

function openProvision(initialQuery = '') {
  searchResults.value = []
  selectedTenant.value = null
  provisionEmail.value = ''
  provisionOpen.value = true
  return runSearch(initialQuery)
}

async function handleProvision() {
  if (!selectedTenant.value || selectedTenant.value.accessLevel === 'basic' || provisionBusy.value) {
    toast.error('Hãy chọn người thuê.')
    return
  }
  if (!provisionEmail.value.trim()) {
    toast.error('Hãy nhập email đăng nhập.')
    return
  }
  provisionBusy.value = true
  try {
    const cred = await provision(selectedTenant.value.id, { email: provisionEmail.value.trim() })
    provisionOpen.value = false
    showCredentials(cred)
    toast.success('Đã cấp tài khoản.')
  }
  catch (e) {
    toast.error(getApiErrorMessage(e, 'Không thể cấp tài khoản.'))
  }
  finally {
    provisionBusy.value = false
  }
}

// ── One-time credentials ─────────────────────────────────────────────────────
const credentials = ref<TenantAccountCredentials | null>(null)
const credentialsOpen = ref(false)

function showCredentials(cred: TenantAccountCredentials) {
  credentials.value = cred
  credentialsOpen.value = true
}

function closeCredentials() {
  credentialsOpen.value = false
  credentials.value = null
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success('Đã sao chép.')
  }
  catch {
    toast.error('Không sao chép được.')
  }
}

// ── Row lifecycle actions ────────────────────────────────────────────────────
const busyTenantId = ref<string | null>(null)

async function toggleStatus(item: TenantAccountListItem) {
  if (item.health !== 'linked') return
  busyTenantId.value = item.tenantId
  try {
    await setStatus(item.tenantId, item.status === 'active' ? 'disabled' : 'active')
    toast.success(item.status === 'active' ? 'Đã khoá tài khoản.' : 'Đã mở lại tài khoản.')
  }
  catch (e) {
    toast.error(getApiErrorMessage(e, item.status === 'active' ? 'Không thể khoá tài khoản.' : 'Không thể mở lại tài khoản.'))
  }
  finally {
    busyTenantId.value = null
  }
}

const resetTarget = ref<TenantAccountListItem | null>(null)
const resetBusy = ref(false)

async function confirmReset() {
  if (!resetTarget.value || resetTarget.value.health !== 'linked') return
  resetBusy.value = true
  try {
    const cred = await resetPassword(resetTarget.value.tenantId)
    resetTarget.value = null
    showCredentials(cred)
    toast.success('Đã đặt lại mật khẩu.')
  }
  catch (e) {
    toast.error(getApiErrorMessage(e, 'Không thể đặt lại mật khẩu.'))
  }
  finally {
    resetBusy.value = false
  }
}

const revokeTarget = ref<TenantAccountListItem | null>(null)
const revokeBusy = ref(false)

async function confirmRevoke() {
  if (!revokeTarget.value) return
  revokeBusy.value = true
  try {
    const result = await revoke(revokeTarget.value.tenantId)
    revokeTarget.value = null
    toast.success(removalMessage(result.outcome))
  }
  catch (e) {
    toast.error(getApiErrorMessage(e, 'Không thể gỡ quyền truy cập.'))
  }
  finally {
    revokeBusy.value = false
  }
}

const revokeMessage = computed(() =>
  revokeTarget.value
    ? `Gỡ quyền truy cập portal của ${revokeTarget.value.tenantName}? Quyền truy cập sẽ bị chặn trước. Hệ thống sẽ xoá tài khoản Auth nếu an toàn; nếu còn dữ liệu tham chiếu, tài khoản sẽ được vô hiệu hoá để bảo toàn lịch sử.`
    : '',
)

function removalMessage(outcome: TenantAccountRemovalOutcome): string {
  return outcome === 'deleted'
    ? 'Đã xoá tài khoản Auth và giải phóng email.'
    : 'Đã vô hiệu hoá tài khoản và gỡ liên kết portal; dữ liệu lịch sử được giữ lại.'
}

const orphanTarget = ref<TenantAccountOrphan | null>(null)
const orphanBusy = ref(false)

async function confirmReconcileOrphan() {
  if (!orphanTarget.value) return
  orphanBusy.value = true
  try {
    const result = await reconcileOrphan(orphanTarget.value.authUserId)
    orphanTarget.value = null
    toast.success(removalMessage(result.outcome))
  }
  catch (error) {
    toast.error(getApiErrorMessage(error, 'Không thể xử lý tài khoản mồ côi.'))
  }
  finally {
    orphanBusy.value = false
  }
}

// Deep links from the contract Done screen: ?q= prefills the search, ?provision= opens the modal.
onMounted(async () => {
  if (canReconcileOrphans.value) void loadOrphans()
  const initialSearch = typeof route.query.q === 'string' ? route.query.q : ''
  const provisionCode = typeof route.query.provision === 'string' ? route.query.provision.trim() : ''
  if (initialSearch) query.value = initialSearch
  if (provisionCode) {
    await openProvision(provisionCode)
    selectedTenant.value = availableTenants.value.find(tenant => tenant.code === provisionCode) ?? null
  }
  if (initialSearch || provisionCode) {
    await router.replace({ query: { ...route.query, provision: undefined, q: undefined } })
  }
})
</script>

<template>
  <div>
    <UiPageHeader
      title="Tài khoản người thuê"
      description="Cấp và quản lý tài khoản đăng nhập portal cho khách thuê đã có trong hệ thống."
      back-to="/dashboard/settings"
      :back-link="false"
      :reserve-global-actions="false"
    >
      <div ref="titleSentinel" aria-hidden="true" />
      <template #actions>
        <UiButton variant="primary" class="min-h-11 sm:min-h-0" aria-label="Cấp tài khoản" @click="openProvision()">
          <IconPlus class="h-4 w-4" aria-hidden="true" />
          <span class="sm:hidden">Cấp</span><span class="hidden sm:inline">Cấp tài khoản</span>
        </UiButton>
      </template>
    </UiPageHeader>

    <UiSearchInput
      v-if="accounts.length > 0"
      v-model="query"
      placeholder="Tìm theo tên, mã hoặc email"
      aria-label="Tìm tài khoản người thuê"
      density="normal"
      class="mb-4 sm:max-w-sm [&_input]:min-h-11 sm:[&_input]:min-h-0"
    />

    <UiAlert v-if="error" severity="danger" title="Không tải được danh sách">
      {{ getApiErrorMessage(error, 'Hãy tải lại trang và thử lại.') }}
    </UiAlert>

    <div v-else-if="status === 'pending' && accounts.length === 0" class="space-y-2" aria-busy="true">
      <UiSkeleton v-for="i in 3" :key="i" class="h-16 w-full" />
    </div>

    <UiEmptyState
      v-else-if="filteredAccounts.length === 0"
      :variant="query ? 'search' : 'default'"
      :title="query ? 'Không tìm thấy tài khoản' : 'Chưa có tài khoản nào'"
      :description="query ? 'Thử tên, mã hoặc email khác.' : 'Nhấn “Cấp tài khoản” để tạo tài khoản portal cho một khách thuê.'"
    />

    <ul
      v-else
      role="list"
      class="-mx-4 divide-y divide-ui-border border-y border-ui-border bg-ui-surface sm:mx-0 sm:overflow-hidden sm:rounded-lg sm:border"
    >
      <li
        v-for="row in filteredAccounts"
        :key="row.tenantId"
        :data-tenant-id="row.tenantId"
        class="flex items-center gap-3 px-4 py-3"
      >
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p class="truncate text-sm font-medium text-ui-primary">{{ row.tenantName }}</p>
            <UiStatusBadge :status="row.health === 'missing_auth' ? row.health : row.status" />
          </div>
          <p class="truncate text-xs text-ui-muted">
            <span class="font-mono">{{ row.tenantCode }}</span>
            <span aria-hidden="true"> · </span>
            <span v-if="row.email">{{ row.email }}</span>
            <span v-else class="text-status-warning">Không có email Auth</span>
          </p>
        </div>
        <UiDropdownMenu class="shrink-0" trigger-class="min-h-11 min-w-11 md:min-h-9 md:min-w-9" :aria-label="`Thao tác cho ${row.tenantName}`">
          <UiDropdownMenuItem
            :disabled="row.health !== 'linked' || busyTenantId === row.tenantId"
            :loading="busyTenantId === row.tenantId"
            @click="toggleStatus(row)"
          >
            {{ row.status === 'active' ? 'Khoá' : 'Mở lại' }}
          </UiDropdownMenuItem>
          <UiDropdownMenuItem :disabled="row.health !== 'linked'" @click="resetTarget = row">
            Đặt lại mật khẩu
          </UiDropdownMenuItem>
          <UiDropdownMenuItem variant="danger" @click="revokeTarget = row">
            {{ row.health === 'missing_auth' ? 'Dọn liên kết' : 'Gỡ quyền truy cập' }}
          </UiDropdownMenuItem>
        </UiDropdownMenu>
      </li>
    </ul>

    <section v-if="canReconcileOrphans" class="mt-8 space-y-3" aria-label="Tài khoản Auth mồ côi">
      <UiAlert v-if="orphansError" severity="danger" title="Không thể kiểm tra tài khoản mồ côi">
        <p>{{ getApiErrorMessage(orphansError, 'Hãy thử lại sau.') }}</p>
        <UiButton class="mt-2 min-h-11 sm:min-h-0" variant="secondary" size="sm" :loading="orphansLoading" @click="loadOrphans">Kiểm tra lại</UiButton>
      </UiAlert>
      <UiSkeleton v-else-if="orphansLoading && orphans.length === 0" class="h-12 w-full" />
      <div v-else-if="orphans.length === 0" class="flex items-center gap-3 rounded-lg border border-ui-border px-4 py-3">
        <IconCheckCircle class="h-4 w-4 shrink-0 text-status-success" aria-hidden="true" />
        <p class="min-w-0 flex-1 text-sm text-ui-muted">Không có tài khoản Auth mồ côi</p>
        <UiButton class="min-h-11 sm:min-h-0" variant="secondary" size="sm" :loading="orphansLoading" @click="loadOrphans">Kiểm tra lại</UiButton>
      </div>
      <template v-else>
        <div class="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 class="text-sm font-semibold text-ui-primary">{{ orphans.length }} tài khoản Auth mồ côi</h2>
            <p class="mt-1 text-sm text-ui-muted">Tài khoản mang vai trò người thuê nhưng không còn liên kết tới hồ sơ người thuê.</p>
          </div>
          <UiButton class="min-h-11 sm:min-h-0" variant="secondary" size="sm" :loading="orphansLoading" @click="loadOrphans">Kiểm tra lại</UiButton>
        </div>
        <div class="-mx-4 space-y-2 sm:mx-0">
        <article
          v-for="orphan in orphans"
          :key="orphan.authUserId"
          class="flex flex-col gap-3 border-y border-status-warning/30 bg-status-warning/5 p-4 sm:flex-row sm:items-center sm:justify-between sm:rounded-xl sm:border"
        >
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <p class="break-all font-medium text-ui-primary">{{ orphan.email ?? 'Không có email' }}</p>
              <UiStatusBadge status="orphaned" />
            </div>
            <p class="mt-1 text-xs text-ui-muted">
              Tạo ngày {{ new Date(orphan.createdAt).toLocaleDateString('vi-VN') }}
              <span v-if="orphan.lastSignInAt"> · Đăng nhập gần nhất {{ new Date(orphan.lastSignInAt).toLocaleDateString('vi-VN') }}</span>
            </p>
          </div>
          <UiButton class="min-h-11 sm:min-h-0" variant="danger" size="sm" @click="orphanTarget = orphan">Xử lý tài khoản</UiButton>
        </article>
        </div>
      </template>
    </section>

    <!-- Provision modal -->
    <UiModal :open="provisionOpen" title="Cấp tài khoản người thuê" size="md" @close="provisionOpen = false">
      <div class="space-y-4">
        <UiCombobox
          v-model="selectedTenant"
          label="Chọn khách thuê"
          placeholder="Chọn người thuê chưa có tài khoản"
          search-placeholder="Tìm theo tên, mã, số điện thoại hoặc CCCD"
          :options="availableTenants"
          :option-key="tenant => tenant.id"
          :option-label="tenant => `${tenant.fullName} · ${tenant.code} · ${tenant.phone}`"
          :loading="searching"
          remote-search
          required
          @search="queueTenantSearch"
        />

        <div v-if="selectedTenant" class="rounded-lg border border-ui-border bg-ui-surface p-3">
          <p class="text-sm font-medium text-ui-primary">{{ selectedTenant.fullName }}</p>
          <p class="text-xs text-ui-muted">{{ selectedTenant.code }}</p>
          <div v-if="selectedTenant.activeAssignment" class="mt-2 border-t border-ui-border pt-2">
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-xs text-ui-muted">
                Phòng {{ selectedTenant.activeAssignment.roomNumber }} · {{ selectedTenant.activeAssignment.buildingName }}
              </span>
              <span
                v-if="selectedTenant.activeAssignment.assignmentRole === 'roommate'"
                class="rounded-full bg-ui-accent/10 px-2 py-0.5 text-xs font-medium text-ui-accent"
              >
                Người ở cùng
              </span>
            </div>
            <p
              v-if="selectedTenant.activeAssignment.assignmentRole === 'roommate' && selectedTenant.activeAssignment.primaryTenantName"
              class="mt-1 text-xs text-ui-muted"
            >
              Người đứng hợp đồng: {{ selectedTenant.activeAssignment.primaryTenantName }}
            </p>
          </div>
        </div>

        <div>
          <label class="mb-1 block text-sm font-medium text-ui-primary">Email đăng nhập</label>
          <UiInput v-model="provisionEmail" type="email" placeholder="email@vidu.com" />
          <p class="mt-1 text-xs text-ui-muted">Mật khẩu tạm sẽ được tạo và hiển thị một lần sau khi cấp.</p>
        </div>
      </div>

      <template #footer>
        <UiButton class="min-h-11 sm:min-h-0" variant="secondary" @click="provisionOpen = false">Huỷ</UiButton>
        <UiButton
          class="min-h-11 sm:min-h-0"
          variant="primary"
          :loading="provisionBusy"
          :disabled="!selectedTenant || selectedTenant.accessLevel === 'basic' || provisionBusy"
          @click="handleProvision"
        >
          Cấp tài khoản
        </UiButton>
      </template>
    </UiModal>

    <!-- One-time credentials modal -->
    <UiModal :open="credentialsOpen" title="Thông tin đăng nhập" size="sm" @close="closeCredentials">
      <div v-if="credentials" class="space-y-3">
        <UiAlert severity="warning">
          Mật khẩu tạm chỉ hiển thị một lần. Hãy gửi cho khách thuê và yêu cầu đổi sau khi đăng nhập.
        </UiAlert>
        <div class="rounded-lg border border-ui-border">
          <div class="flex items-center justify-between gap-2 border-b border-ui-border px-3 py-2">
            <div class="min-w-0">
              <p class="text-xs text-ui-muted">Email</p>
              <p class="truncate text-sm text-ui-primary">{{ credentials.email }}</p>
            </div>
            <UiButton class="min-h-11 sm:min-h-0" variant="secondary" size="sm" @click="copyText(credentials.email)">Sao chép</UiButton>
          </div>
          <div class="flex items-center justify-between gap-2 px-3 py-2">
            <div class="min-w-0">
              <p class="text-xs text-ui-muted">Mật khẩu tạm</p>
              <p class="truncate font-mono text-sm text-ui-primary">{{ credentials.tempPassword }}</p>
            </div>
            <UiButton class="min-h-11 sm:min-h-0" variant="secondary" size="sm" @click="copyText(credentials.tempPassword)">Sao chép</UiButton>
          </div>
        </div>
      </div>
      <template #footer>
        <UiButton class="min-h-11 sm:min-h-0" variant="primary" @click="closeCredentials">Đã hiểu</UiButton>
      </template>
    </UiModal>

    <!-- Reset confirm -->
    <UiConfirmModal
      :open="resetTarget !== null"
      title="Đặt lại mật khẩu"
      :message="resetTarget ? `Tạo mật khẩu tạm mới cho ${resetTarget.tenantName}? Mật khẩu cũ sẽ ngừng hoạt động.` : ''"
      confirm-label="Đặt lại"
      :loading="resetBusy"
      @confirm="confirmReset"
      @cancel="resetTarget = null"
    />

    <!-- Revoke confirm -->
    <UiConfirmModal
      :open="revokeTarget !== null"
      title="Gỡ quyền truy cập"
      :message="revokeMessage"
      confirm-label="Gỡ quyền truy cập"
      :loading="revokeBusy"
      @confirm="confirmRevoke"
      @cancel="revokeTarget = null"
    />

    <UiConfirmModal
      :open="orphanTarget !== null"
      title="Xử lý tài khoản Auth mồ côi"
      :message="orphanTarget
        ? `Xử lý ${orphanTarget.email ?? 'tài khoản không có email'}? Hệ thống sẽ xoá Auth user nếu an toàn; nếu còn tham chiếu lịch sử, tài khoản sẽ được vô hiệu hoá.`
        : ''"
      confirm-label="Xử lý tài khoản"
      :loading="orphanBusy"
      @confirm="confirmReconcileOrphan"
      @cancel="orphanTarget = null"
    />
  </div>
</template>
