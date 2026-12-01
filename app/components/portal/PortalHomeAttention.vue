<script setup lang="ts">
const props = defineProps<{ openRequests: number; unread: number }>()

const visible = computed(() => props.openRequests > 0 || props.unread > 0)

const rowClass = 'flex min-h-11 items-center gap-3 rounded-lg py-2 text-portal-title transition-colors [@media(hover:hover)]:hover:text-portal-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-portal-accent motion-reduce:transition-none'
</script>

<template>
  <section v-if="visible" aria-labelledby="portal-attention-heading" class="space-y-3">
    <h2 id="portal-attention-heading" class="portal-type-heading text-portal-title">Cần chú ý</h2>
    <PortalCard>
      <ul class="divide-y divide-portal-border">
        <li v-if="openRequests > 0">
          <NuxtLink to="/portal/requests" :class="rowClass">
            <IconAlertCircle class="size-5 shrink-0 text-portal-accent" aria-hidden="true" />
            <span class="min-w-0 flex-1 portal-type-body font-semibold">{{ openRequests }} yêu cầu đang xử lý</span>
            <IconChevronRight class="size-4 shrink-0 text-portal-muted" aria-hidden="true" />
          </NuxtLink>
        </li>
        <li v-if="unread > 0">
          <NuxtLink to="/portal/notifications" :class="rowClass">
            <IconBell class="size-5 shrink-0 text-portal-accent" aria-hidden="true" />
            <span class="min-w-0 flex-1 portal-type-body font-semibold">{{ unread }} thông báo chưa đọc</span>
            <IconChevronRight class="size-4 shrink-0 text-portal-muted" aria-hidden="true" />
          </NuxtLink>
        </li>
      </ul>
    </PortalCard>
  </section>
</template>
