/** localStorage key prefixes holding unsaved form drafts, which can contain personal data. */
export const PRIVATE_LOCAL_STORAGE_PREFIXES = ['building-form:', 'contract-form:', 'room-form:', 'tenant-form:'] as const

export const AI_CONVERSATION_STORAGE_KEY = 'zeno-ai-conversation-id'
export const PRIVATE_SESSION_STORAGE_KEYS = [AI_CONVERSATION_STORAGE_KEY]

/** localStorage key remembering whose private state is on this device (same scope as the drafts). */
export const SESSION_OWNER_KEY = 'zeno.session-owner'
/** sessionStorage key remembering whose private state is on this tab (the AI conversation id is per tab). */
export const TAB_OWNER_KEY = 'zeno.tab-owner'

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
      for (const key of [...keys, SESSION_OWNER_KEY]) local.removeItem(key)
    }
  }
  catch { /* ignore storage errors */ }
  try {
    if (session) {
      for (const key of [...PRIVATE_SESSION_STORAGE_KEYS, TAB_OWNER_KEY]) session.removeItem(key)
    }
  }
  catch { /* ignore storage errors */ }
}

/**
 * Returns true when a different user previously owned this device or this tab, in which case
 * the private state was cleared. The device owner guards localStorage drafts (shared by all tabs);
 * the tab owner guards the per-tab AI conversation id when another tab already switched users.
 */
export function claimSessionOwner(identity: string, stores?: ClientStores): boolean {
  const { local, session } = resolveStores(stores)
  let deviceOwner: string | null = null
  let tabOwner: string | null = null
  try { deviceOwner = local?.getItem(SESSION_OWNER_KEY) ?? null }
  catch { /* treat as no owner */ }
  try { tabOwner = session?.getItem(TAB_OWNER_KEY) ?? null }
  catch { /* treat as no owner */ }
  const switched = (deviceOwner !== null && deviceOwner !== identity) || (tabOwner !== null && tabOwner !== identity)
  if (switched) clearPrivateClientState(stores)
  try { local?.setItem(SESSION_OWNER_KEY, identity) }
  catch { /* ignore storage errors */ }
  try { session?.setItem(TAB_OWNER_KEY, identity) }
  catch { /* ignore storage errors */ }
  return switched
}
