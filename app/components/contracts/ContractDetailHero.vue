<script setup lang="ts">
import { onClickOutside, onKeyStroke } from '@vueuse/core'
import clsx from 'clsx'
import type { ContractWithDetails } from '~/types/contracts'
import { depositReconciliationPath } from '~/utils/routes/context'
import { contractPath } from '~/utils/routes/operational'
import { formatCurrency } from '~/utils/format/currency'

const props = defineProps<{
  contract: ContractWithDetails
  depositHeld?: number
  depositAgreed?: number
  depositReceived?: number
  canManage?: boolean
}>()

const emit = defineEmits<{
  edit: []
  renew: []
  terminate: []
  delete: []
}>()

function monthDiff(start: string, end = new Date()) {
  const from = new Date(start)
  return Math.max(0, (end.getFullYear() - from.getFullYear()) * 12 + end.getMonth() - from.getMonth() + 1)
}

const monthsElapsed = computed(() => monthDiff(props.contract.startDate))
const depositShortfallHint = computed(() =>
  props.depositAgreed != null && props.depositReceived != null && props.depositReceived < props.depositAgreed
    ? `Đã nhận ${formatCurrency(props.depositReceived)} / ${formatCurrency(props.depositAgreed)} theo hợp đồng`
    : null,
)

const canRenew = computed(() => props.contract.status === 'active')
const canTerminate = computed(() => props.contract.status === 'active')

const menuOpen = ref(false)
const menuRef = ref<HTMLElement | null>(null)
const triggerRef = ref<HTMLElement | null>(null)

function toggleMenu() {
  menuOpen.value = !menuOpen.value
}
function closeMenu() {
  menuOpen.value = false
}
function emitAction(name: 'edit' | 'renew' | 'terminate' | 'delete') {
  closeMenu()
  if (name === 'edit') emit('edit')
  else if (name === 'renew') emit('renew')
  else if (name === 'terminate') emit('terminate')
  else emit('delete')
}

onClickOutside(menuRef, closeMenu, { ignore: [triggerRef] })
onKeyStroke('Escape', () => {
  if (menuOpen.value) closeMenu()
})
</script>

