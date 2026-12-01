import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { isPortalTextEntry, portalRouteHasBack } from '~/utils/tenant-portal/chrome'

/**
 * The mobile tab bar steps aside on pushed screens (they have a header back) and,
 * on touch devices, while the on-screen keyboard is up for a text field.
 */
export function usePortalTabBarVisibility() {
  const route = useRoute()
  const coarsePointer = ref(false)
  const textEntryFocused = ref(false)

  function onFocusIn(event: FocusEvent) {
    textEntryFocused.value = isPortalTextEntry(event.target)
  }

  function onFocusOut(event: FocusEvent) {
    textEntryFocused.value = isPortalTextEntry(event.relatedTarget)
  }

  onMounted(() => {
    coarsePointer.value = window.matchMedia?.('(pointer: coarse)').matches ?? false
    textEntryFocused.value = isPortalTextEntry(document.activeElement)
    document.addEventListener('focusin', onFocusIn)
    document.addEventListener('focusout', onFocusOut)
  })

  onBeforeUnmount(() => {
    document.removeEventListener('focusin', onFocusIn)
    document.removeEventListener('focusout', onFocusOut)
  })

  const hidden = computed(() => (
    portalRouteHasBack(route.path, route.query)
    || (coarsePointer.value && textEntryFocused.value)
  ))

  return { hidden }
}
