import { computed, getCurrentScope, onScopeDispose, toValue, watch, type MaybeRefOrGetter, type Ref } from 'vue'

interface PwaWorkState {
  sequence: number
  editors: Record<string, { dirty: boolean; busy: boolean }>
  operations: Record<string, true>
}

interface PwaWorkOptions {
  dirty?: MaybeRefOrGetter<boolean>
  busy?: MaybeRefOrGetter<boolean>
}

function useWorkState() {
  // Nuxt owns this per application/request. Only safety flags live here, never
  // field values, credentials, files or signed links.
  return useState<PwaWorkState>('pwa-work', () => ({ sequence: 0, editors: {}, operations: {} }))
}

export function usePwaWorkStatus() {
  const state = useWorkState()
  const dirty = computed(() => Object.values(state.value.editors).some(editor => editor.dirty))
  const busy = computed(() => Object.keys(state.value.operations).length > 0
    || Object.values(state.value.editors).some(editor => editor.busy))
  return { dirty, busy, blocked: computed(() => dirty.value || busy.value) }
}

/** Operation tokens outlive their editor and are released only by settlement. */
function registerOperation(state: Ref<PwaWorkState>) {
  const id = String(++state.value.sequence)
  state.value.operations[id] = true
  let finished = false
  return () => {
    if (finished) return
    finished = true
    Reflect.deleteProperty(state.value.operations, id)
  }
}

export function beginPwaOperation() {
  return registerOperation(useWorkState())
}

/** Register one editor's reactive state without allowing it to clear another. */
export function usePwaWorkGuard(options: PwaWorkOptions = {}) {
  const state = useWorkState()
  // Capture the app-owned state while setup context is available. Operation
  // callbacks may be invoked after awaits or after this scope has been disposed.
  const beginOperation = () => registerOperation(state)

  if (options.dirty !== undefined || options.busy !== undefined) {
    const id = String(++state.value.sequence)
    const stop = watch(
      () => [Boolean(toValue(options.dirty)), Boolean(toValue(options.busy))] as const,
      ([dirty, busy]) => { state.value.editors[id] = { dirty, busy } },
      { immediate: true, flush: 'sync' },
    )
    if (getCurrentScope()) onScopeDispose(() => {
      stop()
      Reflect.deleteProperty(state.value.editors, id)
    })
  }

  async function trackOperation<T>(operation: () => Promise<T>): Promise<T> {
    const finish = beginOperation()
    try { return await operation() }
    finally { finish() }
  }

  return { beginOperation, trackOperation }
}
