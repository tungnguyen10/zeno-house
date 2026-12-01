<script setup lang="ts">
import type { TenantManagementContact } from '~/types/tenant-portal'

const props = defineProps<{ contact: TenantManagementContact | null }>()

const hasContact = computed(() => Boolean(props.contact?.phone || props.contact?.zalo))

// 0901234567 → 0901 234 567, the grouping Vietnamese readers expect.
function displayPhone(phone: string): string {
  return phone.replace(/^(\d{4})(\d{3})(\d{3})$/, '$1 $2 $3')
}
</script>

<template>
  <ul v-if="hasContact" class="divide-y divide-portal-border" aria-label="Liên hệ ban quản lý">
    <li v-if="contact?.phone">
      <a
        :href="`tel:${contact.phone}`"
        class="flex min-h-11 items-center gap-3 rounded-lg py-2 text-portal-title transition-colors [@media(hover:hover)]:hover:text-portal-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-portal-accent motion-reduce:transition-none"
      >
        <IconPhone class="size-5 shrink-0 text-portal-accent" aria-hidden="true" />
        <span class="min-w-0 flex-1 portal-type-body font-semibold">Gọi ban quản lý</span>
        <span class="portal-money portal-type-body shrink-0 text-portal-body" translate="no">{{ displayPhone(contact.phone) }}</span>
      </a>
    </li>
    <li v-if="contact?.zalo">
      <a
        :href="`https://zalo.me/${contact.zalo}`"
        target="_blank"
        rel="noopener noreferrer"
        class="flex min-h-11 items-center gap-3 rounded-lg py-2 text-portal-title transition-colors [@media(hover:hover)]:hover:text-portal-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-portal-accent motion-reduce:transition-none"
      >
        <IconZalo class="size-5 shrink-0 text-portal-accent" aria-hidden="true" />
        <span class="min-w-0 flex-1 portal-type-body font-semibold">Nhắn Zalo</span>
        <span class="portal-money portal-type-body shrink-0 text-portal-body" translate="no">{{ displayPhone(contact.zalo) }}</span>
      </a>
    </li>
  </ul>
</template>
