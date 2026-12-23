import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  AI_CONVERSATION_STORAGE_KEY,
  PRIVATE_LOCAL_STORAGE_PREFIXES,
  PRIVATE_SESSION_STORAGE_KEYS,
  SESSION_OWNER_KEY,
  TAB_OWNER_KEY,
  claimSessionOwner,
  clearPrivateClientState,
} from '../../app/utils/auth/private-client-state'

function makeStore(initial: Record<string, string> = {}): Storage {
  const map = new Map(Object.entries(initial))
  return {
    get length() { return map.size },
    clear: () => map.clear(),
    getItem: key => map.get(key) ?? null,
    key: index => [...map.keys()][index] ?? null,
    removeItem: key => { map.delete(key) },
    setItem: (key, value) => { map.set(key, value) },
  } as Storage
}

describe('clearPrivateClientState', () => {
  it('removes prefixed drafts, the AI conversation id and the owner, but keeps preferences', () => {
    const local = makeStore({ 'tenant-form:create': '{}', 'room-form:edit:1': '{}', 'dashboard-theme-preference': 'dark', [SESSION_OWNER_KEY]: 'a' })
    const session = makeStore({ [AI_CONVERSATION_STORAGE_KEY]: 'c1', [TAB_OWNER_KEY]: 'a' })
    clearPrivateClientState({ local, session })
    expect(local.getItem('tenant-form:create')).toBeNull()
    expect(local.getItem('room-form:edit:1')).toBeNull()
    expect(local.getItem('dashboard-theme-preference')).toBe('dark')
    expect(session.getItem(AI_CONVERSATION_STORAGE_KEY)).toBeNull()
    expect(local.getItem(SESSION_OWNER_KEY)).toBeNull()
    expect(session.getItem(TAB_OWNER_KEY)).toBeNull()
  })

  it('ignores storage errors', () => {
    const broken = { get length(): number { throw new Error('denied') }, removeItem() { throw new Error('denied') } } as unknown as Storage
    expect(() => clearPrivateClientState({ local: broken, session: broken })).not.toThrow()
  })
})

describe('claimSessionOwner', () => {
  it('stores the first owner without clearing', () => {
    const local = makeStore({ 'tenant-form:create': '{}' })
    const session = makeStore()
    expect(claimSessionOwner('a', { local, session })).toBe(false)
    expect(local.getItem(SESSION_OWNER_KEY)).toBe('a')
    expect(session.getItem(TAB_OWNER_KEY)).toBe('a')
    expect(local.getItem('tenant-form:create')).toBe('{}')
  })

  it('keeps state for the same owner', () => {
    const local = makeStore({ 'tenant-form:create': '{}', [SESSION_OWNER_KEY]: 'a' })
    const session = makeStore({ [TAB_OWNER_KEY]: 'a' })
    expect(claimSessionOwner('a', { local, session })).toBe(false)
    expect(local.getItem('tenant-form:create')).toBe('{}')
  })

  it('clears state and takes over when another user signs in', () => {
    const local = makeStore({ 'tenant-form:create': '{}', [SESSION_OWNER_KEY]: 'a' })
    const session = makeStore({ [TAB_OWNER_KEY]: 'a', [AI_CONVERSATION_STORAGE_KEY]: 'c1' })
    expect(claimSessionOwner('b', { local, session })).toBe(true)
    expect(local.getItem('tenant-form:create')).toBeNull()
    expect(session.getItem(AI_CONVERSATION_STORAGE_KEY)).toBeNull()
    expect(local.getItem(SESSION_OWNER_KEY)).toBe('b')
    expect(session.getItem(TAB_OWNER_KEY)).toBe('b')
  })

  it("new tab after a different user clears the previous user's drafts", () => {
    const local = makeStore({ 'tenant-form:create': '{}', [SESSION_OWNER_KEY]: 'a' })
    const session = makeStore()
    expect(claimSessionOwner('b', { local, session })).toBe(true)
    expect(local.getItem('tenant-form:create')).toBeNull()
  })

  it("an open tab clears its own AI conversation id when another tab already made the new user owner", () => {
    const local = makeStore({ [SESSION_OWNER_KEY]: 'b' })
    const session = makeStore({ [TAB_OWNER_KEY]: 'a', [AI_CONVERSATION_STORAGE_KEY]: 'c1' })
    expect(claimSessionOwner('b', { local, session })).toBe(true)
    expect(session.getItem(AI_CONVERSATION_STORAGE_KEY)).toBeNull()
  })
})

