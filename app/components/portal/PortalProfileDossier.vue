<script setup lang="ts">
import type { TenantGender, TenantProfile } from '~/types/tenant-portal'

interface DossierRow {
  label: string
  value: string
}

const props = defineProps<{
  profile: TenantProfile
  roomNumber?: string | null
  buildingName?: string | null
}>()

const genderLabels: Record<TenantGender, string> = {
  male: 'Nam',
  female: 'Nữ',
  other: 'Khác',
}

const missing = 'Chưa cập nhật'

function displayValue(value: string | null | undefined): string {
  return value?.trim() || missing
}

function dateOf(value: string | null): string {
  if (!value) return missing
  const [year, month, day] = value.split('-')
  return year && month && day ? `${day}/${month}/${year}` : value
}

const initials = computed(() => {
  const words = props.profile.fullName.trim().split(/\s+/)
  if (words.length === 1) return words[0]?.[0]?.toUpperCase() ?? '?'
  return `${words[0]?.[0] ?? ''}${words.at(-1)?.[0] ?? ''}`.toUpperCase()
})

const personalRows = computed<DossierRow[]>(() => [
  {
    label: 'Giới tính',
    value: props.profile.gender ? genderLabels[props.profile.gender] : missing,
  },
  { label: 'Ngày sinh', value: dateOf(props.profile.dateOfBirth) },
  { label: 'Nghề nghiệp', value: displayValue(props.profile.occupation) },
])

const contactRows = computed<DossierRow[]>(() => [
  { label: 'Số điện thoại', value: props.profile.phone },
  { label: 'Email', value: displayValue(props.profile.email) },
  { label: 'Địa chỉ thường trú', value: displayValue(props.profile.permanentAddress) },
])

const identityRows = computed<DossierRow[]>(() => [
  { label: 'Số CCCD/CMND', value: displayValue(props.profile.idNumber) },
  { label: 'Ngày cấp', value: dateOf(props.profile.idIssuedDate) },
  { label: 'Nơi cấp', value: displayValue(props.profile.idIssuedPlace) },
])

const emergencyRows = computed<DossierRow[]>(() => [
  { label: 'Người liên hệ', value: displayValue(props.profile.emergencyContactName) },
  { label: 'Số điện thoại', value: displayValue(props.profile.emergencyContactPhone) },
])

const sections = computed(() => [
  { id: 'personal', title: 'Thông tin cá nhân', rows: personalRows.value },
  { id: 'contact', title: 'Liên hệ', rows: contactRows.value },
  { id: 'identity', title: 'Giấy tờ tùy thân', rows: identityRows.value },
  { id: 'emergency', title: 'Liên hệ khẩn cấp', rows: emergencyRows.value },
])
</script>

<template>
  <div class="space-y-5">
    <PortalCard :padded="false" class="overflow-hidden">
      <div class="flex items-center gap-3.5 p-4">
        <span
          class="flex size-14 shrink-0 items-center justify-center rounded-2xl border border-portal-accent/30 bg-portal-accent-soft text-lg font-semibold text-portal-accent"
          aria-hidden="true"
        >
          {{ initials }}
        </span>
        <div class="min-w-0 flex-1">
          <p class="break-words text-lg font-semibold leading-6 text-portal-title">
            {{ profile.fullName }}
          </p>
          <p class="mt-0.5 portal-type-caption tabular-nums text-portal-body">
            {{ profile.code }}
          </p>
        </div>
      </div>

      <div
        v-if="roomNumber"
        class="border-t border-portal-border px-4 py-3"
      >
        <p class="portal-type-caption text-portal-body">Đang ở</p>
        <p class="mt-0.5 truncate portal-type-body font-semibold text-portal-title">
          Phòng {{ roomNumber }}<span v-if="buildingName" class="font-normal text-portal-body"> · {{ buildingName }}</span>
        </p>
      </div>

      <NuxtLink
        to="/portal/profile/edit"
        class="flex min-h-14 items-center gap-3 border-t border-portal-border px-4 py-3 transition-colors [@media(hover:hover)]:hover:bg-portal-surface-muted active:bg-portal-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-portal-accent motion-reduce:transition-none"
      >
        <span class="min-w-0 flex-1 portal-type-body font-semibold text-portal-title">
          Sửa thông tin liên hệ
        </span>
        <IconChevronRight class="h-5 w-5 shrink-0 text-portal-muted" aria-hidden="true" />
      </NuxtLink>
    </PortalCard>

    <section
      v-for="section in sections"
      :key="section.id"
      data-profile-section
      :aria-labelledby="`profile-${section.id}-heading`"
      class="space-y-3"
    >
      <h2 :id="`profile-${section.id}-heading`" class="portal-type-heading px-1 text-portal-title">
        {{ section.title }}
      </h2>
      <p v-if="section.id === 'identity'" class="px-1 portal-type-caption text-portal-body">
        Thông tin định danh được ban quản lý đối chiếu trước khi cập nhật. Bạn có thể gửi yêu cầu nếu thông tin hoặc ảnh chưa đúng.
      </p>
      <PortalCard :padded="false">
        <dl class="divide-y divide-portal-border">
          <div
            v-for="row in section.rows"
            :key="row.label"
            class="flex items-start justify-between gap-4 px-4 py-3"
          >
            <dt class="shrink-0 portal-type-body text-portal-body">
              {{ row.label }}
            </dt>
            <dd
              class="min-w-0 whitespace-pre-line break-words text-right portal-type-body font-medium"
              :class="row.value === missing ? 'text-portal-muted' : 'text-portal-title'"
            >
              {{ row.value }}
            </dd>
          </div>
        </dl>
        <div v-if="section.id === 'identity'" class="border-t border-portal-border px-4 py-4">
          <slot name="identity-images" />
          <NuxtLink
            to="/portal/requests?intent=profile-correction"
            class="inline-flex min-h-11 items-center gap-1 rounded-lg px-1 portal-type-label text-portal-title underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-portal-accent"
            :class="$slots['identity-images'] ? 'mt-3' : ''"
          >
            Yêu cầu chỉnh sửa
            <IconChevronRight class="h-4 w-4 shrink-0" aria-hidden="true" />
          </NuxtLink>
        </div>
      </PortalCard>
    </section>
  </div>
</template>
