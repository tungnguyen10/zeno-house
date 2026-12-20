/** localStorage key prefixes holding unsaved form drafts, which can contain personal data. */
export const PRIVATE_LOCAL_STORAGE_PREFIXES = ['building-form:', 'contract-form:', 'room-form:', 'tenant-form:'] as const

export const AI_CONVERSATION_STORAGE_KEY = 'zeno-ai-conversation-id'
export const PRIVATE_SESSION_STORAGE_KEYS = [AI_CONVERSATION_STORAGE_KEY]

/** sessionStorage key remembering whose private state is on this tab. */
export const SESSION_OWNER_KEY = 'zeno.session-owner'

export interface ClientStores {
  local?: Storage
  session?: Storage
}

function resolveStores(stores?: ClientStores): { local: Storage | null, session: Storage | null } {
  let local: Storage | null = null
  let session: Storage | null = null
  try { local = stores?.local ?? (typeof localStorage === 'undefined' ? null : localStorage) }
  catch { /* storage unavailable */ }
  try { session = stores?.session ?? (typeof sessionStorage === 'undefined' ? null : sessionStorage) }
  catch { /* storage unavailable */ }
  return { local, session }
}

export function clearPrivateClientState(stores?: ClientStores): void {
  const { local, session } = resolveStores(stores)
  try {
    if (local) {
      const keys: string[] = []
      for (let i = 0; i < local.length; i++) {
        const key = local.key(i)
        if (key && PRIVATE_LOCAL_STORAGE_PREFIXES.some(prefix => key.startsWith(prefix))) keys.push(key)
      }
      for (const key of keys) local.removeItem(key)
    }
  }
  catch { /* ignore storage errors */ }
  try {
    if (session) {
      for (const key of [...PRIVATE_SESSION_STORAGE_KEYS, SESSION_OWNER_KEY]) session.removeItem(key)
    }
  }
  catch { /* ignore storage errors */ }
}

/** Returns true when a different user previously owned this tab's state, which was then cleared. */
export function claimSessionOwner(identity: string, stores?: ClientStores): boolean {
  const { session } = resolveStores(stores)
  let previous: string | null = null
  try { previous = session?.getItem(SESSION_OWNER_KEY) ?? null }
  catch { /* treat as no owner */ }
  const switched = previous !== null && previous !== identity
  if (switched) clearPrivateClientState(stores)
  try { session?.setItem(SESSION_OWNER_KEY, identity) }
  catch { /* ignore storage errors */ }
  return switched
}