type Classification = 'private' | 'device-preference' | 'flow-state'

// Every app file touching browser storage must be classified here. A new file fails the test
// until someone decides whether its data must be cleared on logout / user switch.
const CLASSIFICATION: Record<string, { kind: Classification, reason: string }> = {
  'composables/useLocalFormDraft.ts': { kind: 'private', reason: 'Generic form draft store; keys use the form-draft prefixes via its callers.' },
  'composables/useAiChat.ts': { kind: 'private', reason: 'Holds the AI conversation id in sessionStorage.' },
  'composables/contracts/useContractForm.ts': { kind: 'private', reason: 'Contract wizard drafts (contract-form:*).' },
  'composables/contracts/useContractCreateDraft.ts': { kind: 'private', reason: 'Removes the legacy contract-form:create draft.' },
  'composables/useDashboardTheme.ts': { kind: 'device-preference', reason: 'Theme choice belongs to the device.' },
  'composables/tenant-portal/usePortalTheme.ts': { kind: 'device-preference', reason: 'Theme choice belongs to the device.' },
  'composables/tenant-portal/usePortalPushSubscription.ts': { kind: 'device-preference', reason: 'Push opt-in snooze timestamp, no user data.' },
  'composables/operations/useSetupOperation.ts': { kind: 'flow-state', reason: 'Idempotency id of a pending setup request, removed when the request settles.' },
  'composables/auth/useAuth.ts': { kind: 'flow-state', reason: 'Writes the OAuth post-login redirect; logout clears private state.' },
  'utils/auth-redirect.ts': { kind: 'flow-state', reason: 'Sanitized redirect target for the OAuth round trip, removed on callback.' },
  'pages/auth/callback.vue': { kind: 'flow-state', reason: 'Consumes and removes the post-login redirect.' },
  'stores/app.ts': { kind: 'device-preference', reason: 'Sidebar collapsed flag.' },
  'utils/auth/portal-device-hint.ts': { kind: 'device-preference', reason: 'Marks the device as a portal device, no user data.' },
  'utils/contracts/prefill-defaults.ts': { kind: 'device-preference', reason: 'Numeric contract defaults keyed by account and building, no personal data.' },
  'utils/theme/portal-theme-bootstrap.ts': { kind: 'device-preference', reason: 'Reads the theme choice.' },
  'utils/theme/dashboard-theme-bootstrap.ts': { kind: 'device-preference', reason: 'Reads the theme choice.' },
  'utils/auth/private-client-state.ts': { kind: 'private', reason: 'The cleaner itself; stores the device and tab owner markers.' },
}

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) return walk(full)
    return /\.(ts|vue)$/.test(name) ? [full] : []
  })
}

describe('browser storage classification', () => {
  const appDir = join(__dirname, '../../app')
  const users = walk(appDir)
    .map(file => ({ file: relative(appDir, file), source: readFileSync(file, 'utf8') }))
    .filter(({ source }) => /localStorage|sessionStorage|useStorage\(/.test(source))

  it('classifies every browser storage key', () => {
    const unclassified = users.map(u => u.file).filter(file => !CLASSIFICATION[file])
    expect(unclassified).toEqual([])
    const stale = Object.keys(CLASSIFICATION).filter(file => !users.some(u => u.file === file))
    expect(stale).toEqual([])
  })

  it('private files use a clearable key', () => {
    const clearable = [...PRIVATE_LOCAL_STORAGE_PREFIXES, ...PRIVATE_SESSION_STORAGE_KEYS]
    for (const { file, source } of users) {
      if (CLASSIFICATION[file]?.kind !== 'private' || file === 'utils/auth/private-client-state.ts') continue
      // Generic helper: its callers pass the prefixed keys (checked below).
      if (file === 'composables/useLocalFormDraft.ts') continue
      expect(clearable.some(key => source.includes(`'${key}`) || source.includes(`\`${key}`)) || source.includes('AI_CONVERSATION_STORAGE_KEY'), file).toBe(true)
    }
    for (const caller of ['buildings/useBuildingForm', 'tenants/useTenantForm', 'rooms/useRoomForm', 'contracts/useContractForm']) {
      const source = readFileSync(join(appDir, `composables/${caller}.ts`), 'utf8')
      expect(PRIVATE_LOCAL_STORAGE_PREFIXES.some(prefix => source.includes(prefix)), caller).toBe(true)
    }
  })
})
