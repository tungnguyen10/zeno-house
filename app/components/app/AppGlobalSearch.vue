<script setup lang="ts">
import { useEventListener } from '@vueuse/core'

const { term, status, result, flatItems, reset } = useGlobalSearch()

const open = ref(false)
const activeIndex = ref(-1)

// Flat option index of each group's first item, so ids match keyboard navigation.
const indexedGroups = computed(() => {
  let offset = 0
  return (result.value?.groups ?? []).map((group) => {
    const start = offset
    offset += group.items.length
    return { ...group, start }
  })
})

const showIdleHint = computed(() => status.value === 'idle')
const showEmpty = computed(() => status.value === 'ready' && indexedGroups.value.length === 0)
const showPartial = computed(() => status.value === 'ready' && result.value?.partial === true)
// List `q` filters are accent-sensitive, so an unaccented letters-only term (e.g. "nguyen") would
// open an empty list. Offer "Xem tất cả" only for terms the lists can match: accented or code-like.
const listCanMatchTerm = computed(() => {
  const value = term.value.trim()
  return /[^\p{ASCII}]/u.test(value) || /[^a-z\s]/i.test(value)
})
const moreGroups = computed(() =>
  listCanMatchTerm.value ? indexedGroups.value.filter(group => group.hasMore && group.moreHref) : [],
)
const showOptions = computed(() => status.value !== 'error' && indexedGroups.value.length > 0)

watch(result, () => {
  activeIndex.value = -1
})

watch(activeIndex, (index) => {
  if (index < 0) return
  document.getElementById(`global-search-option-${index}`)?.scrollIntoView?.({ block: 'nearest' })
})

useEventListener(window, 'keydown', (event: KeyboardEvent) => {
  if (event.isComposing) return
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    open.value = true
  }
})

function close() {
  open.value = false
  activeIndex.value = -1
  reset()
}

function onKeydown(event: KeyboardEvent) {
  if (event.isComposing) return
  const count = flatItems.value.length
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    if (count === 0) return
    const step = event.key === 'ArrowDown' ? 1 : -1
    activeIndex.value = activeIndex.value < 0
      ? (step === 1 ? 0 : count - 1)
      : (activeIndex.value + step + count) % count
    return
  }
  if (event.key === 'Enter') {
    const item = flatItems.value[activeIndex.value]
    if (!item) return
    event.preventDefault()
    close()
    void navigateTo(item.href)
  }
}
</script>

<template>
  <UiButton
    variant="ghost"
    icon-only
    data-test="global-search-trigger"
    class="min-h-11 min-w-11 lg:min-h-9 lg:min-w-9"
    aria-label="Tìm kiếm (Ctrl K)"
    title="Tìm kiếm (Ctrl K)"
    @click="open = true"
  >
    <IconSearch class="h-5 w-5" aria-hidden="true" />
  </UiButton>

  <UiModal :open="open" title="Tìm kiếm" size="lg" mobile-fullscreen @close="close">
    <div class="flex min-h-0 flex-1 flex-col gap-3 p-4 sm:p-5">
      <div class="relative">
        <IconSearch
          class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ui-muted"
          aria-hidden="true"
        />
        <input
          v-model="term"
          type="search"
          role="combobox"
          data-autofocus
          aria-autocomplete="list"
          aria-controls="global-search-listbox"
          aria-label="Tìm kiếm"
          autocomplete="off"
          class="block w-full rounded-md border border-ui-border-strong bg-ui-surface py-2 pl-9 pr-9 text-base text-ui-primary placeholder-ui-muted focus:border-ui-accent/70 focus:outline-none focus:ring-2 focus:ring-ui-accent/30 sm:text-sm"
          placeholder="Tìm tòa nhà, phòng, khách thuê, hợp đồng, hóa đơn"
          :aria-expanded="flatItems.length > 0"
          :aria-activedescendant="activeIndex >= 0 ? `global-search-option-${activeIndex}` : undefined"
          @keydown="onKeydown"
        >
      </div>

      <div class="min-h-0 flex-1 overflow-y-auto">
        <div aria-live="polite">
          <p v-if="showIdleHint" class="px-1 py-6 text-center text-sm text-ui-muted">
            Gõ ít nhất 2 ký tự, có dấu hoặc không dấu
          </p>
          <p v-else-if="status === 'loading' && !showOptions" class="px-1 py-6 text-center text-sm text-ui-muted">
            Đang tìm…
          </p>
          <p v-else-if="status === 'error'" class="px-1 py-6 text-center text-sm text-ui-muted">
            Không tìm được. Thử lại sau.
          </p>
          <p v-else-if="showEmpty" class="px-1 py-6 text-center text-sm text-ui-muted">
            Không có kết quả. Thử từ khóa khác hoặc mã đầy đủ.
          </p>
          <p v-if="showPartial" class="px-1 pb-2 text-xs text-ui-muted">
            Một số nhóm chưa tải được.
          </p>
        </div>

        <ul v-if="showOptions" id="global-search-listbox" role="listbox" aria-label="Kết quả tìm kiếm" class="space-y-3">
          <template v-for="group in indexedGroups" :key="group.type">
            <li role="presentation">
              <div class="flex items-center gap-2 px-1 pb-1 text-xs font-semibold uppercase tracking-wide text-ui-muted">
                <IconBuilding v-if="group.type === 'building'" class="h-4 w-4" aria-hidden="true" />
                <IconDoor v-else-if="group.type === 'room'" class="h-4 w-4" aria-hidden="true" />
                <IconUser v-else-if="group.type === 'tenant'" class="h-4 w-4" aria-hidden="true" />
                <IconDocumentText v-else-if="group.type === 'contract'" class="h-4 w-4" aria-hidden="true" />
                <IconReceipt v-else class="h-4 w-4" aria-hidden="true" />
                <span>{{ group.label }}</span>
              </div>
              <ul role="presentation">
                <li v-for="(item, offset) in group.items" :key="item.id" role="presentation">
                  <NuxtLink
                    :id="`global-search-option-${group.start + offset}`"
                    :to="item.href"
                    role="option"
                    :aria-selected="group.start + offset === activeIndex"
                    class="flex min-h-11 flex-col justify-center rounded-md px-3 py-1.5 text-ui-primary hover:bg-ui-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ui-accent/40"
                    :class="group.start + offset === activeIndex ? 'bg-ui-hover' : ''"
                    @click="close"
                  >
                    <span class="truncate text-sm font-medium">{{ item.title }}</span>
                    <span v-if="item.subtitle" class="truncate text-xs text-ui-muted">{{ item.subtitle }}</span>
                  </NuxtLink>
                </li>
              </ul>
            </li>
          </template>
        </ul>

        <nav v-if="showOptions && moreGroups.length" aria-label="Xem tất cả kết quả" class="mt-2 flex flex-wrap gap-x-2">
          <NuxtLink
            v-for="group in moreGroups"
            :key="group.type"
            :to="group.moreHref!"
            class="flex min-h-11 items-center rounded-md px-3 text-sm font-medium text-ui-accent hover:bg-ui-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ui-accent/40"
            @click="close"
          >
            Xem tất cả {{ group.label.toLowerCase() }}
          </NuxtLink>
        </nav>
      </div>
    </div>
  </UiModal>
</template>