<template>
  <UiSurfacePanel as="section">
    <div class="flex items-start justify-between gap-3">
      <div class="min-w-0">
        <div class="flex flex-wrap items-center gap-2">
          <h1 class="truncate text-xl font-semibold text-ui-primary">{{ contract.contractCode }}</h1>
          <UiStatusBadge :status="contract.status" />
        </div>
        <div v-if="contract.previousContract || (contract.status === 'renewed' && contract.successorContract)" class="mt-2 flex flex-col items-start gap-1 text-sm">
          <NuxtLink v-if="contract.status === 'renewed' && contract.successorContract" :to="contractPath(contract.successorContract)" class="max-w-full break-words rounded-sm text-ui-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ui-accent/40">Đã gia hạn sang HĐ {{ contract.successorContract.code }}</NuxtLink>
          <NuxtLink v-if="contract.previousContract" :to="contractPath(contract.previousContract)" class="max-w-full break-words rounded-sm text-ui-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ui-accent/40">Gia hạn từ HĐ {{ contract.previousContract.code }}</NuxtLink>
        </div>
        <div class="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-ui-muted">
          <span>{{ contract.room.buildingName }}</span>
          <span aria-hidden="true">/</span>
          <NuxtLink :to="`/dashboard/rooms/${contract.room.code}`" class="text-ui-accent hover:underline">
            Phòng {{ contract.room.roomNumber }}
          </NuxtLink>
          <span aria-hidden="true">/</span>
          <NuxtLink :to="`/dashboard/tenants/${contract.tenant.code}`" class="text-ui-accent hover:underline">
            {{ contract.tenant.fullName }}
          </NuxtLink>
        </div>
      </div>

      <div v-if="canManage" class="relative shrink-0">
        <UiButton
          ref="triggerRef"
          unstyled
          data-test="hero-actions-trigger"
          class="inline-flex items-center gap-1.5 rounded-md border border-ui-border bg-ui-surface px-3 py-1.5 text-xs font-medium text-ui-primary transition-colors hover:bg-ui-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ui-border-strong"
          :aria-expanded="menuOpen"
          aria-haspopup="menu"
          @click="toggleMenu"
        >
          <span>Quản trị</span>
          <IconChevronDown
            :class="clsx('h-3 w-3 transition-transform duration-150', menuOpen && 'rotate-180')"
            aria-hidden="true"
          />
        </UiButton>

        <Transition
          enter-active-class="transition duration-150 ease-out"
          enter-from-class="opacity-0 -translate-y-1 scale-95"
          enter-to-class="opacity-100 translate-y-0 scale-100"
          leave-active-class="transition duration-100 ease-in"
          leave-from-class="opacity-100 translate-y-0 scale-100"
          leave-to-class="opacity-0 -translate-y-1 scale-95"
        >
          <div
            v-if="menuOpen"
            ref="menuRef"
            role="menu"
            data-test="hero-actions-menu"
            class="absolute right-0 z-30 mt-2 w-52 origin-top-right overflow-hidden rounded-lg border border-ui-border bg-ui-chrome shadow-xl shadow-ui-shadow/40"
          >
            <UiButton
              unstyled
              role="menuitem"
              class="flex w-full items-center gap-2 px-3 py-2 text-sm text-ui-primary transition-colors hover:bg-ui-hover focus-visible:bg-ui-hover focus-visible:outline-none"
              @click="emitAction('edit')"
            >
              Chỉnh sửa
            </UiButton>
            <UiButton
              v-if="canRenew"
              unstyled
              role="menuitem"
              class="flex w-full items-center gap-2 px-3 py-2 text-sm text-ui-primary transition-colors hover:bg-ui-hover focus-visible:bg-ui-hover focus-visible:outline-none"
              @click="emitAction('renew')"
            >
              Gia hạn
            </UiButton>
            <UiButton
              v-if="canTerminate"
              unstyled
              role="menuitem"
              class="flex w-full items-center gap-2 px-3 py-2 text-sm text-ui-primary transition-colors hover:bg-ui-hover focus-visible:bg-ui-hover focus-visible:outline-none"
              @click="emitAction('terminate')"
            >
              Kết thúc sớm
            </UiButton>
            <template v-if="canManage">
              <div class="h-px bg-ui-border" aria-hidden="true" />
              <UiButton
                unstyled
                role="menuitem"
                class="flex w-full items-center gap-2 px-3 py-2 text-sm text-status-danger transition-colors hover:bg-status-danger/10 focus-visible:bg-status-danger/10 focus-visible:outline-none"
                @click="emitAction('delete')"
              >
                Xoá hợp đồng
              </UiButton>
            </template>
          </div>
        </Transition>
      </div>
    </div>

    <dl class="mt-4 grid grid-cols-2 divide-x divide-ui-border overflow-hidden rounded-lg border border-ui-border bg-ui-deep/30 sm:grid-cols-4">
      <!-- Hidden below sm: tenant/room already shown in the header line above; repeating them burns mobile vertical space. -->
      <div class="hidden px-4 py-2.5 sm:block">
        <dt class="text-xs text-ui-muted">Khách thuê</dt>
        <dd class="mt-0.5 truncate text-sm font-medium text-ui-primary">
          <NuxtLink :to="`/dashboard/tenants/${contract.tenant.code}`" class="hover:text-ui-accent">{{ contract.tenant.fullName }}</NuxtLink>
        </dd>
      </div>
      <div class="hidden px-4 py-2.5 sm:block">
        <dt class="text-xs text-ui-muted">Phòng</dt>
        <dd class="mt-0.5 truncate text-sm font-medium text-ui-primary">
          <NuxtLink :to="`/dashboard/rooms/${contract.room.code}`" class="hover:text-ui-accent">
            {{ contract.room.buildingName }} - {{ contract.room.roomNumber }}
          </NuxtLink>
        </dd>
      </div>
      <div class="px-4 py-2.5">
        <dt class="text-xs text-ui-muted">Đã đi qua</dt>
        <dd class="mt-0.5 text-base font-semibold text-ui-primary">{{ monthsElapsed }} tháng</dd>
      </div>
      <div class="px-4 py-2.5">
        <dt class="text-xs text-ui-muted">Cọc đang giữ</dt>
        <dd class="mt-0.5 text-sm font-semibold text-ui-primary">
          {{ depositHeld == null ? '—' : formatCurrency(depositHeld) }}
        </dd>
        <p v-if="depositShortfallHint" class="mt-0.5 text-xs text-ui-muted" data-test="deposit-shortfall-hint">
          <NuxtLink v-if="canManage" :to="depositReconciliationPath({ buildingId: contract.buildingId })" class="rounded-sm text-ui-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ui-accent/40">{{ depositShortfallHint }}</NuxtLink>
          <span v-else>{{ depositShortfallHint }}</span>
        </p>
      </div>
    </dl>
  </UiSurfacePanel>
</template>
