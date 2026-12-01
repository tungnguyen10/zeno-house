<script setup lang="ts">
import { PORTAL_CONTRACT_STATUS_STYLES } from '~/utils/constants/portal-status'
import { formatCurrencyNumber } from '~/utils/format/currency'
import { formatFileSize } from '~/utils/format/file-size'
import { formatViDate } from '~/utils/format/time'
import { contractEndNotice } from '~/utils/tenant-portal/contract-end'

definePageMeta({
  layout: 'tenant',
  // Tab roots switch instantly: the most frequent navigation should never wait on motion.
  pageTransition: false,
})

const { setChrome } = usePortalChrome()
setChrome({ title: 'Nơi ở', back: null })

const { contract, contractAmendments, status, error, refresh } = usePortalContract()
const endNotice = computed(() => contract.value?.status === 'active' ? contractEndNotice(contract.value.endDate) : null)
const officialDocs = usePortalContractDocuments()
const { members } = usePortalRoomMembers()

async function pullRefresh() {
  await refresh()
  return !error.value
}
</script>

<template>
  <PortalPullToRefresh :on-refresh="pullRefresh">
    <div class="mx-auto w-full max-w-2xl space-y-5 px-4 py-5 lg:px-8 lg:py-8">
      <template v-if="status === 'pending' && !contract">
        <p class="sr-only" role="status">Đang tải thông tin phòng…</p>
        <PortalSkeleton variant="statement" />
        <PortalSkeleton variant="card" class="h-40" />
      </template>

      <PortalEmptyState
        v-else-if="error"
        tone="error"
        title="Không tải được thông tin phòng"
        action-label="Thử lại"
        @action="refresh"
      />

      <PortalEmptyState
        v-else-if="!contract"
        title="Chưa có hợp đồng"
        description="Bạn chưa có hợp đồng thuê đang hoạt động."
      >
        <template #icon>
          <IconDoor class="h-6 w-6" aria-hidden="true" />
        </template>
      </PortalEmptyState>

      <template v-else>
        <section aria-labelledby="portal-room-info-heading" class="space-y-3">
          <h2 id="portal-room-info-heading" class="portal-type-heading px-1 text-portal-title">Thông tin phòng</h2>
          <PortalCard>
            <h3 class="portal-type-heading text-portal-title">Phòng {{ contract.roomNumber }}</h3>
            <p class="portal-type-body truncate text-portal-body">{{ contract.buildingName }}</p>
            <div class="mt-3 flex items-center gap-2">
              <span
                class="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold"
                :class="PORTAL_CONTRACT_STATUS_STYLES[contract.status].className"
              >
                {{ PORTAL_CONTRACT_STATUS_STYLES[contract.status].label }}
              </span>
              <span class="portal-type-caption text-portal-body">{{ contract.contractCode }}</span>
            </div>
          </PortalCard>
        </section>

        <section aria-labelledby="portal-room-role-heading" class="space-y-3">
          <h2 id="portal-room-role-heading" class="portal-type-heading px-1 text-portal-title">Vai trò</h2>
          <PortalCard>
            <template v-if="contract.assignmentRole === 'roommate'">
              <p class="portal-type-label text-portal-title">Người ở cùng</p>
              <p v-if="contract.primaryTenantName" class="portal-type-body mt-1 text-portal-body">
                Người đứng hợp đồng: <span class="font-semibold text-portal-title">{{ contract.primaryTenantName }}</span>
              </p>
            </template>
            <template v-else>
              <p class="portal-type-label text-portal-title">Người đứng hợp đồng</p>
              <p class="portal-type-body mt-1 text-portal-body">Bạn là người đứng tên hợp đồng thuê phòng này.</p>
            </template>
          </PortalCard>

          <PortalCard v-if="members.length" :padded="false" data-room-members>
            <div class="flex items-baseline justify-between gap-3 px-4 pb-2 pt-4">
              <h3 class="portal-type-heading text-portal-title">Thành viên ở phòng</h3>
              <span class="portal-type-caption text-portal-body">{{ members.length }} người</span>
            </div>
            <ul class="divide-y divide-portal-border">
              <li v-for="member in members" :key="member.id" class="px-4 py-3">
                <p class="portal-type-label truncate text-portal-title">
                  {{ member.fullName }}<span v-if="member.isSelf" class="font-normal text-portal-body"> (Bạn)</span>
                </p>
                <p class="portal-type-caption mt-0.5 text-portal-body">{{ member.role === 'primary' ? 'Người đứng hợp đồng' : 'Người ở cùng' }} · ở từ {{ formatViDate(member.moveInDate) }}</p>
              </li>
            </ul>
          </PortalCard>
        </section>

        <section aria-labelledby="portal-room-terms-heading" class="space-y-3">
          <h2 id="portal-room-terms-heading" class="portal-type-heading px-1 text-portal-title">Hợp đồng đang hiệu lực</h2>
          <PortalCard :padded="false">
            <dl class="divide-y divide-portal-border">
              <div class="flex items-center justify-between gap-4 px-4 py-3">
                <dt class="portal-type-body text-portal-body">Tiền thuê hàng tháng</dt>
                <dd class="portal-money shrink-0 text-sm font-semibold text-portal-title">
                  {{ formatCurrencyNumber(contract.monthlyRent) }}<span class="portal-money-unit">₫</span>
                </dd>
              </div>
              <div class="flex items-center justify-between gap-4 px-4 py-3">
                <dt class="portal-type-body text-portal-body">Tiền cọc</dt>
                <dd class="portal-money shrink-0 text-sm font-semibold text-portal-title">
                  {{ formatCurrencyNumber(contract.deposit) }}<span class="portal-money-unit">₫</span>
                </dd>
              </div>
              <div class="flex items-center justify-between gap-4 px-4 py-3">
                <dt class="portal-type-body text-portal-body">Ngày bắt đầu</dt>
                <dd class="portal-type-body text-right font-medium text-portal-title">{{ formatViDate(contract.startDate) }}</dd>
              </div>
              <div class="flex items-center justify-between gap-4 px-4 py-3">
                <dt class="portal-type-body text-portal-body">Ngày kết thúc</dt>
                <dd class="portal-type-body text-right font-medium text-portal-title">
                  {{ formatViDate(contract.endDate) }}
                  <span v-if="endNotice" data-contract-end-notice class="block portal-type-caption font-semibold text-portal-warning-ink">{{ endNotice.label }}</span>
                </dd>
              </div>
              <div class="flex items-center justify-between gap-4 px-4 py-3">
                <dt class="portal-type-body text-portal-body">Ngày thanh toán</dt>
                <dd class="portal-type-body text-right font-medium text-portal-title">
                  {{ contract.paymentDueDay ? `Ngày ${contract.paymentDueDay} hằng tháng` : 'Chưa thỏa thuận' }}
                  <span v-if="contract.paymentDueDaySource === 'building'" class="block portal-type-caption text-portal-body">Theo tòa nhà</span>
                </dd>
              </div>
              <div class="flex items-center justify-between gap-4 px-4 py-3">
                <dt class="portal-type-body text-portal-body">Số người ở</dt>
                <dd class="portal-type-body text-right font-medium text-portal-title">
                  {{ contract.occupantCount }} người
                </dd>
              </div>
            </dl>
          </PortalCard>

          <PortalCard
            v-if="contract.discountAmount !== 0 || contract.surchargeAmount !== 0"
            :padded="false"
          >
            <div class="px-4 pb-2 pt-4">
              <h3 class="portal-type-heading text-portal-title">Điều chỉnh hợp đồng</h3>
            </div>
            <dl class="divide-y divide-portal-border">
              <div v-if="contract.discountAmount !== 0" class="flex items-center justify-between gap-4 px-4 py-3">
                <dt class="portal-type-body text-portal-body">Giảm giá</dt>
                <dd class="portal-money shrink-0 text-sm font-semibold text-portal-title">
                  {{ formatCurrencyNumber(contract.discountAmount) }}<span class="portal-money-unit">₫</span>
                </dd>
              </div>
              <div v-if="contract.surchargeAmount !== 0" class="flex items-center justify-between gap-4 px-4 py-3">
                <dt class="portal-type-body text-portal-body">Phụ thu</dt>
                <dd class="portal-money shrink-0 text-sm font-semibold text-portal-title">
                  {{ formatCurrencyNumber(contract.surchargeAmount) }}<span class="portal-money-unit">₫</span>
                </dd>
              </div>
            </dl>
          </PortalCard>
        </section>

        <section v-if="contract.assignmentRole === 'primary'" aria-labelledby="portal-official-contract-heading" class="space-y-3">
          <h2 id="portal-official-contract-heading" class="portal-type-heading px-1 text-portal-title">Hợp đồng và phụ lục</h2>
          <div data-contract-documents class="space-y-3">
            <div v-if="officialDocs.status.value === 'pending'" role="status" aria-label="Đang tải tài liệu hợp đồng">
              <PortalSkeleton variant="card" />
            </div>
            <PortalEmptyState v-else-if="officialDocs.error.value" tone="error" title="Không tải được tài liệu hợp đồng" action-label="Thử lại" @action="officialDocs.refresh" />
            <PortalCard v-else-if="officialDocs.documents.value.length === 0">
              <p class="portal-type-body text-portal-body">Chưa có bản hợp đồng được phát hành. Quản lý sẽ cung cấp tại đây sau khi hoàn tất.</p>
            </PortalCard>
            <PortalCard v-else :padded="false">
              <ul class="divide-y divide-portal-border">
                <li v-for="document in officialDocs.documents.value" :key="document.id" class="space-y-2 px-4 py-3 sm:flex sm:items-center sm:justify-between sm:gap-3 sm:space-y-0">
                  <div class="min-w-0">
                    <p class="portal-type-label text-portal-title">{{ document.type === 'appendix' ? 'Phụ lục' : 'Hợp đồng thuê' }} · Bản {{ document.versionNo }}</p>
                    <p data-document-meta class="portal-type-caption mt-1 text-portal-body">
                      {{ document.status === 'signed' ? 'Đã ký' : 'Đã phát hành' }}<template v-if="document.signedDate || document.issuedAt"> · {{ formatViDate(document.signedDate || document.issuedAt) }}</template> · DOCX<template v-if="document.sizeBytes"> · {{ formatFileSize(document.sizeBytes) }}</template>
                    </p>
                  </div>
                  <PortalButton class="w-full sm:w-auto" variant="secondary" size="sm" :loading="officialDocs.downloading.value === document.id" :disabled="Boolean(officialDocs.downloading.value && officialDocs.downloading.value !== document.id)" @click="officialDocs.download(document.id)">{{ document.type === 'appendix' ? 'Tải phụ lục' : 'Tải hợp đồng' }}</PortalButton>
                </li>
              </ul>
            </PortalCard>
            <p v-if="officialDocs.downloadError.value" role="alert" class="portal-type-body text-portal-danger-ink">{{ officialDocs.downloadError.value }}</p>
          </div>
          <PortalContractAmendments
            v-if="contract.assignmentRole === 'primary' && contractAmendments.length"
            :amendments="contractAmendments"
          />
        </section>

        <section v-if="contract.managementContact" aria-labelledby="portal-room-contact-heading" class="space-y-3">
          <h2 id="portal-room-contact-heading" class="portal-type-heading px-1 text-portal-title">Liên hệ ban quản lý</h2>
          <PortalCard class="py-2">
            <PortalManagementContact :contact="contract.managementContact" />
          </PortalCard>
        </section>
      </template>
    </div>
  </PortalPullToRefresh>
</template>
