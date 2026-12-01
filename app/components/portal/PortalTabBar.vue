<script setup lang="ts">
import { PORTAL_NAV_ITEMS, type PortalNavItem, isPortalNavActive } from '~/utils/constants/portal-nav'

const tabs = PORTAL_NAV_ITEMS

const tabIconComponents: Record<string, string> = {
  home: 'IconPortalTabHomeDark',
  invoices: 'IconPortalTabInvoicesDark',
  room: 'IconPortalTabRoomDark',
  requests: 'IconPortalTabRequestsDark',
  account: 'IconPortalTabAccountDark',
}

const route = useRoute()

function isActive(tab: PortalNavItem): boolean {
  return isPortalNavActive(tab, route.path)
}

const activeIndex = computed(() => tabs.findIndex(tab => isActive(tab)))
// One indicator slides between equal-width slots instead of five fading copies.
const indicatorStyle = computed(() => ({
  width: `calc((100% - 1rem) / ${tabs.length})`,
  transform: `translateX(${Math.max(0, activeIndex.value) * 100}%)`,
}))
</script>

<template>
  <nav
    class="portal-safe-bottom portal-safe-x z-30 shrink-0 border-t border-portal-border bg-portal-surface lg:hidden"
    aria-label="Điều hướng chính"
  >
    <ul class="relative flex items-stretch justify-around px-2 pb-1 pt-1.5">
      <li
        data-tab-indicator
        aria-hidden="true"
        class="pointer-events-none absolute left-2 top-0 flex justify-center transition-[transform,opacity] duration-300 [transition-timing-function:var(--portal-ease-out)] motion-reduce:transition-none"
        :class="activeIndex === -1 ? 'opacity-0' : 'opacity-100'"
        :style="indicatorStyle"
      >
        <span class="h-0.5 w-7 rounded-full bg-portal-accent" />
      </li>
      <li v-for="tab in tabs" :key="tab.key" class="flex min-w-0 flex-1 justify-center">
        <NuxtLink
          :to="tab.to"
          class="relative flex min-h-[52px] w-full max-w-[72px] flex-col items-center justify-center gap-1 rounded-xl px-1 text-[11px] leading-none tracking-[0.01em] transition-colors duration-200 [@media(hover:hover)]:hover:bg-portal-accent-soft active:bg-portal-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-portal-accent motion-reduce:transition-none"
          :class="isActive(tab) ? 'font-semibold text-portal-accent' : 'font-medium text-portal-muted'"
          :aria-current="isActive(tab) ? 'page' : undefined"
        >
          <component
            :is="tabIconComponents[tab.key]"
            class="size-[22px] shrink-0 transition-colors duration-200 motion-reduce:transition-none"
            :class="isActive(tab) ? 'portal-tab-pop text-portal-accent' : 'text-portal-muted'"
            aria-hidden="true"
          />
          <span class="whitespace-nowrap">{{ tab.label }}</span>
        </NuxtLink>
      </li>
    </ul>
  </nav>
</template>
